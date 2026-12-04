import type { ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, radius } from "@/theme";

export type CardTone = "default" | "ink" | "mauve" | "rouge" | "roi" | "emeraude" | "sunk";

const TONES: Record<CardTone, { bg: string; border: string }> = {
  default: { bg: colors.bg, border: colors.line },
  ink: { bg: colors.ink, border: colors.ink },
  mauve: { bg: colors.mauveTint, border: colors.mauveLine },
  rouge: { bg: colors.rougeTint, border: colors.rougeLine },
  roi: { bg: colors.roiTint, border: colors.roiLine },
  emeraude: { bg: colors.emeraudeTint, border: colors.emeraudeLine },
  sunk: { bg: colors.bg2, border: colors.line2 },
};

/** Carte mobile (m-card : rayon 18, padding 16, gap 12). Cliquable si `onPress`. */
export function Card({
  children,
  tone = "default",
  onPress,
  padding = 16,
  gap = 12,
  row,
  style,
  accessibilityLabel,
}: {
  children: ReactNode;
  tone?: CardTone;
  onPress?: () => void;
  padding?: number;
  gap?: number;
  row?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  const t = TONES[tone];
  const base: StyleProp<ViewStyle> = [
    styles.card,
    { backgroundColor: t.bg, borderColor: t.border, padding, gap, borderRadius: tone === "sunk" ? radius.md : radius.card },
    row && styles.row,
    style,
  ];
  if (!onPress) return <View style={base}>{children}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [base, pressed && { opacity: 0.85 }]}>
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1 },
  row: { flexDirection: "row", alignItems: "center" },
});
