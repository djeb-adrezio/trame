import { Check } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withSequence, withSpring } from "react-native-reanimated";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { colors, fonts, motion } from "@/theme";
import { Icon, type LucideIcon } from "./Icon";
import { PressableScale } from "./Pressable";
import { T } from "./Text";

/** Valeur animée à ressort (ou immédiate si « Réduire les animations » est actif). */
function useSpringValue(target: number, config: { damping: number; stiffness: number; mass: number } = motion.snappy) {
  const reduce = useReducedMotion();
  const v = useSharedValue(target);
  useEffect(() => {
    v.value = reduce ? target : withSpring(target, config);
  }, [target, reduce, v, config]);
  return v;
}

/** Pastille de filtre (m-pill), noire quand sélectionnée ; appui à ressort et retour de sélection. */
export function Pill({ label, on, onPress, icon, count }: { label: string; on?: boolean; onPress?: () => void; icon?: LucideIcon; count?: number }) {
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      haptic={on ? false : "selection"}
      scaleTo={0.95}
      style={({ pressed }) => [styles.pill, on && styles.pillOn, pressed && !on && { backgroundColor: colors.bg3 }]}
    >
      {icon ? <Icon as={icon} size={15} color={on ? colors.onInk : colors.text2} /> : null}
      <T style={{ fontFamily: fonts.medium, fontSize: 13.5, color: on ? colors.onInk : colors.text2 }} maxFontSizeMultiplier={1.4}>
        {label}
      </T>
      {count !== undefined ? <T style={{ fontFamily: fonts.semibold, fontSize: 12, color: on ? colors.inkMuted : colors.text4 }}>{count}</T> : null}
    </PressableScale>
  );
}

/** Défilement horizontal pleine largeur (m-scroll). */
export function HScroll({ children, gap = 8 }: { children: ReactNode; gap?: number }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -20, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: 20, gap }}>
      {children}
    </ScrollView>
  );
}

const SEG_PAD = 3;

/** Contrôle segmenté iOS (seg) : options exclusives, curseur blanc qui glisse à ressort. */
export function Seg<K extends string>({ options, value, onChange, tone = "ink" }: { options: { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void; tone?: "ink" | "mauve" }) {
  const [width, setWidth] = useState(0);
  const n = Math.max(options.length, 1);
  const index = Math.max(
    0,
    options.findIndex((o) => o.key === value),
  );
  const segW = width ? (width - SEG_PAD * 2 - SEG_PAD * (n - 1)) / n : 0;
  const reduce = useReducedMotion();
  const x = useSharedValue(0);
  const prevWidth = useRef(0);
  useEffect(() => {
    const target = index * (segW + SEG_PAD);
    // Première mesure (ou largeur modifiée) : placement direct, sans glissement.
    x.value = reduce || prevWidth.current !== width ? target : withSpring(target, motion.snappy);
    prevWidth.current = width;
  }, [index, segW, width, reduce, x]);
  const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <View style={styles.seg} accessibilityRole="tablist" onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      {segW > 0 ? <Animated.View pointerEvents="none" style={[styles.segThumb, { width: segW }, thumb]} /> : null}
      {options.map((o) => {
        const on = o.key === value;
        return (
          <PressableScale
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={o.count !== undefined ? `${o.label}, ${o.count}` : o.label}
            scaleTo={on ? false : 0.96}
            haptic={on ? false : "selection"}
            onPress={() => onChange(o.key)}
            style={[styles.segItem, on && segW === 0 && styles.segOn]}
          >
            <T style={{ fontFamily: on ? fonts.semibold : fonts.medium, fontSize: 13, color: on ? (tone === "mauve" ? colors.mauve : colors.text) : colors.text3 }} numberOfLines={1} maxFontSizeMultiplier={1.3}>
              {o.label}
              {o.count !== undefined ? ` · ${o.count}` : ""}
            </T>
          </PressableScale>
        );
      })}
    </View>
  );
}

/** Alias explicite : contrôle segmenté. */
export const SegmentedControl = Seg;

/** Onglets soulignés (tabs), retour de sélection au changement. */
export function Tabs<K extends string>({ options, value, onChange }: { options: { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void }) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <PressableScale
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            scaleTo={false}
            haptic={on ? false : "selection"}
            onPress={() => onChange(o.key)}
            style={[styles.tab, on && styles.tabOn]}
          >
            <T style={{ fontFamily: on ? fonts.semibold : fonts.medium, fontSize: 13.5, color: on ? colors.text : colors.text4 }}>
              {o.label}
              {o.count ? <T style={{ color: colors.text4, fontSize: 12 }}>{`  ${o.count}`}</T> : null}
            </T>
          </PressableScale>
        );
      })}
    </View>
  );
}

