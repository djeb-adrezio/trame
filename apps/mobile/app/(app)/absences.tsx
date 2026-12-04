import { CameraView, useCameraPermissions } from "expo-camera";
import { Camera, CheckCircle2, FileCheck2, RotateCcw, X } from "lucide-react-native";
import { useRef, useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import type { AbsenceItem, LearnerAttendanceResponse } from "@api/types";
import { Badge, type BadgeTone } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { HScroll, Pill } from "@/components/Controls";
import { Alert, Empty, Loader, OfflineBanner } from "@/components/Feedback";
import { Field, Input } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { List, Row } from "@/components/List";
import { Body, HeaderBar, Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { T } from "@/components/Text";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { duree, jourCourt, pourcent, plage } from "@/lib/format";
import { useToast } from "@/lib/toast";
import { colors, fonts } from "@/theme";

const REASONS = [
  { key: "maladie", label: "Maladie" },
  { key: "transport", label: "Transport" },
  { key: "rdv", label: "Rendez-vous administratif" },
  { key: "autre", label: "Autre" },
] as const;
type Reason = (typeof REASONS)[number]["key"];

const MAX_PHOTO = 2_700_000;

function statusOf(a: AbsenceItem): { label: string; tone: BadgeTone; dot: string } {
  if (a.toJustify) return { label: a.justificationStatus === "refusee" ? "Refusée" : "À justifier", tone: "rouge", dot: colors.rouge };
  if (a.justificationStatus === "en_attente") return { label: "En validation", tone: "roi", dot: colors.roi };
  if (a.status === "excuse" || a.justificationStatus === "acceptee") return { label: "Justifiée", tone: "emeraude", dot: colors.emeraude };
  if (a.status === "retard") return { label: "Retard", tone: "outline", dot: colors.text4 };
  return { label: "Non justifiée", tone: "neutral", dot: colors.text4 };
}

/** Absences de l'apprenant (maquette Absences) + justification avec photo du justificatif. */
export default function Absences() {
  const state = useApi<LearnerAttendanceResponse>("/attendance");
  const [current, setCurrent] = useState<AbsenceItem | null>(null);

  return (
    <Screen soft>
      <HeaderBar title="Absences" />
      <Body gap={14} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
        <OfflineBanner />
        <Loader state={state} rows={3}>
          {(data) => (
            <>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Card padding={12} gap={2} style={{ flex: 1 }}>
                  <T v="xs" c="text4">
                    Assiduité
                  </T>
                  <T v="h2" num>
                    {data.rate == null ? "—" : pourcent(data.rate)}
                  </T>
                </Card>
                <Card padding={12} gap={2} tone={data.toJustify ? "rouge" : "default"} style={{ flex: 1 }}>
                  <T v="xs" style={{ color: data.toJustify ? colors.rouge : colors.text4 }}>
                    À justifier
                  </T>
                  <T v="h2" num style={{ color: data.toJustify ? colors.rouge : colors.text }}>
                    {data.toJustify}
                  </T>
                </Card>
                <Card padding={12} gap={2} style={{ flex: 1 }}>
                  <T v="xs" c="text4">
                    Justifiées
                  </T>
                  <T v="h2" num>
                    {data.justified}
                  </T>
                </Card>
              </View>

              {data.absences.length ? (
                <List>
                  {data.absences.map((a) => {
                    const s = statusOf(a);
                    return (
                      <Row
                        key={a.id}
                        title={`${jourCourt(a.startsAt)} · ${plage(a.startsAt, a.endsAt)}`}
                        subtitle={`${a.justification ?? a.courseTitle} · ${duree(a.hours)}`}
                        left={<View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: s.dot }} />}
                        right={<Badge label={s.label} tone={s.tone} />}
                        onPress={a.toJustify ? () => setCurrent(a) : undefined}
                        chevron={false}
                        accessibilityLabel={`${a.courseTitle}, ${jourCourt(a.startsAt)}, ${s.label}${a.toJustify ? ". Justifier" : ""}`}
                      />
                    );
                  })}
                </List>
              ) : (
                <Empty icon={CheckCircle2} title="Aucune absence" text="Continuez comme ça : votre assiduité est parfaite." />
              )}
              <T v="xs" c="text4">
                Votre employeur et le CFA sont informés automatiquement de chaque absence, comme le prévoit votre contrat.
              </T>
            </>
          )}
        </Loader>
      </Body>
      {current ? (
        <JustifySheet
          absence={current}
          onClose={() => setCurrent(null)}
          onDone={() => {
            setCurrent(null);
            invalidate("/attendance");
          }}
        />
      ) : null}
    </Screen>
  );
}

