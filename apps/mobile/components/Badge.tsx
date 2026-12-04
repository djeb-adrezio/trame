import { StyleSheet, View } from "react-native";
import { colors, fonts } from "@/theme";
import { T } from "./Text";

export type BadgeTone = "neutral" | "ink" | "outline" | "mauve" | "roi" | "rouge" | "emeraude" | "inkMauve" | "light" | "inkMuted";

const TONES: Record<BadgeTone, { bg: string; fg: string; border?: string }> = {
  neutral: { bg: colors.bg3, fg: colors.text2 },
  ink: { bg: colors.ink, fg: colors.onInk },
  outline: { bg: "transparent", fg: colors.text2, border: colors.line },
  mauve: { bg: colors.mauveTint, fg: colors.mauve, border: colors.mauveLine },
  roi: { bg: colors.roiTint, fg: colors.roi, border: colors.roiLine },
  rouge: { bg: colors.rougeTint, fg: colors.rougeInk, border: colors.rougeLine },
  emeraude: { bg: colors.emeraudeTint, fg: colors.emeraudeInk, border: colors.emeraudeLine },
  /** Sur carte noire (« Présentiel », « Séquence 6 / 12 »). */
  inkMauve: { bg: colors.inkMauveBg, fg: colors.inkMauveText },
  light: { bg: "#FAFAFA", fg: colors.ink },
  inkMuted: { bg: colors.inkLine, fg: "#FAFAFA" },
};

/** Badge (22 px, pilule) — l'émeraude signale les succès (présent, validé, signé). */
export function Badge({ label, tone = "neutral", dot }: { label: string; tone?: BadgeTone; dot?: boolean }) {
  const t = TONES[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg, borderColor: t.border ?? "transparent", borderWidth: t.border ? 1 : 0 }]}>
      {dot ? <View style={[styles.dot, { backgroundColor: t.fg }]} /> : null}
      <T style={{ color: t.fg, fontFamily: fonts.semibold, fontSize: 11.5, lineHeight: 15 }} numberOfLines={1}>
        {label}
      </T>
    </View>
  );
}

export function Dot({ color }: { color: string }) {
  return <View style={[styles.dot, { backgroundColor: color }]} />;
}

const styles = StyleSheet.create({
  badge: { flexDirection: "row", alignItems: "center", gap: 6, height: 22, paddingHorizontal: 8, borderRadius: 999, alignSelf: "flex-start" },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
