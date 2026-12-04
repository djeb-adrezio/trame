import type { LucideIcon } from "lucide-react-native";
import { colors, type ColorName } from "@/theme";

export type { LucideIcon };

/** Icône Lucide au trait de 1,75 (convention trame). Tailles : 15 (sm), 18, 22 (lg), 28 (xl). */
export function Icon({ as: Cmp, size = 18, c = "text", color, strokeWidth = 1.75 }: { as: LucideIcon; size?: number; c?: ColorName; color?: string; strokeWidth?: number }) {
  return <Cmp size={size} color={color ?? colors[c]} strokeWidth={strokeWidth} />;
}
