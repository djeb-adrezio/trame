import { ChevronDown, ClipboardList, Minus, Plus } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { TrainerGradesResponse } from "@api/types";
import { Appear } from "@/components/Appear";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Checkbox, Switch } from "@/components/Controls";
import { Alert, Empty, ErrorState, OfflineBanner, Skeleton } from "@/components/Feedback";
import { Field, Input } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { List, Row } from "@/components/List";
import { PressableScale } from "@/components/Pressable";
import { Body, Foot, HeaderBar, Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { TabBar } from "@/components/TabBar";
import { T } from "@/components/Text";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { jourMois, nombre, note } from "@/lib/format";
import { useToast } from "@/lib/toast";
import { colors, fonts } from "@/theme";

type Draft = Record<string, { score: number | null; absent: boolean; comment: string | null }>;

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, Math.round(n * 4) / 4));

/** Saisie des notes (maquette FormateurNotes) : − / + par demi-point, absence, publication. */
export default function FormateurNotes() {
  const toast = useToast();
  const [evaluationId, setEvaluationId] = useState<string | null>(null);
  const state = useApi<TrainerGradesResponse>(evaluationId ? `/grades?evaluationId=${evaluationId}` : "/grades");
  const [draft, setDraft] = useState<Draft>({});
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const [picker, setPicker] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  const ev = state.data?.evaluation ?? null;
  const outOf = ev?.outOf ?? 20;

  // Nouvelle évaluation affichée : on repart des notes enregistrées.
  useEffect(() => {
    setDraft({});
  }, [ev?.id]);

  const rows = useMemo(
    () =>
      (state.data?.rows ?? []).map((r) => {
        const d = draft[r.learnerId];
        return { ...r, score: d ? d.score : r.score, absent: d ? d.absent : r.absent, comment: d ? d.comment : r.comment, dirty: !!d };
      }),
    [state.data, draft],
  );
  const scores = rows.filter((r) => !r.absent && r.score != null).map((r) => r.score!);
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
  const done = rows.filter((r) => r.absent || r.score != null).length;
  const dirty = rows.filter((r) => r.dirty);

  function set(id: string, patch: Partial<Draft[string]>) {
    const base = rows.find((r) => r.learnerId === id);
    if (!base) return;
    setDraft((d) => {
      const prev = d[id] ?? { score: base.score, absent: base.absent, comment: base.comment };
      return { ...d, [id]: { ...prev, ...patch } };
    });
  }

  function step(id: string, delta: number) {
    const r = rows.find((x) => x.learnerId === id);
    if (!r) return;
    const cur = r.score ?? outOf / 2;
    set(id, { score: clamp(r.score == null ? cur : cur + delta, outOf), absent: false });
  }

  async function publish() {
    if (!ev || !dirty.length) return;
    setBusy(true);
    try {
      const res = await api<{ saved: number; rejected: { learnerId: string; reason: string }[]; notified: number }>("/grades", {
        body: { evaluationId: ev.id, notify, grades: dirty.map((r) => ({ learnerId: r.learnerId, score: r.absent ? null : r.score, absent: r.absent, comment: r.comment })) },
      });
      setDraft({});
      invalidate("/grades");
      toast({
        title: "Notes publiées",
        text: `${res.saved} note${res.saved > 1 ? "s" : ""} enregistrée${res.saved > 1 ? "s" : ""}${notify && res.notified ? ` · ${res.notified} apprenant${res.notified > 1 ? "s" : ""} prévenu${res.notified > 1 ? "s" : ""}` : ""}`,
        tone: "emeraude",
      });
      if (res.rejected.length) toast({ title: "Certaines notes ont été refusées", text: res.rejected[0]?.reason, tone: "rouge" });
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(500, "Erreur inattendue.");
      toast({ title: "Publication impossible", text: err.offline ? "Pas de réseau : vos saisies restent à l'écran, réessayez une fois connecté·e." : err.message, tone: "rouge" });
    } finally {
      setBusy(false);
    }
  }

  const editRow = rows.find((r) => r.learnerId === editing) ?? null;

  /** Évaluation affichée et indicateurs, épinglés sous la barre de navigation. */
  const summary =
    state.data && ev ? (
      <View style={{ gap: 10 }}>
        <PressableScale
          onPress={() => setPicker(true)}
          accessibilityRole="button"
          accessibilityLabel={`Évaluation : ${ev.title}. Changer d'évaluation`}
          scaleTo={0.98}
          style={({ pressed }) => ({ gap: 2, opacity: pressed ? 0.7 : 1 })}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <T v="h3" style={{ fontSize: 17, flexShrink: 1 }}>
              {ev.title}
            </T>
            {state.data.evaluations.length > 1 ? <Icon as={ChevronDown} size={18} c="text3" /> : null}
          </View>
          <T v="small" c="text3">
            {[ev.sessionName, `sur ${ev.outOf}`, `coefficient ${nombre(ev.coefficient, 1)}`, ev.block, jourMois(ev.date)].filter(Boolean).join(" · ")}
          </T>
        </PressableScale>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Card tone="sunk" padding={10} gap={2} style={{ flex: 1, paddingHorizontal: 12 }}>
            <T v="xs" c="text4">
              Moyenne du groupe
            </T>
            <T v="h2" num>
              {note(avg)}
            </T>
          </Card>
          <Card tone="sunk" padding={10} gap={2} style={{ flex: 1, paddingHorizontal: 12 }}>
            <T v="xs" c="text4">
              Saisies
            </T>
            <T v="h2" num>
              {done} / {rows.length}
            </T>
          </Card>
        </View>
      </View>
    ) : undefined;

  return (
    <Screen>
      <HeaderBar title="Saisie des notes" accessory={summary} />
      {state.data === undefined ? (
        <Body>{state.error ? <ErrorState error={state.error} onRetry={() => void state.reload()} /> : <Skeleton rows={5} />}</Body>
      ) : !ev ? (
        <Body>
          <Empty icon={ClipboardList} title="Aucune évaluation" text="Les évaluations de vos promotions, créées depuis l'espace web, apparaîtront ici pour la saisie." />
        </Body>
      ) : (
        <>
          <Body flush gap={0} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
            <View style={{ paddingHorizontal: 20, paddingTop: rows.length ? 0 : 10 }}>
              <OfflineBanner />
            </View>
            {rows.map((r) => {
              const low = !r.absent && r.score != null && r.score < outOf / 2;
              const sub = r.absent ? "Absent·e · rattrapage à planifier" : low ? "Sous la moyenne · un soutien est conseillé" : r.score == null ? "Non saisie" : r.dirty ? "Modifiée · à publier" : "Saisie";
              return (
                <Appear key={r.learnerId} style={styles.row}>
                  <PressableScale
                    style={({ pressed }) => ({ flex: 1, gap: 1, opacity: pressed ? 0.6 : 1 })}
                    scaleTo={false}
                    onPress={() => setEditing(r.learnerId)}
                    accessibilityRole="button"
                    accessibilityLabel={`${r.name}, ${r.absent ? "absent" : r.score == null ? "non saisie" : `${note(r.score)} sur ${outOf}`}. Modifier`}
                  >
                    <T v="rowTitle" style={{ fontSize: 14 }} numberOfLines={1}>
                      {r.name}
                    </T>
                    <T v="rowSub" style={r.absent || low ? { color: colors.rouge } : r.dirty ? { color: colors.mauve } : undefined}>
                      {sub}
                    </T>
                  </PressableScale>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <PressableScale
                      style={({ pressed }) => [styles.rate, pressed && { backgroundColor: colors.bg3 }]}
                      scaleTo={0.88}
                      haptic="selection"
                      onPress={() => step(r.learnerId, -0.5)}
                      accessibilityRole="button"
                      accessibilityLabel={`Retirer un demi-point à ${r.name}`}
                    >
                      <Icon as={Minus} size={16} c="text2" />
                    </PressableScale>
                    <PressableScale onPress={() => setEditing(r.learnerId)} scaleTo={0.94} accessibilityElementsHidden importantForAccessibility="no">
                      <T style={{ width: 50, textAlign: "center", fontFamily: fonts.mono, fontSize: 16, fontWeight: "700", color: r.absent ? colors.rouge : colors.text }}>{r.absent ? "ABS" : r.score == null ? "—" : note(r.score, 2)}</T>
                    </PressableScale>
                    <PressableScale
                      style={({ pressed }) => [styles.rate, pressed && { backgroundColor: colors.bg3 }]}
                      scaleTo={0.88}
                      haptic="selection"
                      onPress={() => step(r.learnerId, 0.5)}
                      accessibilityRole="button"
                      accessibilityLabel={`Ajouter un demi-point à ${r.name}`}
                    >
                      <Icon as={Plus} size={16} c="text2" />
                    </PressableScale>
                  </View>
                </Appear>
              );
            })}
          </Body>
          <Foot>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <T v="small">Notifier les apprenants</T>
              <Switch value={notify} onChange={setNotify} label="Notifier les apprenants" />
            </View>
            <Button label={dirty.length ? `Publier ${dirty.length} note${dirty.length > 1 ? "s" : ""}` : "Aucune modification"} variant="primary" loading={busy} disabled={!dirty.length} onPress={() => void publish()} haptic />
          </Foot>
        </>
      )}
      {!ev ? <TabBar /> : null}

      <Sheet visible={picker} onClose={() => setPicker(false)} title="Choisir une évaluation">
        <List>
          {(state.data?.evaluations ?? []).map((e) => (
            <Row
              key={e.id}
              title={e.title}
              subtitle={`${e.sessionName} · ${jourMois(e.date)} · ${e.graded} / ${e.total} saisies`}
              right={e.id === ev?.id ? <Badge label="Affichée" tone="ink" /> : e.graded >= e.total && e.total ? <Badge label="Complète" tone="emeraude" /> : null}
              onPress={() => {
                if (dirty.length && e.id !== ev?.id) {
                  toast({ title: "Publiez d'abord vos saisies", text: "Des notes modifiées n'ont pas encore été publiées.", tone: "roi" });
                  return;
                }
                setEvaluationId(e.id);
                setPicker(false);
              }}
              chevron={false}
            />
          ))}
        </List>
      </Sheet>

      {editRow ? (
        <EditSheet
          key={editRow.learnerId}
          name={editRow.name}
          outOf={outOf}
          initial={{ score: editRow.score, absent: editRow.absent, comment: editRow.comment }}
          onClose={() => setEditing(null)}
          onSave={(v) => {
            set(editRow.learnerId, v);
            setEditing(null);
          }}
        />
      ) : null}
    </Screen>
  );
}

