import { StyleSheet, View } from "react-native";
import { colors, fonts } from "@/theme";
import { T } from "./Text";

/** Avatar à initiales (rond, ou carré arrondi pour un espace). */
export function Avatar({ initials, size = 30, ink, square }: { initials: string; size?: number; ink?: boolean; square?: boolean }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.av, { width: size, height: size, borderRadius: square ? Math.round(size / 3.5) : size / 2, backgroundColor: ink ? colors.ink : colors.bg4 }]}
    >
      <T style={{ fontFamily: fonts.semibold, fontSize: Math.max(11, Math.round(size * 0.3)), color: ink ? colors.onInk : colors.text2, letterSpacing: 0.3 }}>{initials.slice(0, 2)}</T>
    </View>
  );
}

const styles = StyleSheet.create({ av: { alignItems: "center", justifyContent: "center" } });