function JustifySheet({ absence, onClose, onDone }: { absence: AbsenceItem; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState<Reason>("maladie");
  const [comment, setComment] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    try {
      await api("/attendance/justificatif", { body: { attendanceId: absence.id, reason, comment: comment.trim() || undefined, photo: photo ?? undefined }, timeoutMs: 60_000 });
      toast({ title: "Justificatif envoyé", text: "L'équipe du centre va le valider.", tone: "emeraude" });
      onDone();
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(500, "Erreur inattendue.");
      setError(err.offline ? "Pas de réseau : réessayez une fois connecté·e (la photo est conservée tant que la fenêtre reste ouverte)." : err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible
      onClose={onClose}
      title="Justifier l'absence"
      subtitle={`${jourCourt(absence.startsAt)} · ${plage(absence.startsAt, absence.endsAt)} · ${absence.courseTitle}`}
      footer={<Button label="Envoyer le justificatif" variant="primary" loading={busy} onPress={() => void send()} haptic />}
    >
      {camera ? (
        <PhotoTaker
          onCancel={() => setCamera(false)}
          onTaken={(uri) => {
            setPhoto(uri);
            setCamera(false);
          }}
        />
      ) : (
        <>
          <View style={{ gap: 8 }}>
            <T v="label">Motif</T>
            <HScroll>
              {REASONS.map((r) => (
                <Pill key={r.key} label={r.label} on={reason === r.key} onPress={() => setReason(r.key)} />
              ))}
            </HScroll>
          </View>
          <View style={{ gap: 8 }}>
            <T v="label">Justificatif</T>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={styles.photo}>
                {photo ? (
                  <Image source={{ uri: photo }} style={{ width: "100%", height: "100%", borderRadius: 13 }} resizeMode="cover" accessibilityLabel="Photo du justificatif" />
                ) : (
                  <>
                    <Icon as={FileCheck2} size={22} c="text4" />
                    <T v="xs" c="text4">
                      Aucune photo
                    </T>
                  </>
                )}
              </View>
              <View style={{ flex: 1, gap: 8 }}>
                <Button label={photo ? "Reprendre la photo" : "Photographier"} icon={photo ? RotateCcw : Camera} size="md" onPress={() => setCamera(true)} />
                {photo ? <Button label="Retirer la photo" variant="ghost" size="sm" onPress={() => setPhoto(null)} /> : null}
              </View>
            </View>
            <T v="xs" c="text4">
              Certificat médical, attestation de retard, convocation… La photo est transmise uniquement à l'équipe du centre.
            </T>
          </View>
          <Field label="Commentaire" optional>
            <Input value={comment} onChangeText={setComment} multiline maxLength={500} placeholder="Précisez si besoin" />
          </Field>
          {error ? <Alert tone="rouge">{error}</Alert> : null}
        </>
      )}
    </Sheet>
  );
}

/** Prise de photo du justificatif (expo-camera), compressée pour rester sous 2 Mo. */
function PhotoTaker({ onTaken, onCancel }: { onTaken: (dataUri: string) => void; onCancel: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const ref = useRef<CameraView>(null);
  const [size, setSize] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onReady() {
    try {
      const sizes = (await ref.current?.getAvailablePictureSizesAsync()) ?? [];
      // Taille moyenne (≈ 1 280 px de large) : lisible et légère.
      const pick = sizes
        .map((s) => ({ s, w: Number(s.split("x")[0]) || 0 }))
        .filter((x) => x.w >= 960 && x.w <= 1920)
        .sort((a, b) => a.w - b.w)[0];
      if (pick) setSize(pick.s);
    } catch {
      /* taille par défaut */
    }
  }

  async function shoot() {
    setBusy(true);
    setError(null);
    try {
      let quality = 0.5;
      let shot = await ref.current?.takePictureAsync({ quality, base64: true, skipProcessing: false });
      while (shot?.base64 && shot.base64.length > MAX_PHOTO && quality > 0.15) {
        quality -= 0.15;
        shot = await ref.current?.takePictureAsync({ quality, base64: true });
      }
      if (!shot?.base64) throw new Error("vide");
      if (shot.base64.length > MAX_PHOTO) {
        setError("La photo est trop lourde. Éloignez-vous un peu du document et réessayez.");
        return;
      }
      onTaken(`data:image/jpeg;base64,${shot.base64}`);
    } catch {
      setError("La photo n'a pas pu être prise. Réessayez.");
    } finally {
      setBusy(false);
    }
  }

  if (!permission) return null;
  if (!permission.granted) {
    return (
      <View style={{ gap: 12 }}>
        <Alert tone="roi" title="Appareil photo">
          {permission.canAskAgain ? "Autorisez l'appareil photo pour photographier votre justificatif." : "L'accès à l'appareil photo est refusé : activez-le dans les réglages du téléphone."}
        </Alert>
        {permission.canAskAgain ? <Button label="Autoriser l'appareil photo" variant="primary" onPress={() => void requestPermission()} /> : null}
        <Button label="Annuler" variant="ghost" size="sm" onPress={onCancel} />
      </View>
    );
  }
  return (
    <View style={{ gap: 12 }}>
      <View style={styles.cam}>
        <CameraView ref={ref} style={StyleSheet.absoluteFill} facing="back" pictureSize={size} onCameraReady={() => void onReady()} />
        <View style={{ position: "absolute", top: 10, right: 10 }}>
          <IconButton icon={X} label="Annuler la photo" tone="ink" onPress={onCancel} />
        </View>
      </View>
      {error ? <Alert tone="rouge">{error}</Alert> : null}
      <Button label="Prendre la photo" variant="primary" icon={Camera} loading={busy} onPress={() => void shoot()} haptic />
      <T v="xs" c="text4" center style={{ fontFamily: fonts.regular }}>
        Cadrez le document en entier, à plat et bien éclairé.
      </T>
    </View>
  );
}

const styles = StyleSheet.create({
  photo: { width: 96, height: 120, borderRadius: 14, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg2, alignItems: "center", justifyContent: "center", gap: 6, overflow: "hidden" },
  cam: { height: 360, borderRadius: 20, overflow: "hidden", backgroundColor: colors.ink },
});
