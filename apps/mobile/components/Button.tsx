import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, fonts } from "@/theme";
import { Icon, type LucideIcon } from "./Icon";
import { T } from "./Text";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "ghost"
  | "mauve"
  | "softMauve"
  | "roi"
  | "danger"
  | "dangerGhost"
  | "emeraude"
  | "light"
  | "inkOutline";

const V: Record<ButtonVariant, { bg: string; border: string; fg: string; pressed: string }> = {
  primary: { bg: colors.ink, border: colors.ink, fg: colors.onInk, pressed: "#26262B" },
  secondary: { bg: colors.bg, border: colors.line, fg: colors.text, pressed: colors.bg3 },
  ghost: { bg: "transparent", border: "transparent", fg: colors.text, pressed: colors.bg3 },
  mauve: { bg: colors.mauve, border: colors.mauve, fg: "#FFFFFF", pressed: colors.mauve2 },
  softMauve: { bg: colors.mauveTint, border: colors.mauveLine, fg: colors.mauve, pressed: "#EDE4FF" },
  roi: { bg: colors.roi, border: colors.roi, fg: "#FFFFFF", pressed: colors.roi2 },
  danger: { bg: colors.rouge, border: colors.rouge, fg: "#FFFFFF", pressed: colors.rougeInk },
  dangerGhost: { bg: colors.bg, border: colors.rougeLine, fg: colors.rougeInk, pressed: colors.rougeTint },
  emeraude: { bg: colors.emeraude, border: colors.emeraude, fg: "#FFFFFF", pressed: colors.emeraudeInk },
  light: { bg: "#FAFAFA", border: "#FAFAFA", fg: colors.ink, pressed: "#E4E4E7" },
  inkOutline: { bg: "transparent", border: colors.inkBorder, fg: "#FAFAFA", pressed: "#1A1A1E" },
};

const SIZES = {
  /** Bouton tactile principal (m-btn) : 52 px, rayon 14. */
  lg: { height: 52, radius: 14, font: 15, pad: 20 },
  md: { height: 48, radius: 12, font: 14.5, pad: 16 },
  sm: { height: 44, radius: 12, font: 13.5, pad: 14 },
  xs: { height: 36, radius: 9, font: 13, pad: 12 },
} as const;

export type ButtonProps = {
  label: string;
  onPress?: () => void;
  variant?: ButtonVariant;
  size?: keyof typeof SIZES;
  icon?: LucideIcon;
  iconRight?: LucideIcon;
  loading?: boolean;
  disabled?: boolean;
  block?: boolean;
  grow?: boolean;
  align?: "center" | "left";
  haptic?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  children?: ReactNode;
};

/** Bouton trame (cible tactile ≥ 44 px, états appuyé / désactivé / chargement). */
export function Button({ label, onPress, variant = "secondary", size = "lg", icon, iconRight, loading, disabled, block, grow, align = "center", haptic, style, accessibilityLabel }: ButtonProps) {
  const v = V[variant];
  const s = SIZES[size];
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={() => {
        if (haptic) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        onPress?.();
      }}
      style={({ pressed }) => [
        styles.base,
        {
          minHeight: s.height,
          borderRadius: s.radius,
          paddingHorizontal: s.pad,
          backgroundColor: pressed ? v.pressed : v.bg,
          borderColor: v.border,
          justifyContent: align === "left" ? "flex-start" : "center",
          opacity: off && !loading ? 0.5 : 1,
        },
        block && styles.block,
        grow && styles.grow,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <View style={styles.inner}>
          {icon ? <Icon as={icon} size={18} color={v.fg} /> : null}
          <T style={{ color: v.fg, fontFamily: fonts.semibold, fontSize: s.font, textAlign: align === "left" ? "left" : "center", flexShrink: 1 }}>{label}</T>
          {iconRight ? <Icon as={iconRight} size={18} color={v.fg} /> : null}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { borderWidth: 1, flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  inner: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  block: { alignSelf: "stretch" },
  grow: { flex: 1 },
});
