import { usePathname, useRouter, type Href } from "expo-router";
import { Award, BookOpen, CalendarDays, ClipboardCheck, House, LayoutGrid, MessageCircle, PenLine, QrCode, User, Zap } from "lucide-react-native";
import { useCallback, useEffect, useId, useRef } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { MobileArea } from "@api/types";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { useMe } from "@/lib/session";
import { colors, fonts, motion } from "@/theme";
import { Icon, type LucideIcon } from "./Icon";
import { Material } from "./Material";
import { PressableScale } from "./Pressable";
import { useScreen } from "./Screen";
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

/** Icône d'onglet : petit rebond à ressort quand l'onglet devient actif. */
function TabIcon({ tab, on, count }: { tab: Tab; on: boolean; count: number }) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (on && !reduce) scale.value = withSequence(withSpring(1.14, motion.snappy), withSpring(1, motion.spring));
  }, [on, reduce, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={style}>
      <Icon as={tab.icon} size={23} color={on ? colors.text : colors.text4} strokeWidth={on ? 2.2 : 1.75} />
      {count ? <View style={styles.pip} /> : null}
    </Animated.View>
  );
}

/**
 * Barre d'onglets (m-tabbar) en bas des écrans principaux : translucide floutée
 * sur iOS (le contenu glisse dessous), fond opaque sur Android ; retour haptique
 * de sélection au changement d'onglet, appui à ressort sur le bouton central.
 */
export function TabBar({ badges }: { badges?: Partial<Record<string, number>> }) {
  const { me } = useMe();
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const screen = useScreen();
  const id = useId();
  const setBar = screen?.setBar;
  useEffect(() => () => setBar?.(id, null), [id, setBar]);
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { y, height } = e.nativeEvent.layout;
      setBar?.(id, { kind: "bottom", top: y, bottom: y + height });
    },
    [id, setBar],
  );
  const tabs = tabsFor(me?.area);
  const unread = { msg: me?.unreadMessages ?? 0, ...badges };

  return (
    <View onLayout={onLayout} style={[styles.bar, { paddingBottom: Math.max(insets.bottom, 10) + 2 }]} accessibilityRole="tablist">
      <Material soft={screen?.soft} edge="top" />
      {tabs.map((t) => {
        const on = t.match ? t.match.test(path) : path === t.href;
        const count = unread[t.key as keyof typeof unread] ?? 0;
        return (
          <PressableScale
            key={t.key}
            accessibilityRole="tab"
            accessibilityLabel={count ? `${t.label}, ${count} non lu${count > 1 ? "s" : ""}` : t.label}
            accessibilityState={{ selected: on }}
            scaleTo={t.fab ? 0.92 : 0.94}
            onPress={() => {
              if (t.fab) haptic.medium();
              else if (!on) haptic.selection();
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
                <TabIcon tab={t} on={on} count={count} />
                <T style={{ fontFamily: on ? fonts.semibold : fonts.medium, fontSize: 10.5, lineHeight: 13, color: on ? colors.text : colors.text4 }} maxFontSizeMultiplier={1.2}>
                  {t.label}
                </T>
              </>
            )}
          </PressableScale>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { zIndex: 10, flexDirection: "row", paddingTop: 6, paddingHorizontal: 6 },
  tab: { flex: 1, minHeight: 50, alignItems: "center", justifyContent: "center", gap: 3, borderRadius: 12 },
  fab: { width: 50, height: 50, borderRadius: 17, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center", marginTop: -4 },
  pip: { position: "absolute", top: -2, right: -4, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.rouge, borderWidth: 2, borderColor: colors.bg },
});
