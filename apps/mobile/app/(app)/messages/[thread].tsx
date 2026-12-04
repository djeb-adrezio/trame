import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowUp, ChevronLeft, Zap } from "lucide-react-native";
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { FlatList, KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { BoostResponse, ChatMessage, ThreadResponse } from "@api/types";
import { Avatar } from "@/components/Avatar";
import { BoostChip } from "@/components/Brand";
import { ErrorState, OfflineBanner, Skeleton } from "@/components/Feedback";
import { Input } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Material } from "@/components/Material";
import { T } from "@/components/Text";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { heure, jourLong, ymd } from "@/lib/format";
import { useReducedMotion } from "@/lib/motion";
import { useToast } from "@/lib/toast";
import { colors, fonts, motion } from "@/theme";

type Item = { type: "day"; key: string; label: string } | { type: "msg"; key: string; m: ChatMessage; pending?: boolean };

/** Conversation (maquette Messages, vue fil) : bulles, réponses suggérées par Boost. */
export default function Thread() {
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ thread: string; title?: string; subtitle?: string; initials?: string }>();
  const key = String(params.thread ?? "");
  const path = `/messages?thread=${encodeURIComponent(key)}`;
  const state = useApi<ThreadResponse>(key ? path : null);
  const [text, setText] = useState("");
  const [sending, setSending] = useState<ChatMessage[]>([]);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const list = useRef<FlatList<Item>>(null);
  /** Après le premier affichage du fil, les nouvelles bulles apparaissent à ressort. */
  const settled = useRef(false);
  const loaded = state.data !== undefined;
  useEffect(() => {
    if (!loaded || settled.current) return;
    const t = setTimeout(() => {
      settled.current = true;
    }, 400);
    return () => clearTimeout(t);
  }, [loaded]);

  const title = state.data?.thread.title ?? params.title ?? "Conversation";
  const subtitle = state.data?.thread.subtitle ?? params.subtitle ?? "";
  const initials = state.data?.thread.initials ?? params.initials ?? "··";
  const messages = [...(state.data?.messages ?? []), ...sending];

  // Nouveaux messages : on recharge le fil toutes les 15 secondes.
  useEffect(() => {
    const t = setInterval(() => void state.reload(), 15_000);
    return () => clearInterval(t);
  }, [state.reload]); // eslint-disable-line react-hooks/exhaustive-deps

  // Réponses suggérées (Boost) quand le dernier message vient de l'interlocuteur.
  const last = state.data?.messages[state.data.messages.length - 1];
  useEffect(() => {
    if (!last || last.fromMe) {
      setSuggestions([]);
      return;
    }
    const context = (state.data?.messages ?? [])
      .slice(-6)
      .map((m) => `${m.fromMe ? "Moi" : m.fromName} : ${m.body}`)
      .join("\n");
    let alive = true;
    api<BoostResponse>("/boost", { body: { mode: "suggestions", context } })
      .then((r) => alive && setSuggestions((r.suggestions ?? []).slice(0, 3)))
      .catch(() => alive && setSuggestions([]));
    return () => {
      alive = false;
    };
  }, [last?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(body: string) {
    const value = body.trim();
    if (!value) return;
    const temp: ChatMessage = { id: `tmp-${Date.now()}`, body: value, fromName: "Moi", fromMe: true, createdAt: new Date().toISOString(), readAt: null };
    setSending((s) => [...s, temp]);
    setText("");
    setSuggestions([]);
    try {
      const res = await api<{ message: ChatMessage }>("/messages", { body: { threadKey: key, body: value } });
      state.mutate((prev) => (prev ? { ...prev, messages: [...prev.messages, res.message] } : prev));
      invalidate("/messages");
    } catch (e) {
      setText(value);
      toast({ title: "Message non envoyé", text: e instanceof ApiError ? e.message : undefined, tone: "rouge", action: { label: "Réessayer", onPress: () => void send(value) } });
    } finally {
      setSending((s) => s.filter((m) => m.id !== temp.id));
    }
  }

  const items: Item[] = [];
  let day = "";
  for (const m of messages) {
    const d = ymd(m.createdAt);
    if (d !== day) {
      day = d;
      items.push({ type: "day", key: `d-${d}`, label: d === ymd() ? "Aujourd'hui" : jourLong(d) });
    }
    items.push({ type: "msg", key: m.id, m, pending: m.id.startsWith("tmp-") });
  }

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ paddingTop: insets.top, flex: 1 }}>
        <View style={styles.head}>
          <Material edge="bottom" style={{ top: -insets.top }} />
          <IconButton icon={ChevronLeft} iconSize={24} tone="ghost" label="Retour aux conversations" onPress={() => (router.canGoBack() ? router.back() : router.replace("/messages"))} />
          <Avatar initials={initials} size={40} ink={state.data?.thread.group} />
          <View style={{ flex: 1 }}>
            <T v="navTitle" numberOfLines={1} accessibilityRole="header">
              {title}
            </T>
            {subtitle ? (
              <T v="xs" c="text4" numberOfLines={1}>
                {subtitle}
              </T>
            ) : null}
          </View>
        </View>
        <View style={{ paddingHorizontal: 20 }}>
          <OfflineBanner />
        </View>
        {state.data === undefined ? (
          <View style={{ padding: 20 }}>{state.error ? <ErrorState error={state.error} onRetry={() => void state.reload()} /> : <Skeleton rows={3} card={false} />}</View>
        ) : (
          <FlatList
            ref={list}
            data={items}
            keyExtractor={(i) => i.key}
            contentContainerStyle={{ padding: 20, paddingTop: 14, gap: 10, flexGrow: 1, justifyContent: "flex-end" }}
            keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
            keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => list.current?.scrollToEnd({ animated: settled.current })}
            renderItem={({ item }) =>
              item.type === "day" ? (
                <T v="xs" c="text4" center>
                  {item.label}
                </T>
              ) : (
                <Bubble
                  animate={settled.current}
                  style={[styles.bub, item.m.fromMe ? styles.me : styles.them, item.pending && { opacity: 0.6 }]}
                  label={`${item.m.fromMe ? "Vous" : item.m.fromName}, ${heure(item.m.createdAt)} : ${item.m.body}`}
                >
                  {!item.m.fromMe && state.data?.thread.group ? (
                    <T v="xs" style={{ fontFamily: fonts.semibold, color: colors.text3 }}>
                      {item.m.fromName}
                    </T>
                  ) : null}
                  <T style={{ fontSize: 14, lineHeight: 20, color: item.m.fromMe ? colors.onInk : colors.text }}>{item.m.body}</T>
                  <T style={{ fontSize: 10.5, color: item.m.fromMe ? colors.inkMuted : colors.text4, alignSelf: "flex-end" }}>{item.pending ? "Envoi…" : heure(item.m.createdAt)}</T>
                </Bubble>
              )
            }
            ListFooterComponent={
              suggestions.length ? (
                <View style={{ gap: 6, marginTop: 6 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Icon as={Zap} size={13} c="mauve" />
                    <T v="xs" style={{ color: colors.mauve, fontFamily: fonts.semibold }}>
                      Réponses suggérées
                    </T>
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {suggestions.map((s) => (
                      <BoostChip key={s} label={s} height={36} onPress={() => void send(s)} />
                    ))}
                  </View>
                </View>
              ) : undefined
            }
          />
        )}
        <View style={[styles.compose, { paddingBottom: Math.max(insets.bottom, 10) + 8 }]}>
          <Material edge="top" />
          <View style={{ flex: 1 }}>
            <Input value={text} onChangeText={setText} placeholder="Écrire un message…" pill height={44} multiline={false} returnKeyType="send" onSubmitEditing={() => void send(text)} accessibilityLabel="Votre message" maxLength={4000} />
          </View>
          <IconButton icon={ArrowUp} label="Envoyer" tone="ink" haptic="light" onPress={() => void send(text)} disabled={!text.trim()} />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

/** Bulle de message : les nouvelles bulles (envoyées ou reçues) montent à ressort. */
function Bubble({ animate, style, label, children }: { animate: boolean; style: ComponentProps<typeof View>["style"]; label: string; children: ReactNode }) {
  const reduce = useReducedMotion();
  const [entering] = useState(() =>
    animate && !reduce
      ? FadeInDown.springify()
          .damping(motion.spring.damping)
          .stiffness(motion.spring.stiffness)
          .withInitialValues({ opacity: 0, transform: [{ translateY: 12 }] })
          .reduceMotion(ReduceMotion.System)
      : undefined,
  );
  return (
    <Animated.View entering={entering} style={style} accessible accessibilityLabel={label}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  head: { zIndex: 10, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 8, paddingTop: 2, paddingBottom: 8 },
  bub: { maxWidth: "78%", paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18, borderCurve: "continuous", gap: 2 },
  them: { backgroundColor: colors.bg3, borderBottomLeftRadius: 6, alignSelf: "flex-start" },
  me: { backgroundColor: colors.ink, borderBottomRightRadius: 6, alignSelf: "flex-end" },
  compose: { zIndex: 10, flexDirection: "row", alignItems: "center", gap: 8, paddingTop: 10, paddingHorizontal: 12 },
});
