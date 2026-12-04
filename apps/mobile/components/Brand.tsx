import { FIL_STEPS } from "@trame/core";
import { Zap } from "lucide-react-native";
import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import Svg, { Circle, Path, Rect } from "react-native-svg";
import { colors, fonts } from "@/theme";
import { useEntering, useLayoutTransition } from "@/lib/motion";
import { Icon, type LucideIcon } from "./Icon";
import { PressableScale } from "./Pressable";
import { T } from "./Text";

/** Logo trame : carré noir arrondi, « T » d'un seul trait, point mauve. */
export function LogoMark({ size = 32, inverted }: { size?: number; inverted?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect width={32} height={32} rx={9} fill={inverted ? "#FFFFFF" : colors.ink} />
      <Path d="M9 10.5H23M16 10.5V18.6C16 21.4 17.6 23 20.4 23" fill="none" stroke={inverted ? colors.ink : "#FFFFFF"} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
      <Circle cx={23.7} cy={23} r={2.1} fill={colors.mauveSoft} />
    </Svg>
  );
}

export function Logo({ size = 34 }: { size?: number }) {
  return (
    <View style={styles.logo} accessible accessibilityRole="image" accessibilityLabel="trame">
      <LogoMark size={size} />
      <T style={{ fontFamily: fonts.display, fontSize: 19, letterSpacing: -0.66, color: colors.text }}>trame</T>
    </View>
  );
}

/** Pastille Boost (mauve, éclair). */
export function BoostMark({ size = 22, radius = 7 }: { size?: number; radius?: number }) {
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: radius }]}>
      <Zap size={Math.round(size * 0.55)} color="#FFFFFF" strokeWidth={2.2} />
    </View>
  );
}

/** Encadré Boost (fond mauve clair) : apparition en cascade, appui à ressort si cliquable. */
export function BoostCard({ children, onPress, row, style }: { children: ReactNode; onPress?: () => void; row?: boolean; style?: StyleProp<ViewStyle> }) {
  const entering = useEntering();
  const layout = useLayoutTransition();
  const s = [styles.boost, row && styles.boostRow, style];
  if (!onPress)
    return (
      <Animated.View entering={entering} layout={layout} style={s}>
        {children}
      </Animated.View>
    );
  return (
    <PressableScale entering={entering} layout={layout} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [s, pressed && { opacity: 0.9 }]}>
      {children}
    </PressableScale>
  );
}

/** Puce Boost (suggestion cliquable). */
export function BoostChip({ label, onPress, icon, height = 40 }: { label: string; onPress?: () => void; icon?: LucideIcon; height?: number }) {
  return (
    <PressableScale accessibilityRole="button" accessibilityLabel={label} onPress={onPress} haptic="selection" scaleTo={0.95} style={({ pressed }) => [styles.chip, { minHeight: height }, pressed && { backgroundColor: colors.mauveTint }]}>
      {icon ? <Icon as={icon} size={14} c="mauve" /> : null}
      <T style={{ color: colors.mauve, fontFamily: fonts.medium, fontSize: 12.5 }}>{label}</T>
    </PressableScale>
  );
}

/** Le Fil compact (m-fil) : 9 segments, étapes passées en noir, étape en cours en mauve. */
export function FilBar({ index, total = FIL_STEPS.length, dark, alert }: { index: number; total?: number; dark?: boolean; alert?: boolean }) {
  return (
    <View style={styles.fil} accessible accessibilityLabel={`Étape ${index + 1} sur ${total}`}>
      {Array.from({ length: total }, (_, i) => {
        const bg =
          i < index
            ? dark
              ? "#FAFAFA"
              : colors.ink
            : i === index
              ? alert
                ? colors.rouge
                : dark
                  ? colors.mauveLight
                  : colors.mauve
              : dark
                ? colors.inkLine
                : colors.bg4;
        return <View key={i} style={[styles.filSeg, { backgroundColor: bg }]} />;
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  logo: { flexDirection: "row", alignItems: "center", gap: 10 },
  mark: { backgroundColor: colors.mauve, alignItems: "center", justifyContent: "center" },
  boost: { backgroundColor: colors.mauveTint, borderColor: colors.mauveLine, borderWidth: 1, borderRadius: 14, borderCurve: "continuous", padding: 16, gap: 10 },
  boostRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.mauveLine },
  fil: { flexDirection: "row", gap: 4 },
  filSeg: { flex: 1, height: 6, borderRadius: 3 },
});
