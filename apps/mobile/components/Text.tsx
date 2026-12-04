import { Text as RNText, type TextProps, type TextStyle } from "react-native";
import { colors, fonts, type, type ColorName, type TypeName } from "@/theme";

type Weight = "regular" | "medium" | "semibold" | "bold";

export type TProps = TextProps & {
  v?: TypeName;
  c?: ColorName;
  w?: Weight;
  /** Chiffres à chasse fixe (tabular-nums). */
  num?: boolean;
  center?: boolean;
  size?: number;
};

const WEIGHT: Record<Weight, string> = { regular: fonts.regular, medium: fonts.medium, semibold: fonts.semibold, bold: fonts.bold };

/** Texte trame : variantes typographiques des maquettes (`m-title`, `small`, `xs`…). */
export function T({ v = "body", c, w, num, center, size, style, ...rest }: TProps) {
  const base = type[v] as TextStyle;
  const isDisplay = base.fontFamily?.startsWith("SpaceGrotesk");
  const extra: { -readonly [K in keyof TextStyle]: TextStyle[K] } = {};
  if (c) extra.color = colors[c];
  if (w && !isDisplay) extra.fontFamily = WEIGHT[w];
  if (num) extra.fontVariant = ["tabular-nums"];
  if (center) extra.textAlign = "center";
  if (size) {
    extra.fontSize = size;
    extra.lineHeight = Math.round(size * (isDisplay ? 1.15 : 1.4));
  }
  return <RNText maxFontSizeMultiplier={1.6} {...rest} style={[base, extra, style]} />;
}