/** Interrupteur (switch) 44 × 26 : pastille et couleur qui basculent à ressort. */
export function Switch({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  const p = useSpringValue(value ? 1 : 0);
  const track = useAnimatedStyle(() => ({ backgroundColor: interpolateColor(p.value, [0, 1], [colors.bg4, colors.ink]) }));
  const knob = useAnimatedStyle(() => ({ transform: [{ translateX: p.value * 18 }] }));
  return (
    <PressableScale
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={10}
      haptic="selection"
      scaleTo={false}
      onPress={() => onChange(!value)}
      style={{ opacity: disabled ? 0.5 : 1 }}
    >
      <Animated.View style={[styles.switch, track]}>
        <Animated.View style={[styles.knob, knob]} />
      </Animated.View>
    </PressableScale>
  );
}

/** Barre de progression (progress), noire, roi, mauve ou émeraude ; remplissage à ressort. */
export function Progress({ value, tone = "ink", height = 6, dark }: { value: number; tone?: "ink" | "roi" | "mauve" | "emeraude" | "rouge"; height?: number; dark?: boolean }) {
  const fg = { ink: dark ? "#FAFAFA" : colors.ink, roi: colors.roi, mauve: dark ? colors.mauveLight : colors.mauve, emeraude: colors.emeraude, rouge: colors.rouge }[tone];
  const pct = Math.max(0, Math.min(1, value));
  const w = useSpringValue(pct, motion.spring);
  const fill = useAnimatedStyle(() => ({ width: `${Math.max(0, Math.min(1, w.value)) * 100}%` }));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={{ height, borderRadius: height / 2, backgroundColor: dark ? colors.inkLine : colors.bg4, overflow: "hidden" }}
    >
      <Animated.View style={[{ height: "100%", borderRadius: height / 2, backgroundColor: fg }, fill]} />
    </View>
  );
}

/** Notation 1 à N (m-rate) : cases de 44 px, appui à ressort. */
export function Rate({ value, onChange, max = 4, label, disabled }: { value: number; onChange: (v: number) => void; max?: number; label: string; disabled?: boolean }) {
  return (
    <View style={styles.stars} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
        const on = n === value;
        return (
          <PressableScale
            key={n}
            accessibilityRole="radio"
            accessibilityLabel={`${label} : ${n} sur ${max}`}
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            haptic="selection"
            scaleTo={0.92}
            onPress={() => onChange(on ? 0 : n)}
            style={[styles.rate, on && styles.rateOn]}
          >
            <T style={{ fontFamily: fonts.semibold, fontSize: 14, color: on ? colors.onInk : colors.text2 }}>{n}</T>
          </PressableScale>
        );
      })}
    </View>
  );
}

/** Case à cocher (check) : cible de 44 px, libellé cliquable, coche qui « rebondit ». */
export function Checkbox({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  const reduce = useReducedMotion();
  const pop = useSharedValue(1);
  const boxStyle = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }] }));
  return (
    <PressableScale
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: value }}
      haptic="selection"
      scaleTo={false}
      onPress={() => {
        if (!reduce) pop.value = withSequence(withSpring(0.85, motion.snappy), withSpring(1, motion.spring));
        onChange(!value);
      }}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
    >
      <Animated.View style={[styles.box, value && styles.boxOn, boxStyle]}>{value ? <Icon as={Check} size={14} color={colors.onInk} strokeWidth={3} /> : null}</Animated.View>
      <T v="small" style={{ flex: 1 }}>
        {label}
      </T>
    </PressableScale>
  );
}

/** Indicateur chiffré (stat) : grand nombre + libellé. */
export function Stat({ value, label, tone, hint }: { value: string; label: string; tone?: "rouge" | "emeraude" | "mauve" | "roi"; hint?: string }) {
  const color = tone ? { rouge: colors.rouge, emeraude: colors.emeraude, mauve: colors.mauve, roi: colors.roi }[tone] : colors.text;
  return (
    <View style={{ gap: 2, flex: 1 }} accessible accessibilityLabel={`${label} : ${value}`}>
      <T style={{ fontFamily: fonts.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.6, color }} num maxFontSizeMultiplier={1.3}>
        {value}
      </T>
      <T v="xs" c="text4">
        {label}
      </T>
      {hint ? (
        <T v="xs" c="text3">
          {hint}
        </T>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { height: 40, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, flexDirection: "row", alignItems: "center", gap: 6 },
  pillOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  seg: { flexDirection: "row", backgroundColor: colors.bg3, borderRadius: 12, borderCurve: "continuous", padding: SEG_PAD, gap: SEG_PAD },
  segThumb: {
    position: "absolute",
    top: SEG_PAD,
    bottom: SEG_PAD,
    left: SEG_PAD,
    borderRadius: 9,
    borderCurve: "continuous",
    backgroundColor: colors.bg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    shadowColor: "#0A0A0B",
    shadowOpacity: 0.08,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 1,
  },
  segItem: { flex: 1, minHeight: 38, borderRadius: 9, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  segOn: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  tabs: { flexDirection: "row", gap: 20, borderBottomWidth: 1, borderBottomColor: colors.line },
  tab: { minHeight: 44, justifyContent: "center", borderBottomWidth: 2, borderBottomColor: "transparent", marginBottom: -1 },
  tabOn: { borderBottomColor: colors.ink },
  switch: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: "center" },
  knob: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: "#FFFFFF",
    shadowColor: "#0A0A0B",
    shadowOpacity: 0.15,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  stars: { flexDirection: "row", gap: 6 },
  rate: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  rateOn: { backgroundColor: colors.ink, borderColor: colors.ink },
});
