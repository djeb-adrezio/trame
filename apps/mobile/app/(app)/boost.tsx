import { useRouter } from "expo-router";
import { ArrowUp, Check, ChevronLeft, ExternalLink, ListChecks, Pencil, RotateCcw, X, Zap } from "lucide-react-native";
import { useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BoostActionResult, BoostLink, BoostProposal, BoostQuiz, BoostResponse } from "@api/types";
import { Badge } from "@/components/Badge";
import { BoostChip, BoostMark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { HScroll, Pill } from "@/components/Controls";
import { OfflineBanner } from "@/components/Feedback";
import { Field, Input } from "@/components/Field";
import { IconButton } from "@/components/IconButton";
import { Sheet } from "@/components/Sheet";
import { T } from "@/components/Text";
import { api, ApiError } from "@/lib/api";
import { API_URL } from "@/lib/config";
import { useMe } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { colors, fonts } from "@/theme";

/** Carte d'action proposée par Boost : rien n'est exécuté avant « Confirmer ». */
type ActionCard = BoostProposal & { status: "pending" | "done" | "cancelled"; result?: BoostActionResult };

type Msg =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; text: string; fallback?: boolean; quiz?: BoostQuiz; topic?: string; picked?: number | null; cards?: ActionCard[]; links?: BoostLink[] }
  | { id: string; role: "error"; text: string; retry: () => void };

const STARTERS: Record<string, string[]> = {
  apprenant: ["Prépare-moi un quiz sur mon prochain cours", "Explique-moi comment justifier une absence", "Aide-moi à organiser mes révisions"],
  candidat: ["Comment se passe l'entretien d'admission ?", "Comment trouver une entreprise d'accueil ?", "Quelles aides pour financer ma formation ?"],
  formateur: ["Propose une activité de 15 minutes pour démarrer la séance", "Rédige une appréciation encourageante", "Prépare un quiz de révision"],
  tuteur: ["Comment évaluer les compétences de mon apprenti ?", "Que faire si mon apprenti est souvent absent ?", "Rédige un commentaire pour le livret"],
  direction: ["Quels contrats ne sont pas encore déposés ?", "Quels apprentis sont en alerte cette semaine ?", "Planifie un cours de révision pour une promotion", "Quels indicateurs Qualiopi sont propres aux CFA ?"],
};

let seq = 0;
const uid = () => `${Date.now()}-${seq++}`;

