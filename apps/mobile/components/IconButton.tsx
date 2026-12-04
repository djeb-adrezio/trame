import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colors } from "@/theme";
import { Icon, type LucideIcon } from "./Icon";

type Tone = "default" | "ghost" | "ink" | "mauve" | "softMauve";

const TONES: Record<Tone, { bg: string; border: string; fg: string; pressed: string }> = {
  default: { bg: colors.bg, border: colors.line, fg: colors.text, pressed: colors.bg3 },
  ghost: { bg: "transparent", border: "transparent", fg: colors.text, pressed: colors.bg3 },
  ink: { bg: colors.ink, border: colors.ink, fg: colors.onInk, pressed: "#26262B" },
  mauve: { bg: colors.mauve, border: colors.mauve, fg: "#FFFFFF", pressed: colors.mauve2 },
  softMauve: { bg: colors.mauveTint, border: colors.mauveLine, fg: colors.mauve, pressed: "#EDE4FF" },
};

/** Bouton rond 44 px (m-iconbtn), avec pastille rouge optionnelle. */
export function IconButton({
  icon,
  label,
  onPress,
  tone = "default",
  size = 44,
  iconSize = 18,
  color,
  pip,
  radius,
  disabled,
  style,
}: {
  icon: LucideIcon;
  label: string;
  onPress?: () => void;
  tone?: Tone;
  size?: number;
  iconSize?: number;
  color?: string;
  pip?: boolean;
  radius?: number;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const t = TONES[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      hitSlop={size < 44 ? (44 - size) / 2 : 0}
      onPress={onPress}
      style={({ pressed }) => [
        styles.btn,
        { width: size, height: size, borderRadius: radius ?? size / 2, backgroundColor: pressed ? t.pressed : t.bg, borderColor: t.border, opacity: disabled ? 0.5 : 1 },
        style,
      ]}
    >
      <Icon as={icon} size={iconSize} color={color ?? t.fg} />
      {pip ? <View style={styles.pip} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { borderWidth: 1, alignItems: "center", justifyContent: "center" },
  pip: { position: "absolute", top: 9, right: 10, width: 9, height: 9, borderRadius: 5, backgroundColor: colors.rouge, borderWidth: 2, borderColor: colors.bg },
});
