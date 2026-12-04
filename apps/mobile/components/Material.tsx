import { BlurView } from "expo-blur";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colors, material } from "@/theme";

/** Le flou natif n'est utilisé que là où il est fiable (iOS, web) ; Android : fond quasi opaque. */
export const canBlur = Platform.OS === "ios" || Platform.OS === "web";

/**
 * Fond « verre » des barres (en-têtes, barre d'onglets, pied) : flou système sur iOS,
 * repli sur un fond opaque sur Android pour éviter un flou cassé.
 * `edge` dessine le filet fin du côté indiqué.
 */
export function Material({ soft, edge, style }: { soft?: boolean; edge?: "top" | "bottom"; style?: StyleProp<ViewStyle> }) {
  const line = edge ? <View style={[styles.edge, edge === "top" ? { top: 0 } : { bottom: 0 }]} /> : null;
  if (canBlur) {
    return (
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, style]}>
        <BlurView tint={material.tint} intensity={material.intensity} style={StyleSheet.absoluteFill} />
        {soft ? <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(250,250,250,0.35)" }]} /> : null}
        {line}
      </View>
    );
  }
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: soft ? colors.glassSoft : colors.glass }, style]}>
      {line}
    </View>
  );
}

const styles = StyleSheet.create({
  edge: { position: "absolute", left: 0, right: 0, height: StyleSheet.hairlineWidth, backgroundColor: "rgba(10,10,11,0.16)" },
});
