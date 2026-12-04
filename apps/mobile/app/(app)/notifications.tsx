import { useRouter, type Href } from "expo-router";
import { AlertTriangle, Award, Bell, CalendarDays, CheckCheck, CheckCircle2, FileText, Info, MessageCircle, Tornado, Zap } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import type { NotificationItem, NotificationsResponse } from "@api/types";
import { Seg } from "@/components/Controls";
import { Empty, Loader, OfflineBanner } from "@/components/Feedback";
import { IconButton } from "@/components/IconButton";
import { IconBox } from "@/components/List";
import { PressableScale } from "@/components/Pressable";
import { Body, HeaderBar, Screen } from "@/components/Screen";
import { T } from "@/components/Text";
import { api, invalidate, useApi } from "@/lib/api";
import { quand, ymd } from "@/lib/format";
import { useEntering, useLayoutTransition } from "@/lib/motion";
import { useMe } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { mobileHref } from "@/lib/links";
import { colors } from "@/theme";

function look(n: NotificationItem) {
  if (/cyclon/i.test(n.title)) return { icon: Tornado, tone: "rouge" as const };
  if (n.kind === "alerte") return { icon: AlertTriangle, tone: "rouge" as const };
  if (n.kind === "succes") return { icon: CheckCircle2, tone: "emeraude" as const };
  if (n.kind === "boost" || /boost/i.test(n.title)) return { icon: Zap, tone: "mauve" as const };
  if (/note/i.test(n.title)) return { icon: Award, tone: "ink" as const };
  if (/message/i.test(n.title)) return { icon: MessageCircle, tone: "neutral" as const };
  if (/document|relev|attestation/i.test(n.title)) return { icon: FileText, tone: "neutral" as const };
  if (/salle|planning|visite|cours/i.test(n.title)) return { icon: CalendarDays, tone: "roi" as const };
  return { icon: Info, tone: "roi" as const };
}

function groupOf(iso: string) {
  const d = ymd(iso);
  const today = ymd();
  const diff = (new Date(`${today}T12:00:00+04:00`).getTime() - new Date(`${d}T12:00:00+04:00`).getTime()) / 86_400_000;
  if (diff < 0.5) return "Aujourd'hui";
  if (diff < 1.5) return "Hier";
  if (diff < 7) return "Cette semaine";
  return "Plus ancien";
}

/** Notifications (maquette Notifications) : toutes / non lues, tout marquer comme lu. */
export default function Notifications() {
  const router = useRouter();
  const toast = useToast();
  const { refreshMe } = useMe();
  const state = useApi<NotificationsResponse>("/notifications");
  const [tab, setTab] = useState<"all" | "unread">("all");

  async function markRead(body: { ids: string[] } | { all: true }) {
    state.mutate((prev) => (prev ? { unread: "all" in body ? 0 : Math.max(0, prev.unread - body.ids.length), items: prev.items.map((n) => ("all" in body || body.ids.includes(n.id) ? { ...n, read: true } : n)) } : prev));
    try {
      await api("/notifications", { body });
      void refreshMe();
    } catch {
      invalidate("/notifications");
    }
  }

  function open(n: NotificationItem) {
    if (!n.read) void markRead({ ids: [n.id] });
    const href = mobileHref(n);
    if (href) router.push(href as Href);
  }

  return (
    <Screen>
      <HeaderBar
        title="Notifications"
        right={
          <IconButton
            icon={CheckCheck}
            tone="ghost"
            label="Tout marquer comme lu"
            disabled={!state.data?.unread}
            onPress={() => {
              void markRead({ all: true });
              toast({ title: "Tout est lu" });
            }}
          />
        }
        accessory={
          <Seg
            options={[
              { key: "all", label: "Toutes" },
              { key: "unread", label: "Non lues", count: state.data?.unread || undefined },
            ]}
            value={tab}
            onChange={setTab}
          />
        }
      />
      <Body flush gap={0} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
        <View style={{ paddingHorizontal: 20 }}>
          <OfflineBanner />
        </View>
        <View style={{ paddingHorizontal: state.data ? 0 : 20 }}>
          <Loader state={state} rows={5}>
            {(data) => {
              const items = data.items.filter((n) => tab === "all" || !n.read);
              if (!items.length)
                return (
                  <View style={{ paddingHorizontal: 20, paddingTop: 10 }}>
                    <Empty icon={Bell} title={tab === "unread" ? "Vous êtes à jour" : "Aucune notification"} text={tab === "unread" ? "Toutes vos notifications sont lues." : "Les nouvelles importantes apparaîtront ici."} />
                  </View>
                );
              const groups: { title: string; items: NotificationItem[] }[] = [];
              for (const n of items) {
                const g = groupOf(n.createdAt);
                const last = groups[groups.length - 1];
                if (last?.title === g) last.items.push(n);
                else groups.push({ title: g, items: [n] });
              }
              return (
                <>
                  {groups.map((g) => (
                    <View key={g.title}>
                      <T v="secTitle" style={{ paddingTop: 14, paddingHorizontal: 20, paddingBottom: 6 }} accessibilityRole="header">
                        {g.title}
                      </T>
                      {g.items.map((n) => {
                        const l = look(n);
                        return (
                          <NotifRow key={n.id} onPress={() => open(n)} accessibilityLabel={`${n.read ? "" : "Non lue. "}${n.title}. ${n.body ?? ""}`}>
                            <IconBox icon={l.icon} tone={l.tone} size={34} />
                            <View style={{ flex: 1, gap: 1 }}>
                              <T v="rowTitle" style={{ fontSize: 14 }}>
                                {n.title}
                              </T>
                              {n.body ? <T v="rowSub">{n.body}</T> : null}
                            </View>
                            <View style={{ alignItems: "flex-end", gap: 6 }}>
                              <T v="xs" c="text4">
                                {quand(n.createdAt)}
                              </T>
                              {!n.read ? <View style={styles.dot} /> : null}
                            </View>
                          </NotifRow>
                        );
                      })}
                    </View>
                  ))}
                </>
              );
            }}
          </Loader>
        </View>
      </Body>
    </Screen>
  );
}

/** Ligne de notification : surbrillance à l'appui, apparition en cascade, séparateur décalé (iOS). */
function NotifRow({ children, onPress, accessibilityLabel }: { children: ReactNode; onPress: () => void; accessibilityLabel: string }) {
  const entering = useEntering();
  const layout = useLayoutTransition();
  return (
    <PressableScale
      entering={entering}
      layout={layout}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      scaleTo={false}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.highlight }]}
    >
      {children}
      <View style={styles.sep} />
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "flex-start", gap: 12, minHeight: 72, paddingVertical: 12, paddingHorizontal: 20 },
  sep: { position: "absolute", left: 66, right: 0, bottom: 0, height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.mauve },
});