/** Boost, l'assistant IA (maquette Boost) : questions libres et quiz de révision. */
export default function Boost() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { me } = useMe();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [score, setScore] = useState({ good: 0, total: 0 });
  const list = useRef<FlatList<Msg>>(null);
  const starters = STARTERS[me?.area ?? "apprenant"] ?? STARTERS.apprenant;

  const history = () =>
    messages
      .filter((m): m is Extract<Msg, { role: "user" | "assistant" }> => m.role === "user" || m.role === "assistant")
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.role === "assistant" ? withCards(m.quiz ? `${m.text} ${m.quiz.question}` : m.text, m.cards) : m.text }));

  async function ask(question: string, mode: "chat" | "quiz" = /quiz/i.test(question) ? "quiz" : "chat") {
    const q = question.trim();
    if (!q || busy) return;
    setText("");
    setBusy(true);
    setMessages((m) => [...m.filter((x) => x.role !== "error"), { id: uid(), role: "user", text: q }]);
    try {
      const res = await api<BoostResponse>("/boost", { body: { mode, question: q, history: mode === "chat" ? history() : [] }, timeoutMs: 45_000 });
      const cards = (res.proposals ?? []).map((p): ActionCard => ({ ...p, status: "pending" }));
      setMessages((m) => [...m, { id: uid(), role: "assistant", text: res.answer, fallback: res.fallback, quiz: res.quiz, topic: mode === "quiz" ? q : undefined, picked: null, cards, links: res.links }]);
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError(500, "Erreur inattendue.");
      setMessages((m) => [...m, { id: uid(), role: "error", text: err.offline ? "Boost a besoin du réseau. Réessayez une fois connecté·e." : err.message, retry: () => void ask(q, mode) }]);
    } finally {
      setBusy(false);
    }
  }

  function pick(id: string, i: number) {
    const target = messages.find((m) => m.id === id);
    if (!target || target.role !== "assistant" || !target.quiz || target.picked != null) return;
    setScore((s) => ({ good: s.good + (i === target.quiz!.answer ? 1 : 0), total: s.total + 1 }));
    setMessages((all) => all.map((m) => (m.id === id && m.role === "assistant" ? { ...m, picked: i } : m)));
  }

  function patchCard(msgId: string, cardId: string, patch: Partial<ActionCard>) {
    setMessages((all) => all.map((m) => (m.id === msgId && m.role === "assistant" ? { ...m, cards: m.cards?.map((c) => (c.id === cardId ? { ...c, ...patch } : c)) } : m)));
  }

  const lastQuiz = [...messages].reverse().find((m): m is Extract<Msg, { role: "assistant" }> => m.role === "assistant" && !!m.quiz);

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ flex: 1, paddingTop: insets.top + 6 }}>
        <View style={styles.head}>
          <IconButton icon={ChevronLeft} iconSize={22} tone="ghost" label="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />
          <BoostMark size={36} radius={11} />
          <View style={{ flex: 1 }}>
            <T v="h3">Boost</T>
            <T v="xs" c="text4">
              {me?.area === "direction" ? "Expert formation · agit sur confirmation" : "Assistant IA · connaît votre parcours"}
            </T>
          </View>
          <IconButton
            icon={RotateCcw}
            tone="ghost"
            label="Nouvelle conversation"
            disabled={!messages.length}
            onPress={() => {
              setMessages([]);
              setScore({ good: 0, total: 0 });
            }}
          />
        </View>
        <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
          <OfflineBanner />
        </View>
        <FlatList
          ref={list}
          data={messages}
          keyExtractor={(m) => m.id}
          onContentSizeChange={() => list.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ padding: 20, paddingTop: 14, gap: 12, flexGrow: 1, justifyContent: "flex-end" }}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <View style={{ gap: 14 }}>
              <View style={[styles.bub, styles.ai]}>
                <T style={styles.txt}>
                  Bonjour {(me?.user.name ?? "").split(" ")[0]}, je suis Boost. {me?.area === "direction" ? "Posez-moi une question de réglementation, de Qualiopi ou de financement, ou demandez une action : je prépare une carte que vous confirmez." : "Posez-moi une question sur votre formation, ou demandez un quiz pour réviser."}
                </T>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {starters.map((s) => (
                  <BoostChip key={s} label={s} onPress={() => void ask(s)} />
                ))}
              </View>
            </View>
          }
          renderItem={({ item: m }) => {
            if (m.role === "user")
              return (
                <View style={[styles.bub, styles.me]}>
                  <T style={[styles.txt, { color: colors.onInk }]}>{m.text}</T>
                </View>
              );
            if (m.role === "error")
              return (
                <View style={[styles.bub, styles.err]}>
                  <T style={[styles.txt, { color: colors.rougeInk }]}>{m.text}</T>
                  <Pressable onPress={m.retry} accessibilityRole="button" hitSlop={8}>
                    <T style={{ color: colors.rougeInk, fontFamily: fonts.semibold, fontSize: 13 }}>Réessayer</T>
                  </Pressable>
                </View>
              );
            return (
              <View style={[styles.bub, styles.ai, { maxWidth: "92%", gap: 10 }]}>
                <T style={styles.txt}>{m.text}</T>
                {m.quiz ? (
                  <View style={styles.quiz}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <T v="xs" c="text4">
                        Question {Math.max(1, score.total + (m.picked == null ? 1 : 0))}
                      </T>
                      <T v="xs" style={{ color: colors.mauve, fontFamily: fonts.semibold }}>
                        Score {score.good}
                      </T>
                    </View>
                    <T v="small" w="semibold">
                      {m.quiz.question}
                    </T>
                    {m.quiz.options.map((o, i) => {
                      const answered = m.picked != null;
                      const good = i === m.quiz!.answer;
                      const style = !answered ? styles.opt : good ? [styles.opt, styles.optGood] : i === m.picked ? [styles.opt, styles.optBad] : [styles.opt, { opacity: 0.6 }];
                      return (
                        <Pressable key={o} disabled={answered} onPress={() => pick(m.id, i)} accessibilityRole="button" accessibilityState={{ selected: m.picked === i, disabled: answered }} style={style}>
                          <T v="small" style={{ color: answered && good ? colors.emeraudeInk : answered && i === m.picked ? colors.rougeInk : colors.text }}>
                            {o}
                          </T>
                        </Pressable>
                      );
                    })}
                    {m.picked != null ? (
                      <T v="xs" c="text3">
                        {m.picked === m.quiz.answer ? "Exact : " : "Pas tout à fait : "}
                        {m.quiz.explanation}
                      </T>
                    ) : null}
                  </View>
                ) : null}
                {m.cards?.map((c) => (
                  <ActionCardView key={c.id} card={c} onChange={(patch) => patchCard(m.id, c.id, patch)} />
                ))}
                {m.links?.length ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {m.links.map((l) => (
                      <BoostChip key={l.href} label={l.label} icon={ExternalLink} height={36} onPress={() => openWeb(l.href)} />
                    ))}
                  </View>
                ) : null}
                {m.fallback ? (
                  <T v="xs" c="text4">
                    Réponse de secours : Boost n'a pas pu générer de contenu personnalisé.
                  </T>
                ) : null}
              </View>
            );
          }}
          ListFooterComponent={
            <View style={{ gap: 10, marginTop: messages.length ? 4 : 0 }}>
              {busy ? (
                <View style={[styles.bub, styles.ai]}>
                  <T style={[styles.txt, { color: colors.mauve }]}>Boost réfléchit…</T>
                </View>
              ) : null}
              {lastQuiz && lastQuiz.picked != null && !busy ? (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                  <BoostChip label="Question suivante" icon={ListChecks} onPress={() => void ask(lastQuiz.topic ?? "Une autre question de quiz", "quiz")} />
                  <BoostChip label="Expliquer la réponse" onPress={() => void ask(`Explique-moi plus en détail la réponse à la question : ${lastQuiz.quiz?.question}`, "chat")} />
                </View>
              ) : null}
              {messages.length ? (
                <T v="xs" c="text4" center>
                  Boost peut se tromper. Vérifiez les informations importantes.
                </T>
              ) : null}
            </View>
          }
        />
        <View style={[styles.compose, { paddingBottom: Math.max(insets.bottom, 10) + 8 }]}>
          <View style={{ flex: 1 }}>
            <Input value={text} onChangeText={setText} placeholder="Demandez à Boost…" pill height={44} returnKeyType="send" onSubmitEditing={() => void ask(text)} accessibilityLabel="Demander à Boost" maxLength={2000} />
          </View>
          <IconButton icon={ArrowUp} label="Envoyer" tone="mauve" disabled={!text.trim() || busy} onPress={() => void ask(text)} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** Ouvre un écran du back-office web (les liens de Boost sont relatifs). */
