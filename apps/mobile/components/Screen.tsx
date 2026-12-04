import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/theme";
import { IconButton } from "./IconButton";
import { T } from "./Text";

/** Écran (m-screen) : fond blanc ou « soft » (#FAFAFA), marge haute de la zone sûre. */
export function Screen({ children, soft, keyboard }: { children: ReactNode; soft?: boolean; keyboard?: boolean }) {
  const insets = useSafeAreaInsets();
  const content = <View style={[styles.screen, { paddingTop: insets.top + 6, backgroundColor: soft ? colors.bg2 : colors.bg }]}>{children}</View>;
  if (!keyboard) return content;
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: soft ? colors.bg2 : colors.bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {content}
    </KeyboardAvoidingView>
  );
}

/** En-tête aligné à gauche (m-head) : surtitre, grand titre, actions à droite. */
export function Header({ title, overline, right, children }: { title?: string; overline?: ReactNode; right?: ReactNode; children?: ReactNode }) {
  return (
    <View style={styles.head}>
      <View style={{ flex: 1, gap: 2 }}>
        {typeof overline === "string" ? <T v="sub" numberOfLines={1}>{overline}</T> : overline}
        {title ? (
          <T v="mTitle" accessibilityRole="header">
            {title}
          </T>
        ) : null}
        {children}
      </View>
      {right ? <View style={styles.headRight}>{right}</View> : null}
    </View>
  );
}

/** En-tête centré (m-head-c) : retour, titre, action. */
export function HeaderBar({ title, subtle, onBack, right, backLabel = "Retour", hideBack }: { title?: string; subtle?: boolean; onBack?: () => void; right?: ReactNode; backLabel?: string; hideBack?: boolean }) {
  const router = useRouter();
  return (
    <View style={styles.headC}>
      <View style={styles.headSide}>
        {hideBack ? null : (
          <IconButton
            icon={ChevronLeft}
            iconSize={22}
            tone="ghost"
            label={backLabel}
            onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))}
          />
        )}
      </View>
      <T v={subtle ? "sub" : "h3"} center numberOfLines={1} style={[{ flex: 1 }, !subtle && { fontSize: 16 }]} accessibilityRole="header">
        {title}
      </T>
      <View style={[styles.headSide, { alignItems: "flex-end" }]}>{right}</View>
    </View>
  );
}

/** Corps défilant (m-body) : marges 20 px, espacement 16 px, tirer pour actualiser. */
export function Body({
  children,
  gap = 16,
  flush,
  onRefresh,
  refreshing = false,
  style,
  contentStyle,
  scroll = true,
  bottomInset,
}: {
  children: ReactNode;
  gap?: number;
  flush?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  scroll?: boolean;
  bottomInset?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const pad: ViewStyle = { paddingHorizontal: flush ? 0 : 20, paddingBottom: (bottomInset ? insets.bottom : 0) + 16, gap };
  if (!scroll) return <View style={[{ flex: 1 }, pad, style]}>{children}</View>;
  return (
    <ScrollView
      style={[{ flex: 1 }, style]}
      contentContainerStyle={[pad, contentStyle]}
      keyboardShouldPersistTaps="handled"
      refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.text4} colors={[colors.mauve]} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

/** Pied fixe (m-foot) : actions principales au-dessus de la zone sûre basse. */
export function Foot({ children, inset = true }: { children: ReactNode; inset?: boolean }) {
  const insets = useSafeAreaInsets();
  return <View style={[styles.foot, { paddingBottom: inset ? Math.max(insets.bottom, 12) + 10 : 12 }]}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, paddingTop: 4, paddingHorizontal: 20, paddingBottom: 12 },
  headRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  headC: { flexDirection: "row", alignItems: "center", paddingTop: 4, paddingHorizontal: 12, paddingBottom: 10 },
  headSide: { width: 44 },
  foot: { paddingTop: 12, paddingHorizontal: 20, borderTopWidth: 1, borderTopColor: colors.line, backgroundColor: colors.bg, gap: 10 },
});
