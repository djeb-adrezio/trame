import { Eraser, Signature } from "lucide-react-native";
import { useMemo, useRef, useState } from "react";
import { PanResponder, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Svg, { Path } from "react-native-svg";
import { colors, fonts } from "@/theme";
import { Icon } from "./Icon";
import { PressableScale } from "./Pressable";
import { T } from "./Text";

type Point = [number, number];

function toPath(stroke: Point[]) {
  if (!stroke.length) return "";
  const [first, ...rest] = stroke;
  if (!rest.length) return `M${first[0]} ${first[1]}l0.1 0.1`;
  return `M${Math.round(first[0])} ${Math.round(first[1])}` + rest.map(([x, y]) => `L${Math.round(x)} ${Math.round(y)}`).join("");
}

/** Signature exportée en SVG autonome (stockée telle quelle côté serveur). */
export function signatureToSvg(strokes: Point[][], width: number, height: number) {
  const paths = strokes
    .filter((s) => s.length)
    .map((s) => `<path d="${toPath(s)}" fill="none" stroke="#0A0A0B" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${Math.round(width)} ${Math.round(height)}">${paths}</svg>`;
}

/**
 * Zone de signature (m-signpad) : tracé au doigt, bouton Effacer.
 * `onChange` reçoit la signature en SVG (ou null si vide).
 */
export function SignaturePad({ onChange, height = 150, label = "Signez ici avec le doigt" }: { onChange: (svg: string | null) => void; height?: number; label?: string }) {
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const size = useRef({ w: 300, h: height });
  const current = useRef<Point[]>([]);
  const all = useRef<Point[][]>([]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => {
          current.current = [[e.nativeEvent.locationX, e.nativeEvent.locationY]];
          all.current = [...all.current, current.current];
          setStrokes(all.current);
        },
        onPanResponderMove: (e) => {
          const { locationX: x, locationY: y } = e.nativeEvent;
          if (x < 0 || y < 0 || x > size.current.w || y > size.current.h) return;
          const last = current.current[current.current.length - 1];
          // Points espacés d'au moins 3 px : la signature reste légère (< 20 Ko côté serveur).
          if (last && Math.hypot(x - last[0], y - last[1]) < 3) return;
          current.current.push([x, y]);
          all.current = [...all.current.slice(0, -1), [...current.current]];
          setStrokes(all.current);
        },
        onPanResponderRelease: () => {
          const total = all.current.reduce((n, s) => n + s.length, 0);
          const svg = signatureToSvg(all.current, size.current.w, size.current.h);
          onChange(total >= 8 && svg.length < 20_000 ? svg : null);
        },
      }),
    [onChange],
  );

  const clear = () => {
    all.current = [];
    current.current = [];
    setStrokes([]);
    onChange(null);
  };

  const onLayout = (e: LayoutChangeEvent) => {
    size.current = { w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height };
  };

  const empty = strokes.length === 0;
  return (
    <View style={{ gap: 8 }}>
      <View style={[styles.pad, { height }]} onLayout={onLayout} {...responder.panHandlers} accessible accessibilityLabel={empty ? label : "Signature tracée"} accessibilityHint="Tracez votre signature avec le doigt">
        {empty ? (
          <View style={styles.placeholder} pointerEvents="none">
            <Icon as={Signature} size={22} c="text4" />
            <T v="small" c="text4">
              {label}
            </T>
          </View>
        ) : null}
        <Svg width="100%" height="100%" pointerEvents="none">
          {strokes.map((s, i) => (
            <Path key={i} d={toPath(s)} stroke={colors.ink} strokeWidth={2.4} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </Svg>
        <View style={styles.baseline} pointerEvents="none" />
      </View>
      <PressableScale onPress={clear} disabled={empty} haptic="light" hitSlop={10} style={[styles.clear, empty && { opacity: 0.4 }]}>
        <Icon as={Eraser} size={15} c="text3" />
        <T style={{ fontFamily: fonts.medium, fontSize: 13, color: colors.text3 }}>Effacer</T>
      </PressableScale>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { borderWidth: 1.5, borderStyle: "dashed", borderColor: colors.line, borderRadius: 16, backgroundColor: colors.bg2, overflow: "hidden" },
  placeholder: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 6 },
  baseline: { position: "absolute", left: 24, right: 24, bottom: 34, height: 1, backgroundColor: colors.line },
  clear: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-end", minHeight: 32 },
});
