import { useLocalSearchParams, useRouter } from "expo-router";
import { CalendarDays, CloudOff, Lock, WifiOff } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert as RNAlert, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from "react-native-reanimated";
import type { PlanningCourse, PlanningResponse, QrResponse, RollCallResult, RosterEntry, RosterResponse } from "@api/types";
import { Appear } from "@/components/Appear";
import { Avatar } from "@/components/Avatar";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Seg } from "@/components/Controls";
import { Alert, Empty, ErrorState, OfflineBanner, Skeleton } from "@/components/Feedback";
import { PressableScale } from "@/components/Pressable";
import { QrMatrix } from "@/components/QrMatrix";
import { Body, Foot, HeaderBar, Screen } from "@/components/Screen";
import { T } from "@/components/Text";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { heure, jourCourt, pluriel, ymd } from "@/lib/format";
import { useReducedMotion } from "@/lib/motion";
import { enqueue, useQueue } from "@/lib/offline";
import { useToast } from "@/lib/toast";
import { colors, fonts, motion } from "@/theme";

type Status = "present" | "retard" | "absent";
type Local = Record<string, { status: Status; recordedAt: string }>;

const BTN: { key: Status; letter: string; label: string }[] = [
  { key: "present", letter: "P", label: "Présent" },
  { key: "retard", letter: "R", label: "En retard" },
  { key: "absent", letter: "A", label: "Absent" },
];

function how(e: RosterEntry, local?: Local[string]) {
  if (local) return local.status === "absent" ? "Absent·e (appel)" : local.status === "retard" ? "Retard (appel)" : "Présent·e (appel)";
  if (!e.status) return "Non émargé";
  const at = e.signedAt ? ` · ${heure(e.signedAt)}` : "";
  const off = e.syncedFromOffline ? " · hors ligne" : "";
  if (e.status === "excuse") return "Absence excusée";
  if (e.method === "qr") return `QR${at}${off}`;
  if (e.method === "signature") return `Signature${at}${off}`;
  if (e.status === "absent") return `Absent·e${off}`;
  if (e.status === "retard") return `Retard${at}${off}`;
  return `Appel${at}${off}`;
}

/** Choisit la séance à appeler : celle demandée, sinon la séance en cours ou la prochaine du jour. */
function pickCourse(courses: PlanningCourse[], now: number) {
  const mine = courses.filter((c) => c.isMine !== false && c.status !== "annulee" && c.mode !== "entreprise").sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  return mine.find((c) => now <= new Date(c.endsAt).getTime() && c.status !== "terminee") ?? mine.filter((c) => c.status === "prevue").pop() ?? mine[mine.length - 1] ?? null;
}

/**
 * Appel du formateur (maquette FormateurAppel) : liste P / R / A et QR code tournant.
 * Hors ligne, l'appel est gardé sur l'appareil puis envoyé avec `offline: true`
 * (le serveur garde la saisie la plus récente par apprenant).
 */
