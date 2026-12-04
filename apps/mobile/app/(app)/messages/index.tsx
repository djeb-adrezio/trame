import { useRouter } from "expo-router";
import { MessageCircle, SquarePen } from "lucide-react-native";
import { useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { ContactsResponse, MessagesResponse } from "@api/types";
import { Avatar } from "@/components/Avatar";
import { Alert, Empty, Loader, OfflineBanner, Skeleton } from "@/components/Feedback";
import { Field, Input } from "@/components/Field";
import { IconButton } from "@/components/IconButton";
import { List, Row } from "@/components/List";
import { PressableScale } from "@/components/Pressable";
import { Body, Header, Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { TabBar } from "@/components/TabBar";
import { T } from "@/components/Text";
import { Button } from "@/components/Button";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { quand } from "@/lib/format";
import { useEntering, useLayoutTransition } from "@/lib/motion";
import { colors } from "@/theme";

/** Conversations (maquette Messages, vue liste). */
export default function Messages() {
  const router = useRouter();
  const state = useApi<MessagesResponse>("/messages");
  const [compose, setCompose] = useState(false);

  return (
    <Screen>
      <Header title="Messages" right={<IconButton icon={SquarePen} label="Nouveau message" haptic="light" onPress={() => setCompose(true)} />} />
      <Body flush gap={0} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
        <View style={{ paddingHorizontal: 20 }}>
          <OfflineBanner />
        </View>
        <View style={{ paddingHorizontal: state.data ? 0 : 20 }}>
          <Loader state={state} rows={5}>
            {(data) =>
              data.threads.length ? (
                <View>
                  {data.threads.map((t) => (
                    <ThreadRow
                      key={t.key}
                      accessibilityLabel={`${t.title}${t.unread ? `, ${t.unread} non lu${t.unread > 1 ? "s" : ""}` : ""}. ${t.lastBody}`}
                      onPress={() => router.push({ pathname: "/messages/[thread]", params: { thread: t.key, title: t.title, subtitle: t.subtitle ?? "", initials: t.initials } })}
                    >
                      <Avatar initials={t.initials} size={44} ink={t.group} />
                      <View style={{ flex: 1, gap: 1 }}>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                          <T v="rowTitle" numberOfLines={1} style={{ flex: 1 }}>
                            {t.title}
                          </T>
                          <T v="xs" c="text4">
                            {quand(t.lastAt)}
                          </T>
                        </View>
                        <T v="rowSub" numberOfLines={1} style={t.unread ? { color: colors.text } : undefined}>
                          {t.lastFromMe ? "Vous : " : ""}
                          {t.lastBody}
                        </T>
                      </View>
                      {t.unread ? <View style={styles.dot} /> : null}
                    </ThreadRow>
                  ))}
                </View>
              ) : (
                <View style={{ paddingHorizontal: 20 }}>
                  <Empty icon={MessageCircle} title="Aucune conversation" text="Écrivez à votre formateur, votre tuteur ou l'équipe du centre." action={<Button label="Nouveau message" size="sm" onPress={() => setCompose(true)} />} />
                </View>
              )
            }
          </Loader>
        </View>
      </Body>
      <TabBar />
      {compose ? <Compose onClose={() => setCompose(false)} /> : null}
    </Screen>
  );
}

/** Ligne de conversation : surbrillance à l'appui, apparition en cascade, séparateur décalé (iOS). */
function ThreadRow({ children, onPress, accessibilityLabel }: { children: ReactNode; onPress: () => void; accessibilityLabel: string }) {
  const entering = useEntering();
  const layout = useLayoutTransition();
  return (
    <PressableScale
      entering={entering}
      layout={layout}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      scaleTo={false}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.highlight }]}
    >
      {children}
      <View style={styles.sep} />
    </PressableScale>
  );
}

function Compose({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const contacts = useApi<ContactsResponse>("/messages?contacts=1");
  const [to, setTo] = useState<{ userId: string; name: string; initials: string; roleLabel: string } | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    if (!to || !body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ threadKey: string }>("/messages", { body: { toUserId: to.userId, body: body.trim() } });
      invalidate("/messages");
      onClose();
      router.push({ pathname: "/messages/[thread]", params: { thread: res.threadKey, title: to.name, subtitle: to.roleLabel, initials: to.initials } });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Envoi impossible.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      visible
      onClose={onClose}
      title="Nouveau message"
      subtitle={to ? `À ${to.name}` : "Choisissez un destinataire"}
      footer={to ? <Button label="Envoyer" variant="primary" loading={busy} disabled={!body.trim()} onPress={() => void send()} haptic /> : undefined}
    >
      {to ? (
        <>
          <Field label="Message">
            <Input value={body} onChangeText={setBody} multiline autoFocus maxLength={4000} placeholder="Écrire un message…" />
          </Field>
          <Button label="Changer de destinataire" variant="ghost" size="sm" onPress={() => setTo(null)} />
        </>
      ) : contacts.data ? (
        contacts.data.contacts.length ? (
          <List>
            {contacts.data.contacts.map((c) => (
              <Row key={c.userId} title={c.name} subtitle={c.roleLabel} left={<Avatar initials={c.initials} size={36} />} onPress={() => setTo(c)} />
            ))}
          </List>
        ) : (
          <Empty icon={MessageCircle} title="Aucun destinataire" text="Personne n'est encore disponible pour échanger dans cet espace." />
        )
      ) : contacts.error ? (
        <Alert tone="rouge">{contacts.error.message}</Alert>
      ) : (
        <Skeleton rows={3} card={false} />
      )}
      {error ? <Alert tone="rouge">{error}</Alert> : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, paddingVertical: 12, paddingHorizontal: 20 },
  sep: { position: "absolute", left: 76, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.mauve },
});
