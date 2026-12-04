import { useRouter } from "expo-router";
import { CalendarDays, ChevronLeft, ChevronRight, Info } from "lucide-react-native";
import { useMemo, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";
import type { PlanningCourse, PlanningResponse } from "@api/types";
import { Badge, type BadgeTone } from "@/components/Badge";
import { Alert, Empty, Loader, OfflineBanner } from "@/components/Feedback";
import { IconButton } from "@/components/IconButton";
import { Link, Section } from "@/components/List";
import { PressableScale } from "@/components/Pressable";
import { Body, Header, Screen } from "@/components/Screen";
import { TabBar } from "@/components/TabBar";
import { T } from "@/components/Text";
import { useApi } from "@/lib/api";
import { addDays, dayDate, heure, jourAbrege, jourLong, moisAnnee, mondayOf, pluriel, relatif, semaine, ymd } from "@/lib/format";
import { useEntering, useLayoutTransition } from "@/lib/motion";
import { useMe } from "@/lib/session";
import { colors, fonts } from "@/theme";

type Kind = "centre" | "ent" | "now" | "abs" | "done" | "off";

function kindOf(c: PlanningCourse, now: number): Kind {
  if (c.status === "annulee") return "off";
  if (c.mode === "entreprise") return "ent";
  if (c.myAttendance === "absent") return "abs";
  const s = new Date(c.startsAt).getTime();
  const e = new Date(c.endsAt).getTime();
  if (now >= s - 30 * 60_000 && now <= e) return "now";
  if (now > e) return "done";
  return "centre";
}

const BADGE: Record<Kind, { label: string; tone: BadgeTone }> = {
  centre: { label: "Centre", tone: "outline" },
  ent: { label: "Entreprise", tone: "roi" },
  now: { label: "En cours", tone: "mauve" },
  abs: { label: "Absent·e", tone: "rouge" },
  done: { label: "Terminé", tone: "neutral" },
  off: { label: "Annulé", tone: "rouge" },
};

/** Planning de la semaine (maquette Planning) — commun à tous les rôles. */
export default function Planning() {
  const router = useRouter();
  const { me } = useMe();
  const today = ymd();
  const [monday, setMonday] = useState(mondayOf(today));
  const [day, setDay] = useState(today);
  const sunday = addDays(monday, 6);
  const state = useApi<PlanningResponse>(`/planning?from=${monday}&to=${sunday}`);
  const now = Date.now();
  const area = me?.area;
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(monday, i)), [monday]);

  const move = (n: number) => {
    const m = addDays(monday, n * 7);
    setMonday(m);
    setDay(m <= today && today <= addDays(m, 6) ? today : m);
  };
  const goToday = () => {
    setMonday(mondayOf(today));
    setDay(today);
  };

  return (
    <Screen soft>
      <Header
        overline={`Semaine ${semaine(monday)} · ${moisAnnee(monday)}`}
        title="Planning"
        right={
          <View style={{ flexDirection: "row", gap: 8 }}>
            <IconButton icon={ChevronLeft} label="Semaine précédente" haptic="selection" onPress={() => move(-1)} />
            <IconButton icon={ChevronRight} label="Semaine suivante" haptic="selection" onPress={() => move(1)} />
          </View>
        }
        accessory={
          <View style={styles.week}>
            {days.map((d) => {
              const on = d === day;
              const ent = state.data?.companyDays.includes(d) || state.data?.courses.some((c) => c.day === d && c.mode === "entreprise");
              const has = state.data?.courses.some((c) => c.day === d && c.mode !== "entreprise" && c.status !== "annulee");
              return (
                <PressableScale
                  key={d}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${jourLong(d)}${has ? ", cours prévus" : ent ? ", en entreprise" : ""}`}
                  haptic={on ? false : "selection"}
                  scaleTo={0.94}
                  onPress={() => setDay(d)}
                  style={[styles.day, on ? styles.dayOn : ent ? styles.dayEnt : null]}
                >
                  <T style={{ fontSize: 11, color: on ? colors.inkMuted : colors.text4 }}>{jourAbrege(d)}</T>
                  <T style={{ fontFamily: fonts.display, fontSize: 17, color: on ? colors.onInk : colors.text }}>{dayDate(d).getUTCDate()}</T>
                  {d === today && !on ? <View style={styles.todayDot} /> : null}
                </PressableScale>
              );
            })}
          </View>
        }
      />
      <Body gap={14} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
        <OfflineBanner />
        <View style={styles.legend}>
          <Legend color={colors.ink} label="Centre" />
          <Legend color={colors.roi} label="Entreprise" />
          <Legend color={colors.mauve} label="En cours" />
        </View>

        {day !== today && !(today >= monday && today <= sunday) ? (
          <View style={{ alignSelf: "flex-start" }}>
            <Link label="Revenir à aujourd'hui" onPress={goToday} />
          </View>
        ) : null}

        <Loader state={state} rows={2}>
          {(data) => {
            const events = data.courses.filter((c) => c.day === day).sort((a, b) => a.startsAt.localeCompare(b.startsAt));
            const atCompany = data.companyDays.includes(day) && !events.length;
            const count = events.length + (atCompany ? 1 : 0);
            return (
              <>
                <Section title={jourLong(day)} right={<T v="xs" c="text4">{count ? pluriel(count, "créneau", "créneaux") : "Repos"}</T>} />
                <View style={{ gap: 10 }}>
                  {atCompany ? (
                    <Slot hour="08:00">
                      <View style={[styles.ev, styles.evEnt]}>
                        <View style={styles.evTop}>
                          <T v="h3" style={{ flex: 1 }}>
                            {data.company?.name ?? "En entreprise"}
                          </T>
                          <Badge label="Entreprise" tone="roi" />
                        </View>
                        <T v="small" c="text3">
                          {[data.company?.city, me?.learner?.tutorName ? `Tuteur : ${me.learner.tutorName}` : null].filter(Boolean).join(" · ") || "Journée en entreprise"}
                        </T>
                      </View>
                    </Slot>
                  ) : null}
                  {events.map((c) => {
                    const k = kindOf(c, now);
                    const trainerView = area === "formateur" || area === "direction";
                    const sub = [
                      c.room ? `Salle ${c.room}` : c.mode === "distanciel" ? "À distance" : null,
                      area === "formateur" ? c.sessionName : c.trainerName,
                      k === "now" && new Date(c.startsAt).getTime() > now ? relatif(c.startsAt, c.endsAt, now) : null,
                      k === "abs" ? "Absence à justifier" : null,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    const canCall = area === "formateur" && c.isMine !== false && c.mode !== "entreprise" && c.status !== "annulee";
                    return (
                      <Slot key={c.id} hour={heure(c.startsAt)}>
                        <PressableScale
                          disabled={!canCall && k !== "abs"}
                          onPress={() => (canCall ? router.push({ pathname: "/formateur/appel", params: { courseId: c.id } }) : router.push("/absences"))}
                          accessibilityRole={canCall || k === "abs" ? "button" : undefined}
                          style={({ pressed }) => [styles.ev, k === "now" && styles.evNow, k === "ent" && styles.evEnt, (k === "done" || k === "off") && { opacity: 0.65 }, pressed && { opacity: 0.8 }]}
                        >
                          <View style={styles.evTop}>
                            <T v="h3" style={[{ flex: 1 }, k === "off" && { textDecorationLine: "line-through" }]}>
                              {c.title}
                            </T>
                            <Badge label={BADGE[k].label} tone={BADGE[k].tone} />
                          </View>
                          <T v="small" c="text3">
                            {heure(c.startsAt)} – {heure(c.endsAt)}
                            {sub ? ` · ${sub}` : ""}
                          </T>
                          {trainerView && c.summary && c.summary.expected ? (
                            <T v="xs" c="text4">
                              {c.summary.present + c.summary.late} / {c.summary.expected} présents
                              {c.summary.absent ? ` · ${c.summary.absent} absent${c.summary.absent > 1 ? "s" : ""}` : ""}
                            </T>
                          ) : null}
                          {area === "apprenant" && c.myAttendance && c.myAttendance !== "absent" ? (
                            <T v="xs" style={{ color: colors.emeraudeInk, fontFamily: fonts.semibold }}>
                              {c.myAttendance === "retard" ? "Émargé en retard" : c.myAttendance === "excuse" ? "Absence excusée" : "Émargé"}
                            </T>
                          ) : null}
                        </PressableScale>
                      </Slot>
                    );
                  })}
                  {!count ? <Empty icon={CalendarDays} title="Aucun cours ce jour-là" text={area === "apprenant" ? "Profitez-en pour réviser avec Boost." : undefined} /> : null}
                </View>
              </>
            );
          }}
        </Loader>

        <Alert tone="roi" icon={Info}>
          Les changements de salle et d'horaire vous sont notifiés dès leur publication.
        </Alert>
      </Body>
      <TabBar />
    </Screen>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
      <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
      <T v="xs" c="text3">
        {label}
      </T>
    </View>
  );
}

/** Créneau horaire : apparaît en cascade quand on change de jour. */
function Slot({ hour, children }: { hour: string; children: ReactNode }) {
  const entering = useEntering();
  const layout = useLayoutTransition();
  return (
    <Animated.View entering={entering} layout={layout} style={{ flexDirection: "row", gap: 12 }}>
      <T style={{ width: 48, paddingTop: 12, fontSize: 12, color: colors.text4 }} num>
        {hour}
      </T>
      <View style={{ flex: 1 }}>{children}</View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  week: { flexDirection: "row", gap: 6 },
  day: { flex: 1, height: 60, borderRadius: 14, borderCurve: "continuous", borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center", gap: 2 },
  dayOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  dayEnt: { backgroundColor: colors.roiTint, borderColor: colors.roiLine },
  todayDot: { position: "absolute", bottom: 6, width: 4, height: 4, borderRadius: 2, backgroundColor: colors.mauve },
  legend: { flexDirection: "row", gap: 16 },
  ev: { borderRadius: 14, borderCurve: "continuous", paddingVertical: 12, paddingHorizontal: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, gap: 4 },
  evNow: { borderColor: colors.mauveLine, backgroundColor: colors.mauveTint },
  evEnt: { borderColor: colors.roiLine, backgroundColor: colors.roiTint },
  evTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 },
});