export default function FormateurAppel() {
  const router = useRouter();
  const toast = useToast();
  const params = useLocalSearchParams<{ courseId?: string; tab?: string }>();
  const today = ymd();
  const planning = useApi<PlanningResponse>(params.courseId ? null : `/planning?from=${today}&to=${today}`);
  const courseId = params.courseId ?? pickCourse(planning.data?.courses ?? [], Date.now())?.id ?? null;
  const roster = useApi<RosterResponse>(courseId ? `/attendance?courseId=${courseId}` : null);
  const queue = useQueue();
  const [tab, setTab] = useState<"list" | "qr">(params.tab === "qr" ? "qr" : "list");
  const [local, setLocal] = useState<Local>({});
  const [unsent, setUnsent] = useState<string[]>([]);
  const [closing, setClosing] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const localRef = useRef(local);
  localRef.current = local;

  const course = roster.data?.course ?? null;
  const closed = roster.data?.closed ?? false;
  const queuedForCourse = queue.items.find((i) => i.body.mode === "appel" && i.body.courseId === courseId);

  // Les émargements par QR arrivent en direct : on recharge la liste toutes les 20 secondes.
  useEffect(() => {
    if (!courseId || closed) return;
    const t = setInterval(() => {
      if (queue.online) void roster.reload();
    }, 20_000);
    return () => clearInterval(t);
  }, [courseId, closed, queue.online, roster.reload]);

  /** Envoie les saisies en attente (ou les garde sur l'appareil sans réseau). */
  const push = useCallback(
    async (ids: string[], close: boolean) => {
      if (!courseId) return { ok: false as const };
      const entries = ids.filter((id) => localRef.current[id]).map((id) => ({ learnerId: id, ...localRef.current[id]! }));
      if (!entries.length && !close) return { ok: true as const };
      const body = { mode: "appel" as const, courseId, entries, close };
      try {
        const res = await api<RollCallResult>("/attendance", { body: { ...body, offline: false } });
        setUnsent((u) => u.filter((id) => !ids.includes(id)));
        if (res.rejected.length) toast({ title: `${pluriel(res.rejected.length, "saisie refusée", "saisies refusées")}`, text: res.rejected[0]?.reason, tone: "rouge" });
        return { ok: true as const, res };
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(500, "Erreur inattendue.");
        if (err.offline) {
          await enqueue({ ...body, offline: true }, `Appel · ${course?.title ?? "séance"}${close ? " (clôture)" : ""}`);
          setUnsent((u) => u.filter((id) => !ids.includes(id)));
          return { ok: true as const, offline: true };
        }
        toast({ title: "Appel non enregistré", text: err.message, tone: "rouge", action: { label: "Réessayer", onPress: () => void push(ids, close) } });
        return { ok: false as const };
      }
    },
    [courseId, course?.title, toast],
  );

  // Enregistrement automatique 1,5 s après la dernière saisie.
  useEffect(() => {
    if (!unsent.length) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void push(unsent, false), 1500);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [unsent, push]);

  function mark(id: string, status: Status) {
    if (closed) return;
    setLocal((l) => ({ ...l, [id]: { status, recordedAt: new Date().toISOString() } }));
    setUnsent((u) => (u.includes(id) ? u : [...u, id]));
  }

  const people = roster.data?.roster ?? [];
  const effective = (e: RosterEntry): string | null => local[e.learnerId]?.status ?? e.status;
  const counts = useMemo(() => {
    let p = 0,
      r = 0,
      a = 0,
      n = 0;
    for (const e of people) {
      const s = local[e.learnerId]?.status ?? e.status;
      if (s === "present") p++;
      else if (s === "retard") r++;
      else if (s === "absent" || s === "excuse") a++;
      else n++;
    }
    return { p, r, a, n };
  }, [people, local]);

  function close() {
    const missing = counts.n;
    RNAlert.alert(
      "Clôturer l'émargement ?",
      `${missing ? `${pluriel(missing, "apprenant non émargé sera noté absent", "apprenants non émargés seront notés absents")}. ` : ""}Les absences sont notifiées à l'employeur et au référent parcours.`,
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Clôturer",
          style: "destructive",
          onPress: async () => {
            setClosing(true);
            if (timer.current) clearTimeout(timer.current);
            const res = await push(Object.keys(localRef.current), true);
            setClosing(false);
            if (!res.ok) return;
            invalidate("/planning");
            invalidate("/attendance");
            toast(
              "offline" in res && res.offline
                ? { title: "Clôture gardée sur l'appareil", text: "Elle sera envoyée dès le retour du réseau.", tone: "roi" }
                : { title: "Émargement clôturé", text: `${counts.p + counts.r} présents · ${counts.a + counts.n} absents` },
            );
            setLocal({});
            if (router.canGoBack()) router.back();
            else router.replace("/formateur");
          },
        },
      ],
    );
  }

  if (!courseId) {
    return (
      <Screen>
        <HeaderBar title="Appel" />
        <Body>
          {planning.data === undefined ? planning.error ? <ErrorState error={planning.error} onRetry={() => void planning.reload()} /> : <Skeleton rows={2} /> : <Empty icon={CalendarDays} title="Aucune séance aujourd'hui" text="L'appel s'ouvre pour vos séances du jour." />}
        </Body>
      </Screen>
    );
  }

  return (
    <Screen>
      <HeaderBar
        title={course ? `Appel · ${heure(course.startsAt)}` : "Appel"}
        accessory={
          <View style={{ gap: 12 }}>
            {course ? (
              <T v="small" c="text3" numberOfLines={1}>
                {[course.title, course.sessionName, course.day !== today ? jourCourt(course.day) : null, course.room ? `Salle ${course.room}` : null].filter(Boolean).join(" · ")}
              </T>
            ) : null}
            <Seg
              options={[
                { key: "list", label: "Liste d'appel" },
                { key: "qr", label: "QR en salle" },
              ]}
              value={tab}
              onChange={setTab}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Counter label="Présents" value={counts.p} />
              <Counter label="Retards" value={counts.r} color={colors.roi} />
              <Counter label="Absents" value={counts.a} color={colors.rouge} />
            </View>
          </View>
        }
      />

      {tab === "list" ? (
        <Body flush gap={0} onRefresh={() => void roster.reload()} refreshing={roster.refreshing}>
          <View style={{ paddingHorizontal: 20, paddingTop: 10, gap: 10 }}>
            <OfflineBanner />
            {queuedForCourse ? (
              <Alert tone="roi" icon={CloudOff} title="Appel gardé sur l'appareil">
                {`Envoi automatique au retour du réseau${queuedForCourse.body.mode === "appel" ? ` · ${pluriel(queuedForCourse.body.entries.length, "saisie", "saisies")}` : ""}.`}
              </Alert>
            ) : null}
            {closed ? (
              <Alert tone="emeraude" icon={Lock} title="Émargement clôturé">
                Les absences ont été notifiées. Une correction reste possible depuis l'espace web.
              </Alert>
            ) : null}
          </View>
          {roster.data === undefined ? (
            <View style={{ padding: 20 }}>{roster.error ? <ErrorState error={roster.error} onRetry={() => void roster.reload()} /> : <Skeleton rows={6} card={false} />}</View>
          ) : people.length ? (
            people.map((e) => {
              const s = effective(e);
              const l = local[e.learnerId];
              return (
                <Appear key={e.learnerId} style={styles.row}>
                  <Avatar initials={e.initials} size={36} />
                  <View style={{ flex: 1, gap: 1 }}>
                    <T v="rowTitle" style={{ fontSize: 14 }} numberOfLines={1}>
                      {e.name}
                    </T>
                    <T v="rowSub" numberOfLines={1} style={!s ? { color: colors.rouge } : undefined}>
                      {how(e, l)}
                      {unsent.includes(e.learnerId) ? " · enregistrement…" : ""}
                    </T>
                  </View>
                  {s === "excuse" ? (
                    <Badge label="Excusé·e" tone="roi" />
                  ) : (
                    <View style={{ flexDirection: "row", gap: 4 }}>
                      {BTN.map((b) => {
                        const on = s === b.key;
                        const bg = on ? (b.key === "absent" ? colors.rouge : b.key === "retard" ? colors.roi : colors.ink) : colors.bg;
                        return (
                          <PressableScale
                            key={b.key}
                            disabled={closed}
                            haptic={on ? false : b.key === "absent" ? "light" : "selection"}
                            scaleTo={0.9}
                            onPress={() => mark(e.learnerId, b.key)}
                            accessibilityRole="radio"
                            accessibilityLabel={`${e.name} : ${b.label}`}
                            accessibilityState={{ checked: on, disabled: closed }}
                            style={[styles.rate, on && { backgroundColor: bg, borderColor: bg }, closed && !on && { opacity: 0.4 }]}
                          >
                            <T style={{ fontFamily: fonts.semibold, fontSize: 14, color: on ? colors.onInk : colors.text2 }}>{b.letter}</T>
                          </PressableScale>
                        );
                      })}
                    </View>
                  )}
                </Appear>
              );
            })
          ) : (
            <View style={{ padding: 20 }}>
              <Empty icon={CalendarDays} title="Aucun apprenant attendu" text="Cette séance n'a pas d'apprenant inscrit." />
            </View>
          )}
        </Body>
      ) : (
        <QrPanel courseId={courseId} closed={closed} room={course?.room ?? null} online={queue.online} />
      )}

      <Foot>
        <T v="xs" c="text4">
          À la clôture, les absences sont notifiées à l'employeur et au référent parcours.
        </T>
        <Button label={closed ? "Émargement clôturé" : "Clôturer l'émargement"} variant="primary" loading={closing} disabled={closed || !roster.data} onPress={close} haptic />
      </Foot>
    </Screen>
  );
}