function EditSheet({ name, outOf, initial, onClose, onSave }: { name: string; outOf: number; initial: Draft[string]; onClose: () => void; onSave: (v: Draft[string]) => void }) {
  const [value, setValue] = useState(initial.score == null ? "" : String(initial.score).replace(".", ","));
  const [absent, setAbsent] = useState(initial.absent);
  const [comment, setComment] = useState(initial.comment ?? "");
  const parsed = value.trim() === "" ? null : Number(value.replace(",", "."));
  const invalid = !absent && parsed != null && (Number.isNaN(parsed) || parsed < 0 || parsed > outOf);
  return (
    <Sheet
      visible
      onClose={onClose}
      title={name}
      subtitle={`Note sur ${outOf}`}
      footer={<Button label="Valider" variant="primary" disabled={invalid} onPress={() => onSave({ score: absent || parsed == null ? null : clamp(parsed, outOf), absent, comment: comment.trim() || null })} />}
    >
      <Field label="Note" error={invalid ? `Saisissez une note entre 0 et ${outOf}.` : null} hint="Arrondie au quart de point.">
        <Input value={absent ? "" : value} onChangeText={setValue} keyboardType="decimal-pad" editable={!absent} placeholder={absent ? "Absent·e" : `0 à ${outOf}`} invalid={invalid} autoFocus />
      </Field>
      <Checkbox value={absent} onChange={setAbsent} label="Absent·e à l'évaluation" />
      <Field label="Appréciation" optional>
        <Input value={comment} onChangeText={setComment} multiline maxLength={500} placeholder="Un mot pour l'apprenant" />
      </Field>
      {absent ? <Alert tone="roi">L'absence est signalée à l'apprenant ; un rattrapage pourra être planifié.</Alert> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 58, paddingVertical: 6, paddingHorizontal: 20, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  rate: { width: 44, height: 44, borderRadius: 12, borderCurve: "continuous", borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
});
