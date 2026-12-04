import { useRouter } from "expo-router";
import { ArrowUp, ChevronLeft, ListChecks, RotateCcw } from "lucide-react-native";
import { useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BoostQuiz, BoostResponse } from "@api/types";
import { BoostChip, BoostMark } from "@/components/Brand";
import { OfflineBanner } from "@/components/Feedback";
import { Input } from "@/components/Field";
import { IconButton } from "@/components/IconButton";
import { T } from "@/components/Text";
import { api, ApiError } from "@/lib/api";
import { useMe } from "@/lib/session";
import { colors, fonts } from "@/theme";

type Msg =
  | { id: string; role: "user"; text: string }
  | { id: string; role: "assistant"; text: string; fallback?: boolean; quiz?: BoostQuiz; topic?: string; picked?: number | null }
  | { id: string; role: "error"; text: string; retry: () => void };

const STARTERS: Record<string, string[]> = {
  apprenant: ["Prépare-moi un quiz sur mon prochain cours", "Explique-moi comment justifier une absence", "Aide-moi à organiser mes révisions"],
  candidat: ["Comment se passe l'entretien d'admission ?", "Comment trouver une entreprise d'accueil ?", "Quelles aides pour financer ma formation ?"],
  formateur: ["Propose une activité de 15 minutes pour démarrer la séance", "Rédige une appréciation encourageante", "Prépare un quiz de révision"],
  tuteur: ["Comment évaluer les compétences de mon apprenti ?", "Que faire si mon apprenti est souvent absent ?", "Rédige un commentaire pour le livret"],
  direction: ["Quels points vérifier avant un audit Qualiopi ?", "Rédige un message pour prévenir d'une alerte cyclonique", "Comment réduire les abandons en formation ?"],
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
      .map((m) => ({ role: m.role, content: m.role === "assistant" && m.quiz ? `${m.text} ${m.quiz.question}` : m.text }));

  async function ask(question: string, mode: "chat" | "quiz" = /quiz/i.test(question) ? "quiz" : "chat") {
    const q = question.trim();
    if (!q || busy) return;
    setText("");
    setBusy(true);
    setMessages((m) => [...m.filter((x) => x.role !== "error"), { id: uid(), role: "user", text: q }]);
    try {
      const res = await api<BoostResponse>("/boost", { body: { mode, question: q, history: mode === "chat" ? history() : [] }, timeoutMs: 45_000 });
      setMessages((m) => [...m, { id: uid(), role: "assistant", text: res.answer, fallback: res.fallback, quiz: res.quiz, topic: mode === "quiz" ? q : undefined, picked: null }]);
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
              Assistant IA · connaît votre parcours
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
                  Bonjour {(me?.user.name ?? "").split(" ")[0]}, je suis Boost. Posez-moi une question sur votre formation, ou demandez un quiz pour réviser.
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

const styles = StyleSheet.create({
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
