import * as Haptics from "expo-haptics";
import { Check } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { colors, fonts } from "@/theme";
import { Icon, type LucideIcon } from "./Icon";
import { T } from "./Text";

/** Pastille de filtre (m-pill), noire quand sélectionnée. */
export function Pill({ label, on, onPress, icon, count }: { label: string; on?: boolean; onPress?: () => void; icon?: LucideIcon; count?: number }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!on }}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, on && styles.pillOn, pressed && !on && { backgroundColor: colors.bg3 }]}
    >
      {icon ? <Icon as={icon} size={15} color={on ? colors.onInk : colors.text2} /> : null}
      <T style={{ fontFamily: fonts.medium, fontSize: 13.5, color: on ? colors.onInk : colors.text2 }}>{label}</T>
      {count !== undefined ? <T style={{ fontFamily: fonts.semibold, fontSize: 12, color: on ? colors.inkMuted : colors.text4 }}>{count}</T> : null}
    </Pressable>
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

/** Contrôle segmenté (seg) : options exclusives. */
export function Seg<K extends string>({ options, value, onChange, tone = "ink" }: { options: { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void; tone?: "ink" | "mauve" }) {
  return (
    <View style={styles.seg} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (!on) void Haptics.selectionAsync().catch(() => undefined);
              onChange(o.key);
            }}
            style={[styles.segItem, on && styles.segOn]}
          >
            <T style={{ fontFamily: on ? fonts.semibold : fonts.medium, fontSize: 13, color: on ? (tone === "mauve" ? colors.mauve : colors.text) : colors.text3 }} numberOfLines={1}>
              {o.label}
              {o.count !== undefined ? ` · ${o.count}` : ""}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Onglets soulignés (tabs). */
export function Tabs<K extends string>({ options, value, onChange }: { options: { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void }) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onChange(o.key)} style={[styles.tab, on && styles.tabOn]}>
            <T style={{ fontFamily: on ? fonts.semibold : fonts.medium, fontSize: 13.5, color: on ? colors.text : colors.text4 }}>
              {o.label}
              {o.count ? <T style={{ color: colors.text4, fontSize: 12 }}>{`  ${o.count}`}</T> : null}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Interrupteur (switch) 44 × 26. */
export function Switch({ value, onChange, label, disabled }: { value: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      hitSlop={10}
      onPress={() => {
        void Haptics.selectionAsync().catch(() => undefined);
        onChange(!value);
      }}
      style={[styles.switch, { backgroundColor: value ? colors.ink : colors.bg4, opacity: disabled ? 0.5 : 1 }]}
    >
      <View style={[styles.knob, { transform: [{ translateX: value ? 18 : 0 }] }]} />
    </Pressable>
  );
}

/** Barre de progression (progress), noire, roi, mauve ou émeraude. */
export function Progress({ value, tone = "ink", height = 6, dark }: { value: number; tone?: "ink" | "roi" | "mauve" | "emeraude" | "rouge"; height?: number; dark?: boolean }) {
  const fg = { ink: dark ? "#FAFAFA" : colors.ink, roi: colors.roi, mauve: dark ? colors.mauveLight : colors.mauve, emeraude: colors.emeraude, rouge: colors.rouge }[tone];
  const pct = Math.max(0, Math.min(1, value));
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: 100, now: Math.round(pct * 100) }}
      style={{ height, borderRadius: height / 2, backgroundColor: dark ? colors.inkLine : colors.bg4, overflow: "hidden" }}
    >
      <View style={{ width: `${pct * 100}%`, height: "100%", borderRadius: height / 2, backgroundColor: fg }} />
    </View>
  );
}

/** Notation 1 à N (m-rate) : cases de 44 px. */
export function Rate({ value, onChange, max = 4, label, disabled }: { value: number; onChange: (v: number) => void; max?: number; label: string; disabled?: boolean }) {
  return (
    <View style={styles.stars} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
        const on = n === value;
        return (
          <Pressable
            key={n}
            accessibilityRole="radio"
            accessibilityLabel={`${label} : ${n} sur ${max}`}
            accessibilityState={{ checked: on, disabled }}
            disabled={disabled}
            onPress={() => {
              void Haptics.selectionAsync().catch(() => undefined);
              onChange(on ? 0 : n);
            }}
            style={[styles.rate, on && styles.rateOn]}
          >
            <T style={{ fontFamily: fonts.semibold, fontSize: 14, color: on ? colors.onInk : colors.text2 }}>{n}</T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Case à cocher (check) : cible de 44 px, libellé cliquable. */
export function Checkbox({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 }}
    >
      <View style={[styles.box, value && styles.boxOn]}>{value ? <Icon as={Check} size={14} color={colors.onInk} strokeWidth={3} /> : null}</View>
      <T v="small" style={{ flex: 1 }}>
        {label}
      </T>
    </Pressable>
  );
}

/** Indicateur chiffré (stat) : grand nombre + libellé. */
export function Stat({ value, label, tone, hint }: { value: string; label: string; tone?: "rouge" | "emeraude" | "mauve" | "roi"; hint?: string }) {
  const color = tone ? { rouge: colors.rouge, emeraude: colors.emeraude, mauve: colors.mauve, roi: colors.roi }[tone] : colors.text;
  return (
    <View style={{ gap: 2, flex: 1 }} accessible accessibilityLabel={`${label} : ${value}`}>
      <T style={{ fontFamily: fonts.display, fontSize: 26, lineHeight: 30, letterSpacing: -0.6, color }} num>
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
  seg: { flexDirection: "row", backgroundColor: colors.bg3, borderRadius: 12, padding: 3, gap: 3 },
  segItem: { flex: 1, minHeight: 38, borderRadius: 9, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  segOn: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  tabs: { flexDirection: "row", gap: 20, borderBottomWidth: 1, borderBottomColor: colors.line },
  tab: { minHeight: 44, justifyContent: "center", borderBottomWidth: 2, borderBottomColor: "transparent", marginBottom: -1 },
  tabOn: { borderBottomColor: colors.ink },
  switch: { width: 44, height: 26, borderRadius: 13, padding: 3, justifyContent: "center" },
  knob: { width: 20, height: 20, borderRadius: 10, backgroundColor: "#FFFFFF" },
  stars: { flexDirection: "row", gap: 6 },
  rate: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: colors.line, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  rateOn: { backgroundColor: colors.ink, borderColor: colors.ink },
});
