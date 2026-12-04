import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { useLocalSearchParams, useRouter } from "expo-router";
import { BookOpen, Camera, CheckCircle2, MapPin, X } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import Animated, { cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import type { AttendanceSubmitResult, PlanningCourse, PlanningResponse } from "@api/types";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Checkbox, Seg } from "@/components/Controls";
import { Alert, Empty, OfflineBanner, Skeleton } from "@/components/Feedback";
import { IconButton } from "@/components/IconButton";
import { IconBox } from "@/components/List";
import { Body, Foot, Header, Screen } from "@/components/Screen";
import { SignaturePad } from "@/components/SignaturePad";
import { Sheet } from "@/components/Sheet";
import { Input } from "@/components/Field";
import { T } from "@/components/Text";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { heure, jourCourt, plage, ymd } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { enqueue, useQueue } from "@/lib/offline";
import { useMe } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { colors } from "@/theme";

type Mode = "qr" | "sign";

/** Cours ouverts à l'émargement : de 30 min avant le début jusqu'à la fin. */
function openCourses(courses: PlanningCourse[], now: number) {
  return courses
    .filter((c) => c.status !== "annulee" && c.mode !== "entreprise")
    .filter((c) => now >= new Date(c.startsAt).getTime() - 30 * 60_000 && now <= new Date(c.endsAt).getTime())
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/**
 * Émargement apprenant (maquette Emargement) : scan du QR code tournant affiché en salle,
 * ou signature manuscrite. Hors ligne, l'émargement est gardé sur l'appareil puis envoyé.
 * Lien profond : trame://emargement?c=<cours>&k=<code> (QR scanné avec l'appareil photo du téléphone).
 */
export default function Emargement() {
  const router = useRouter();
  const toast = useToast();
  const { me } = useMe();
  const params = useLocalSearchParams<{ c?: string; k?: string }>();
  const today = ymd();
  const planning = useApi<PlanningResponse>(`/planning?from=${today}&to=${today}`);
  const queue = useQueue();
  const [mode, setMode] = useState<Mode>("qr");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signature, setSignature] = useState<string | null>(null);
  const [attest, setAttest] = useState(false);
  const [codeSheet, setCodeSheet] = useState(false);
  const [code, setCode] = useState("");
  const [permission, requestPermission] = useCameraPermissions();
  const scanned = useRef(false);
  const deepLinkUsed = useRef(false);

  const now = Date.now();
  const open = useMemo(() => openCourses(planning.data?.courses ?? [], now), [planning.data, now]);
  const course = (params.c && open.find((c) => c.id === params.c)) || open.find((c) => !c.myAttendance) || open[0] || null;
  const already = course?.myAttendance && course.myAttendance !== "absent" ? course.myAttendance : null;
  const pending = queue.items.filter((i) => i.body.mode !== "appel").length;
  const isLearner = me?.area === "apprenant";

  const done = useCallback(
    (title: string, text: string, tone: "dark" | "roi" = "dark") => {
      invalidate("/planning");
      invalidate("/attendance");
      toast({ title, text, tone });
      if (router.canGoBack()) router.back();
      else router.replace("/accueil");
    },
    [router, toast],
  );

  const submit = useCallback(
    async (body: { mode: "qr"; data: string } | { mode: "signature"; courseId: string; signature: string }, label: string) => {
      setBusy(true);
      setError(null);
      const signedAt = new Date().toISOString();
      try {
        const res = await api<AttendanceSubmitResult>("/attendance", { body: { ...body, signedAt } });
        done(
          res.duplicate ? "Déjà émargé" : res.status === "retard" ? "Émargement enregistré (retard)" : "Émargement enregistré",
          `${res.courseTitle} · ${heure(res.signedAt)}`,
        );
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(500, "Erreur inattendue.");
        if (err.offline) {
          await enqueue({ ...body, signedAt, offline: true }, label);
          done("Émargement gardé sur l'appareil", "Il sera envoyé dès le retour du réseau.", "roi");
          return;
        }
        setError(err.message);
        scanned.current = false;
      } finally {
        setBusy(false);
      }
    },
    [done],
  );

  // QR scanné avec l'appareil photo du téléphone : l'app s'ouvre ici avec c et k.
  useEffect(() => {
    if (deepLinkUsed.current || !params.c || !params.k || !isLearner) return;
    deepLinkUsed.current = true;
    scanned.current = true;
    void submit({ mode: "qr", data: `trame://emargement?c=${params.c}&k=${params.k}` }, "Émargement par QR code");
  }, [params.c, params.k, isLearner, submit]);

  // Émargement refusé : retour haptique d'erreur.
  useEffect(() => {
    if (error) haptic.error();
  }, [error]);

  const onScan = (r: BarcodeScanningResult) => {
    if (scanned.current || busy) return;
    scanned.current = true;
    haptic.medium();
    void submit({ mode: "qr", data: r.data }, course ? `Émargement · ${course.title}` : "Émargement par QR code");
  };

  const sign = () => {
    if (!course || !signature) return;
    void submit({ mode: "signature", courseId: course.id, signature }, `Signature · ${course.title}`);
  };

  if (me && !isLearner) {
    return (
      <Screen>
        <Header title="Émarger" right={<IconButton icon={X} label="Fermer" tone="ghost" onPress={() => router.back()} />} />
        <Body>
          <Empty icon={BookOpen} title="Réservé aux apprenants" text="L'émargement par QR code ou signature concerne les apprenants. Formateurs : utilisez l'appel." />
        </Body>
      </Screen>
    );
  }

  return (
    <Screen>
      <Header
        title="Émarger"
        right={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ width: 170 }}>
              <Seg
                options={[
                  { key: "qr", label: "QR code" },
                  { key: "sign", label: "Signature" },
                ]}
                value={mode}
                onChange={(m) => {
                  setMode(m);
                  setError(null);
                  scanned.current = false;
                }}
              />
            </View>
            <IconButton icon={X} label="Fermer" tone="ghost" onPress={() => (router.canGoBack() ? router.back() : router.replace("/accueil"))} />
          </View>
        }
      />
      <Body gap={14}>
        <OfflineBanner />
        {!queue.online && pending ? <T v="xs" c="text4">{`${pending} émargement${pending > 1 ? "s" : ""} en attente d'envoi.`}</T> : null}

        {planning.data === undefined && planning.loading ? (
          <Skeleton rows={1} />
        ) : course ? (
          <Card row gap={12} padding={14}>
            <IconBox icon={BookOpen} tone="mauve" />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="h3">{course.title}</T>
              <T v="small" c="text3">
                {[jourCourt(course.day), plage(course.startsAt, course.endsAt), course.room ? `Salle ${course.room}` : null].filter(Boolean).join(" · ")}
              </T>
            </View>
          </Card>
        ) : (
          <Alert tone="roi" title="Aucun cours ouvert à l'émargement">
            L'émargement ouvre 30 minutes avant le début du cours. Vous pouvez tout de même scanner le QR code affiché en salle.
          </Alert>
        )}

        {already ? (
          <Alert tone="emeraude" icon={CheckCircle2} title={already === "retard" ? "Vous avez émargé (retard)" : "Vous avez déjà émargé"}>
            Votre présence à ce cours est enregistrée.
          </Alert>
        ) : null}

        {error ? <Alert tone="rouge" title="Émargement refusé">{error}</Alert> : null}

        {mode === "qr" ? (
          <View style={{ gap: 12 }}>
            <View style={styles.scan}>
              {permission?.granted ? (
                <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ["qr"] }} onBarcodeScanned={busy ? undefined : onScan} />
              ) : null}
              <View style={styles.frame} pointerEvents="none">
                <View style={[styles.corner, { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: 14 }]} />
                <View style={[styles.corner, { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: 14 }]} />
                <View style={[styles.corner, { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: 14 }]} />
                <View style={[styles.corner, { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: 14 }]} />
                <ScanLine />
              </View>
              {busy ? (
                <View style={styles.busy}>
                  <ActivityIndicator color="#FFFFFF" />
                </View>
              ) : null}
              {permission && !permission.granted ? (
                <View style={styles.perm}>
                  <T v="small" center style={{ color: colors.inkSoft }}>
                    {permission.canAskAgain ? "Autorisez l'appareil photo pour scanner le QR code affiché en salle." : "L'accès à l'appareil photo est refusé. Activez-le dans les réglages du téléphone, ou signez à la main."}
                  </T>
                  {permission.canAskAgain ? <Button label="Autoriser l'appareil photo" variant="light" size="sm" icon={Camera} onPress={() => void requestPermission()} /> : null}
                </View>
              ) : (
                <T v="small" style={styles.hint}>
                  Visez le QR code affiché en salle
                </T>
              )}
            </View>
            {me?.org.name ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <MapPin size={15} color={colors.text3} />
                <T v="small" c="text3">
                  Le QR code change toutes les 30 secondes · {me.org.name}
                </T>
              </View>
            ) : null}
            {course && !already ? <Button label="Saisir le code de secours" variant="ghost" size="sm" onPress={() => setCodeSheet(true)} /> : null}
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            <T v="label">Signez dans le cadre</T>
            <SignaturePad onChange={setSignature} height={230} />
            <Checkbox value={attest} onChange={setAttest} label="J'atteste être présent·e à cette séance." />
            {!course ? <T v="xs" c="text4">La signature n'est possible que pendant un cours ouvert à l'émargement.</T> : null}
          </View>
        )}
      </Body>
      <Sheet
        visible={codeSheet}
        onClose={() => setCodeSheet(false)}
        title="Code de secours"
        subtitle="Le code à 4 chiffres affiché sous le QR code, en salle."
        footer={
          <Button
            label="Émarger avec ce code"
            variant="primary"
            disabled={code.length !== 4 || !course}
            loading={busy}
            onPress={() => {
              if (!course) return;
              setCodeSheet(false);
              void submit({ mode: "qr", data: `trame://emargement?c=${course.id}&k=${code}` }, `Émargement · ${course.title}`);
              setCode("");
            }}
          />
        }
      >
        <Input value={code} onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" maxLength={4} autoFocus placeholder="0000" height={56} style={{ fontSize: 24, letterSpacing: 8, textAlign: "center" }} accessibilityLabel="Code de secours à 4 chiffres" />
        <T v="xs" c="text4">
          Le code change toutes les 30 secondes : saisissez celui affiché à l'instant.
        </T>
      </Sheet>
      <Foot>
        {mode === "sign" ? (
          <Button label="Valider ma signature" variant="primary" loading={busy} disabled={!signature || !attest || !course || !!already} onPress={sign} haptic />
        ) : (
          <Button label="Le QR ne passe pas ? Signer à la main" onPress={() => setMode("sign")} />
        )}
      </Foot>
    </Screen>
  );
}

/** Ligne de visée qui balaie le cadre (immobile si « Réduire les animations »). */
function ScanLine() {
  const reduce = useReducedMotion();
  const y = useSharedValue(0);
  useEffect(() => {
    if (reduce) {
      y.value = 0;
      return;
    }
    y.value = withRepeat(withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.quad) }), -1, true);
    return () => cancelAnimation(y);
  }, [reduce, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: (y.value - 0.5) * 150 }] }));
  return <Animated.View style={[styles.line, style]} />;
}

const styles = StyleSheet.create({
  scan: { height: 330, borderRadius: 24, borderCurve: "continuous", backgroundColor: colors.ink, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  frame: { width: 210, height: 210 },
  corner: { position: "absolute", width: 44, height: 44, borderColor: "#FFFFFF" },
  line: { position: "absolute", left: 14, right: 14, top: "50%", height: 2, backgroundColor: colors.mauveLight },
  hint: { position: "absolute", bottom: 18, color: colors.inkSoft },
  perm: { position: "absolute", left: 24, right: 24, bottom: 18, alignItems: "center", gap: 10 },
  busy: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(10,10,11,0.5)", alignItems: "center", justifyContent: "center" },
});
