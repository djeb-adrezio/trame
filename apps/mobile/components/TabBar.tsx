import * as Haptics from "expo-haptics";
import { usePathname, useRouter, type Href } from "expo-router";
import { Award, BookOpen, CalendarDays, ClipboardCheck, House, LayoutGrid, MessageCircle, PenLine, QrCode, User, Zap } from "lucide-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MobileArea } from "@api/types";
import { useMe } from "@/lib/session";
import { colors, fonts } from "@/theme";
import { Icon, type LucideIcon } from "./Icon";
import { T } from "./Text";

type Tab = { key: string; label: string; icon: LucideIcon; href: string; fab?: boolean; match?: RegExp };

/** Onglets par rôle (maquette TabBar) : le bouton central noir ouvre l'action principale. */
const SETS: Record<"apprenant" | "formateur" | "tuteur" | "direction", Tab[]> = {
  apprenant: [
    { key: "home", label: "Accueil", icon: House, href: "/accueil" },
    { key: "cal", label: "Planning", icon: CalendarDays, href: "/planning" },
    { key: "sign", label: "Émarger", icon: QrCode, href: "/emargement", fab: true },
    { key: "notes", label: "Notes", icon: Award, href: "/notes" },
    { key: "msg", label: "Messages", icon: MessageCircle, href: "/messages", match: /^\/messages/ },
  ],
  formateur: [
    { key: "home", label: "Séance", icon: House, href: "/formateur", match: /^\/formateur$/ },
    { key: "cal", label: "Planning", icon: CalendarDays, href: "/planning" },
    { key: "call", label: "Appel", icon: QrCode, href: "/formateur/appel", fab: true },
    { key: "notes", label: "Notes", icon: PenLine, href: "/formateur/notes" },
    { key: "msg", label: "Messages", icon: MessageCircle, href: "/messages", match: /^\/messages/ },
  ],
  tuteur: [
    { key: "home", label: "Apprenti", icon: User, href: "/tuteur", match: /^\/tuteur$/ },
    { key: "livret", label: "Livret", icon: BookOpen, href: "/tuteur/livret" },
    { key: "boost", label: "Boost", icon: Zap, href: "/boost", fab: true },
    { key: "msg", label: "Messages", icon: MessageCircle, href: "/messages", match: /^\/messages/ },
    { key: "profil", label: "Profil", icon: User, href: "/profil" },
  ],
  direction: [
    { key: "home", label: "Pilotage", icon: LayoutGrid, href: "/direction", match: /^\/direction$/ },
    { key: "valid", label: "Valider", icon: ClipboardCheck, href: "/direction/validations" },
    { key: "boost", label: "Boost", icon: Zap, href: "/boost", fab: true },
    { key: "msg", label: "Messages", icon: MessageCircle, href: "/messages", match: /^\/messages/ },
    { key: "profil", label: "Profil", icon: User, href: "/profil" },
  ],
};

export function tabsFor(area: MobileArea | undefined) {
  if (area === "formateur" || area === "tuteur" || area === "direction") return SETS[area];
  return SETS.apprenant;
}

/** Barre d'onglets (m-tabbar) affichée en bas des écrans principaux. */
export function TabBar({ badges }: { badges?: Partial<Record<string, number>> }) {
  const { me } = useMe();
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const tabs = tabsFor(me?.area);
  const unread = { msg: me?.unreadMessages ?? 0, ...badges };

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) + 4 }]} accessibilityRole="tablist">
      {tabs.map((t) => {
        const on = t.match ? t.match.test(path) : path === t.href;
        const count = unread[t.key as keyof typeof unread] ?? 0;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityLabel={count ? `${t.label}, ${count} non lu${count > 1 ? "s" : ""}` : t.label}
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (t.fab) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => undefined);
              if (on) return;
              if (t.fab) router.push(t.href as Href);
              else router.replace(t.href as Href);
            }}
            style={styles.tab}
          >
            {t.fab ? (
              <View style={styles.fab}>
                <Icon as={t.icon} size={22} color={colors.onInk} />
              </View>
            ) : (
              <>
                <View>
                  <Icon as={t.icon} size={22} color={on ? colors.text : colors.text4} strokeWidth={on ? 2.2 : 1.75} />
                  {count ? <View style={styles.pip} /> : null}
                </View>
                <T style={{ fontFamily: fonts.medium, fontSize: 10.5, lineHeight: 13, color: on ? colors.text : colors.text4 }} maxFontSizeMultiplier={1.2}>
                  {t.label}
                </T>
              </>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg, paddingTop: 6, paddingHorizontal: 6 },
  tab: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 12 },
  fab: { width: 48, height: 48, borderRadius: 16, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", marginTop: -2 },
  pip: { position: "absolute", top: -2, right: -4, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.rouge, borderWidth: 2, borderColor: colors.bg },
});
