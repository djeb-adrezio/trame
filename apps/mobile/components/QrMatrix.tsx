import { memo } from "react";
import Svg, { Path, Rect } from "react-native-svg";

/** QR code dessiné à partir de la matrice renvoyée par l'API (« 1 » = module noir). */
export const QrMatrix = memo(function QrMatrix({ modules, size, pixel = 220, color = "#0A0A0B", label }: { modules: string; size: number; pixel?: number; color?: string; label?: string }) {
  const rows = modules.split("\n");
  const quiet = 2;
  const n = size + quiet * 2;
  let d = "";
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === "1") d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
  });
  return (
    <Svg width={pixel} height={pixel} viewBox={`0 0 ${n} ${n}`} accessibilityLabel={label ?? "QR code d'émargement"}>
      <Rect width={n} height={n} fill="#FFFFFF" />
      <Path d={d} fill={color} />
    </Svg>
  );
});
