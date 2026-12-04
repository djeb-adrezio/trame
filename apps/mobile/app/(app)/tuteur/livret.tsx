import { useLocalSearchParams, useRouter } from "expo-router";
import { BookOpen, CheckCircle2, Zap } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import type { BoostResponse, TutorApprenticesResponse, TutorLivretResponse } from "@api/types";
import { BoostChip } from "@/components/Brand";
import { Button } from "@/components/Button";
import { HScroll, Pill, Rate } from "@/components/Controls";
import { Alert, Empty, ErrorState, Loader, OfflineBanner, Skeleton } from "@/components/Feedback";
import { Field, Input } from "@/components/Field";
import { List } from "@/components/List";
import { Body, Foot, HeaderBar, Screen } from "@/components/Screen";
import { SignaturePad } from "@/components/SignaturePad";
import { TabBar } from "@/components/TabBar";
import { T } from "@/components/Text";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { dateLongue } from "@/lib/format";
import { useToast } from "@/lib/toast";
import { colors } from "@/theme";

const LEVELS = ["Non acquis", "En cours", "Acquis", "Maîtrisé"];

/** Évaluation du livret par le tuteur (maquette TuteurEvaluation) : compétences 1 à 4, appréciation, signature. */
export default function TuteurLivret() {
  const params = useLocalSearchParams<{ learnerId?: string }>();
  const apprentices = useApi<TutorApprenticesResponse>("/tutor/apprentis");
  const [learnerId, setLearnerId] = useState<string | null>(params.learnerId ?? null);
  const list = apprentices.data?.apprentices ?? [];
  const id = learnerId ?? list[0]?.id ?? null;

  return (
    <Screen keyboard>
      <HeaderBar title="Livret d'apprentissage" hideBack={!params.learnerId} />
      {apprentices.data === undefined && !params.learnerId ? (
        <Body>{apprentices.error ? <ErrorState error={apprentices.error} onRetry={() => void apprentices.reload()} /> : <Skeleton rows={4} />}</Body>
      ) : !id ? (
        <Body>
          <Empty icon={BookOpen} title="Aucun apprenti" text="Aucun livret à évaluer pour le moment." />
        </Body>
      ) : (
        <>
          {list.length > 1 ? (
            <View style={{ paddingHorizontal: 20, paddingBottom: 10 }}>
              <HScroll>
                {list.map((a) => (
                  <Pill key={a.id} label={a.name} on={a.id === id} onPress={() => setLearnerId(a.id)} />
                ))}
              </HScroll>
            </View>
          ) : null}
          <Evaluation key={id} learnerId={id} withTabs={!params.learnerId} />
        </>
      )}
      {!params.learnerId ? <TabBar /> : null}
    </Screen>
  );
}

