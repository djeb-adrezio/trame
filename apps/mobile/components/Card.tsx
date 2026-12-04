import type { ReactNode } from "react";
import { StyleSheet, type StyleProp, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import type { HapticKind } from "@/lib/haptics";
import { useEntering, useExiting, useLayoutTransition } from "@/lib/motion";
import { colors, radius } from "@/theme";
import { PressableScale } from "./Pressable";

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

/**
 * Carte mobile (m-card : rayon 18, padding 16, gap 12). Apparition en cascade dans un
 * corps défilant ; cliquable si `onPress` (appui à ressort 0,97).
 */
export function Card({
  children,
  tone = "default",
  onPress,
  padding = 16,
  gap = 12,
  row,
  style,
  accessibilityLabel,
  haptic,
  animateExit,
}: {
  children: ReactNode;
  tone?: CardTone;
  onPress?: () => void;
  padding?: number;
  gap?: number;
  row?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  /** Retour haptique à l'appui (aucun par défaut). */
  haptic?: HapticKind | false;
  /** Disparition animée (fondu et léger recul) quand la carte est retirée d'une liste. */
  animateExit?: boolean;
}) {
  const t = TONES[tone];
  const entering = useEntering();
  const layout = useLayoutTransition();
  const exiting = useExiting(!!animateExit);
  const base: StyleProp<ViewStyle> = [
    styles.card,
    { backgroundColor: t.bg, borderColor: t.border, padding, gap, borderRadius: tone === "sunk" ? radius.md : radius.card },
    row && styles.row,
    style,
  ];
  if (!onPress)
    return (
      <Animated.View entering={entering} exiting={exiting} layout={layout} style={base}>
        {children}
      </Animated.View>
    );
  return (
    <PressableScale
      entering={entering}
      exiting={exiting}
      layout={layout}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      haptic={haptic}
      style={({ pressed }) => [base, pressed && { opacity: 0.9 }]}
    >
      {children}
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderCurve: "continuous" },
  row: { flexDirection: "row", alignItems: "center" },
});