/** Compteur de l'appel : le chiffre rebondit à ressort quand il change. */
function Counter({ label, value, color }: { label: string; value: number; color?: string }) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (!reduce) scale.value = withSequence(withSpring(1.18, motion.snappy), withSpring(1, motion.spring));
  }, [value, reduce, scale]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Card tone="sunk" padding={10} gap={2} style={{ flex: 1, paddingHorizontal: 12 }}>
      <T v="xs" c="text4">
        {label}
      </T>
      <Animated.View style={[{ alignSelf: "flex-start", transformOrigin: "left center" }, pop]} accessible accessibilityLabel={`${label} : ${value}`}>
        <T v="h2" num style={color ? { color } : undefined}>
          {value}
        </T>
      </Animated.View>
    </Card>
  );
}

/** QR code tournant à afficher en salle (renouvelé toutes les 30 secondes). */
function QrPanel({ courseId, closed, room, online }: { courseId: string; closed: boolean; room: string | null; online: boolean }) {
  const [qr, setQr] = useState<QrResponse | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const [left, setLeft] = useState(30);

  useEffect(() => {
    if (closed) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const res = await api<QrResponse>(`/attendance/qr?courseId=${courseId}`);
        if (!alive) return;
        setQr(res);
        setError(null);
        timer = setTimeout(load, Math.max(2000, res.expiresInMs + 300));
      } catch (e) {
        if (!alive) return;
        setError(e instanceof ApiError ? e : new ApiError(500, "Erreur inattendue."));
        timer = setTimeout(load, 10_000);
      }
    };
    void load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [courseId, closed]);

  useEffect(() => {
    if (!qr) return;
    const end = Date.now() + qr.expiresInMs;
    const t = setInterval(() => setLeft(Math.max(0, Math.round((end - Date.now()) / 1000))), 1000);
    setLeft(Math.round(qr.expiresInMs / 1000));
    return () => clearInterval(t);
  }, [qr]);

  return (
    <Body gap={16} contentStyle={{ alignItems: "center", paddingTop: 8 }}>
      {closed ? (
        <Alert tone="emeraude" icon={Lock} title="Émargement clôturé" style={{ alignSelf: "stretch" }}>
          Le QR code n'est plus actif pour cette séance.
        </Alert>
      ) : !online && !qr ? (
        <Alert tone="roi" icon={WifiOff} title="QR indisponible hors ligne" style={{ alignSelf: "stretch" }}>
          Le QR code tournant a besoin du réseau. Faites l'appel dans l'onglet « Liste d'appel » : il sera envoyé plus tard.
        </Alert>
      ) : error && !qr ? (
        <View style={{ alignSelf: "stretch" }}>
          <ErrorState error={error} title="QR code indisponible" />
        </View>
      ) : qr ? (
        <>
          <View style={styles.qrBox}>
            <QrMatrix modules={qr.modules} size={qr.size} pixel={250} />
          </View>
          <View style={{ alignItems: "center", gap: 4 }}>
            <T v="h3" center>
              Les apprenants scannent depuis leur app
            </T>
            <T v="small" c="text3" center>
              Le code change toutes les 30 secondes{room ? ` · valable en salle ${room}` : ""} · nouveau code dans {left} s
            </T>
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <T v="small" c="text3">
              Code de secours
            </T>
            <T style={{ fontFamily: fonts.mono, fontSize: 18, letterSpacing: 3.6, fontWeight: "700", color: colors.text }}>{qr.code}</T>
          </View>
        </>
      ) : (
        <Skeleton rows={1} />
      )}
    </Body>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingVertical: 8, paddingHorizontal: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rate: { width: 44, height: 44, borderRadius: 12, borderCurve: "continuous", borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  qrBox: { padding: 18, borderRadius: 24, borderWidth: 1, borderColor: colors.line, backgroundColor: "#FFFFFF" },
});