function openWeb(href: string) {
  void Linking.openURL(href.startsWith("http") ? href : `${API_URL}${href}`).catch(() => undefined);
}

/** Historique transmis à Boost : la réponse + l'état des cartes d'action. */
function withCards(text: string, cards?: ActionCard[]): string {
  const notes = (cards ?? []).map((c) => {
    const state = c.status === "done" ? `confirmée et exécutée (${c.result?.message ?? "ok"})` : c.status === "cancelled" ? "annulée par l'utilisateur" : "en attente de confirmation";
    return `[Carte « ${c.title} » : ${c.summary} — ${state}]`;
  });
  return [text, ...notes].filter(Boolean).join("\n\n").slice(0, 6000);
}

/**
 * Carte d'action : résumé, « Confirmer », « Modifier » (feuille préremplie) et « Annuler ».
 * L'exécution passe par /boost/action, qui revérifie le rôle, l'espace et les valeurs.
 */
function ActionCardView({ card, onChange }: { card: ActionCard; onChange: (patch: Partial<ActionCard>) => void }) {
  const toast = useToast();
  // Valeur affichée par champ (libellé pour les références) ; la valeur d'origine est renvoyée si elle n'a pas changé.
  const initial = () => Object.fromEntries(card.fields.map((f) => [f.key, f.display ?? card.args[f.key] ?? f.value ?? ""])) as Record<string, string>;
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; fields?: Record<string, string>; conflict?: boolean } | null>(null);
  const done = card.status === "done";
  const cancelled = card.status === "cancelled";

  const args = (): Record<string, string> => {
    const start = initial();
    return Object.fromEntries(
      card.fields.map((f) => {
        const v = (values[f.key] ?? "").trim();
        // Champ inchangé : on renvoie la valeur exacte (identifiant d'une référence, code d'une liste).
        if (v === start[f.key]) return [f.key, card.args[f.key] ?? f.value ?? ""];
        const opt = f.options?.find((o) => o.label === v || o.value === v);
        return [f.key, opt ? opt.value : v];
      }),
    );
  };

  async function confirm(force = false) {
    const a = args();
    const missing = card.fields.filter((f) => f.required && !a[f.key]).map((f) => f.label);
    if (missing.length) {
      setError({ message: `À compléter : ${missing.join(", ")}.` });
      setEditing(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await api<BoostActionResult>("/boost/action", { body: { tool: card.tool, args: { ...a, ...(force ? { forcer: "true" } : {}) } }, timeoutMs: 30_000 });
      if (r.ok) {
        toast({ title: r.message, tone: "emeraude" });
        setEditing(false);
        onChange({ status: "done", result: r, args: a });
      } else {
        setError({ message: r.message, fields: r.fieldErrors, conflict: r.conflict });
        if (r.fieldErrors && Object.keys(r.fieldErrors).length) setEditing(true);
      }
    } catch (e) {
      setError({ message: e instanceof ApiError ? (e.offline ? "Connexion impossible. Réessayez une fois connecté·e." : e.message) : "Erreur inattendue." });
    } finally {
      setBusy(false);
    }
  }

  const feedback = (
    <>
      {error ? (
        <T v="xs" style={{ color: colors.rougeInk }}>
          {error.message}
        </T>
      ) : null}
      {error?.conflict ? <Button label="Planifier malgré le conflit" size="sm" variant="secondary" block loading={busy} onPress={() => void confirm(true)} /> : null}
    </>
  );

  return (
    <Card tone={done ? "emeraude" : "default"} padding={12} gap={10} style={{ opacity: cancelled ? 0.6 : 1, alignSelf: "stretch" }} accessibilityLabel={`Action proposée : ${card.title}`}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
        <View style={[styles.cardIc, { backgroundColor: done ? colors.emeraudeTint : colors.mauveTint }]}>
          {done ? <Check size={16} color={colors.emeraudeInk} /> : <Zap size={16} color={colors.mauve} />}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <T v="small" w="semibold">
            {card.title}
          </T>
          <T v="xs" c="text3">
            {card.summary}
          </T>
        </View>
        <Badge label={done ? "Fait" : cancelled ? "Annulée" : "À confirmer"} tone={done ? "emeraude" : cancelled ? "outline" : "mauve"} />
      </View>
      {card.warning && card.status === "pending" ? (
        <T v="xs" style={{ color: colors.rougeInk }}>
          {card.warning}
        </T>
      ) : null}
      {card.status === "pending" && card.missing.length ? (
        <T v="xs" c="text3">
          À compléter : {card.missing.join(", ")}
        </T>
      ) : null}
      {done ? (
        <View style={{ gap: 8 }}>
          <T v="xs" style={{ color: colors.emeraudeInk }}>
            {card.result?.message}
          </T>
          {card.result?.href ? <Button label="Ouvrir dans trame" size="xs" variant="secondary" icon={ExternalLink} onPress={() => openWeb(card.result!.href!)} /> : null}
        </View>
      ) : card.status === "pending" ? (
        <>
          {!editing ? feedback : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Button label={card.confirmLabel} size="xs" variant="mauve" icon={Check} grow loading={busy && !editing} disabled={busy} onPress={() => void confirm()} />
            <Button label="Modifier" size="xs" variant="secondary" icon={Pencil} disabled={busy} onPress={() => setEditing(true)} />
            <IconButton icon={X} tone="ghost" label="Annuler l'action" disabled={busy} onPress={() => onChange({ status: "cancelled" })} />
          </View>
        </>
      ) : null}

      <Sheet
        visible={editing && card.status === "pending"}
        onClose={() => setEditing(false)}
        title={card.title}
        subtitle="Vérifiez les informations : rien n'est enregistré avant « Confirmer »."
        footer={
          <>
            {feedback}
            <Button label={card.confirmLabel} variant="mauve" icon={Check} block loading={busy} onPress={() => void confirm()} />
          </>
        }
      >
        {card.fields.map((f) => {
          const short = f.type === "select" && !!f.options && f.options.length <= 8;
          return (
            <Field key={f.key} label={f.label} optional={!f.required} hint={f.hint} error={error?.fields?.[f.key]}>
              {short ? (
                <HScroll>
                  {f.options!.map((o) => (
                    <Pill key={o.value} label={o.label} on={values[f.key] === o.label || values[f.key] === o.value} onPress={() => setValues((v) => ({ ...v, [f.key]: o.label }))} />
                  ))}
                </HScroll>
              ) : (
                <Input
                  value={values[f.key] ?? ""}
                  onChangeText={(t) => setValues((v) => ({ ...v, [f.key]: t }))}
                  editable={!f.readOnly && !busy}
                  multiline={f.type === "textarea"}
                  height={f.type === "textarea" ? 110 : undefined}
                  keyboardType={f.type === "email" ? "email-address" : f.type === "tel" ? "phone-pad" : f.type === "number" ? "numeric" : "default"}
                  autoCapitalize={f.type === "email" ? "none" : "sentences"}
                  placeholder={f.type === "date" ? "AAAA-MM-JJ" : f.type === "time" ? "HH:MM" : f.type === "select" ? "Nom exact" : undefined}
                  accessibilityLabel={f.label}
                  invalid={!!error?.fields?.[f.key]}
                />
              )}
            </Field>
          );
        })}
      </Sheet>
    </Card>
  );
}

const styles = StyleSheet.create({
  cardIc: { width: 30, height: 30, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  head: { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 12, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  bub: { maxWidth: "82%", paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18, gap: 6 },
  me: { backgroundColor: colors.ink, borderBottomRightRadius: 6, alignSelf: "flex-end" },
  ai: { backgroundColor: colors.mauveTint, borderWidth: 1, borderColor: colors.mauveLine, borderBottomLeftRadius: 6, alignSelf: "flex-start" },
  err: { backgroundColor: colors.rougeTint, borderWidth: 1, borderColor: colors.rougeLine, borderBottomLeftRadius: 6, alignSelf: "flex-start" },
  txt: { fontSize: 14, lineHeight: 20, color: colors.text },
  quiz: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.mauveLine, borderRadius: 14, padding: 12, gap: 8 },
  opt: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, paddingVertical: 8, paddingHorizontal: 12, justifyContent: "center" },
  optGood: { borderColor: colors.emeraude, backgroundColor: colors.emeraudeTint },
  optBad: { borderColor: colors.rougeLine, backgroundColor: colors.rougeTint },
  compose: { flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg },
});