function Evaluation({ learnerId, withTabs }: { learnerId: string; withTabs: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const state = useApi<TutorLivretResponse>(`/tutor/livret?learnerId=${learnerId}`);
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [comment, setComment] = useState("");
  const [signature, setSignature] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "send" | "boost">(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!state.data) return;
    setLevels(Object.fromEntries(state.data.skills.map((s) => [s.skill, s.level])));
    setComment(state.data.entry.tutorComment ?? "");
  }, [state.data?.entry.id, state.data?.entry.period]); // eslint-disable-line react-hooks/exhaustive-deps

  async function rewrite() {
    if (comment.trim().length < 5) return;
    setBusy("boost");
    try {
      const res = await api<BoostResponse>("/boost", { body: { mode: "chat", question: `Reformule cette appréciation de tuteur pour un livret d'apprentissage, de façon claire, bienveillante et professionnelle, en 2 ou 3 phrases, sans rien inventer. Réponds uniquement par l'appréciation : « ${comment} »` }, timeoutMs: 45_000 });
      if (!res.fallback && res.answer.trim()) setComment(res.answer.trim().replace(/^«\s*|\s*»$/g, "").slice(0, 2000));
      else toast({ title: "Boost est indisponible", text: "Votre texte est conservé.", tone: "roi" });
    } catch (e) {
      toast({ title: "Boost est indisponible", text: e instanceof ApiError ? e.message : undefined, tone: "rouge" });
    } finally {
      setBusy(null);
    }
  }

  async function send() {
    if (!state.data || !signature) return;
    setBusy("send");
    setError(null);
    try {
      await api("/tutor/evaluation", {
        body: {
          learnerId,
          entryId: state.data.entry.id,
          skills: state.data.skills.map((s) => ({ skill: s.skill, level: levels[s.skill] ?? 0 })),
          comment: comment.trim(),
          signature,
        },
      });
      invalidate("/tutor");
      toast({ title: "Livret signé et envoyé au centre", text: `${state.data.learner.name} · ${state.data.entry.period}`, tone: "emeraude" });
      if (router.canGoBack()) router.back();
      else router.replace("/tuteur");
    } catch (e) {
      setError(e instanceof ApiError ? (e.offline ? "Pas de réseau : votre évaluation reste à l'écran, réessayez une fois connecté·e." : e.message) : "Envoi impossible.");
    } finally {
      setBusy(null);
    }
  }

  const skills = state.data?.skills ?? [];
  const rated = skills.filter((s) => (levels[s.skill] ?? 0) > 0).length;
  const signed = !!state.data?.entry.tutorSignedAt;
  const ready = skills.length > 0 && rated === skills.length && !!signature;

  return (
    <>
      <Body gap={12} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
        <OfflineBanner />
        <Loader state={state} rows={4}>
          {(data) => (
            <>
              <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <T v="small" c="text3" style={{ flex: 1 }}>
                  {data.learner.name} · {data.entry.period}
                </T>
                <T v="small" w="semibold" num>
                  {rated} / {skills.length} évaluées
                </T>
              </View>
              {signed ? (
                <Alert tone="emeraude" icon={CheckCircle2} title="Période déjà signée">
                  {`Signée le ${dateLongue(data.entry.tutorSignedAt)}. Une nouvelle signature remplace la précédente.`}
                </Alert>
              ) : null}
              <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2 }}>
                {LEVELS.map((l, i) => (
                  <T key={l} v="xs" c="text4">
                    {i + 1} {l}
                  </T>
                ))}
              </View>
              {skills.length ? (
                <List>
                  {skills.map((s) => (
                    <View key={s.skill} style={{ paddingVertical: 10, paddingHorizontal: 14, gap: 8 }}>
                      <T v="small" w="semibold">
                        {s.skill}
                      </T>
                      <Rate value={levels[s.skill] ?? 0} onChange={(v) => setLevels((x) => ({ ...x, [s.skill]: v }))} label={s.skill} />
                    </View>
                  ))}
                </List>
              ) : (
                <Empty icon={BookOpen} title="Aucune compétence définie" text="Le centre n'a pas encore défini les compétences de cette formation." />
              )}
              <Field label="Appréciation du tuteur">
                <Input value={comment} onChangeText={setComment} multiline maxLength={2000} placeholder="Points forts, axes de progrès…" />
              </Field>
              <View style={{ alignSelf: "flex-start" }}>
                <BoostChip label={busy === "boost" ? "Boost reformule…" : "Reformuler avec Boost"} icon={Zap} height={36} onPress={() => void rewrite()} />
              </View>
              <View style={{ gap: 6 }}>
                <T v="label">Signature</T>
                <SignaturePad onChange={setSignature} height={110} />
              </View>
              {error ? <Alert tone="rouge">{error}</Alert> : null}
              {!ready && skills.length ? (
                <T v="xs" style={{ color: colors.text4 }}>
                  {rated < skills.length ? "Évaluez chaque compétence, puis signez pour envoyer." : "Signez dans le cadre pour envoyer."}
                </T>
              ) : null}
            </>
          )}
        </Loader>
      </Body>
      <Foot inset={!withTabs}>
        <Button label="Signer et envoyer au centre" variant="primary" loading={busy === "send"} disabled={!ready} onPress={() => void send()} haptic />
      </Foot>
    </>
  );
}
