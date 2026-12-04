import { ChevronRight } from "lucide-react-native";
import { Children, Fragment, isValidElement, type ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import type { HapticKind } from "@/lib/haptics";
import { useEntering, useLayoutTransition } from "@/lib/motion";
import { colors, fonts } from "@/theme";
import { Icon } from "./Icon";
import { PressableScale } from "./Pressable";
import { T } from "./Text";

/**
 * Liste groupée inset (m-list, « inset grouped » iOS) : coins continus de 18,
 * séparateurs fins décalés, apparition en cascade. `header` / `footer` ajoutent
 * le titre de section et la note de bas de groupe façon Réglages.
 */
export function List({ children, style, header, footer }: { children: ReactNode; style?: StyleProp<ViewStyle>; header?: string; footer?: string }) {
  const entering = useEntering();
  const layout = useLayoutTransition();
  const items = Children.toArray(children).filter(isValidElement);
  const list = (
    <Animated.View entering={header || footer ? undefined : entering} layout={header || footer ? undefined : layout} style={[styles.list, style]}>
      {items.map((child, i) => (
        <Fragment key={child.key ?? i}>
          {child}
          {i < items.length - 1 ? <View style={styles.sep} /> : null}
        </Fragment>
      ))}
    </Animated.View>
  );
  if (!header && !footer) return list;
  return (
    <Animated.View entering={entering} layout={layout} style={{ gap: 8 }}>
      {header ? (
        <T v="secTitle" accessibilityRole="header" style={{ paddingHorizontal: 4 }}>
          {header}
        </T>
      ) : null}
      {list}
      {footer ? (
        <T v="xs" c="text4" style={{ paddingHorizontal: 4 }}>
          {footer}
        </T>
      ) : null}
    </Animated.View>
  );
}

/** Alias explicite : liste groupée inset. */
export const GroupedList = List;

/** Ligne de liste (m-row) : 60 px minimum (≥ 44 pt), titre + sous-titre, éléments à gauche et à droite ; surbrillance à l'appui. */
export function Row({
  title,
  subtitle,
  left,
  right,
  onPress,
  chevron,
  children,
  minHeight = 60,
  accessibilityLabel,
  disabled,
  haptic,
}: {
  title?: ReactNode;
  subtitle?: ReactNode;
  left?: ReactNode;
  right?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  children?: ReactNode;
  minHeight?: number;
  accessibilityLabel?: string;
  disabled?: boolean;
  /** Retour haptique à l'appui (aucun par défaut : navigation). */
  haptic?: HapticKind | false;
}) {
  const content = (
    <>
      {left}
      <View style={styles.grow}>
        {typeof title === "string" ? (
          <T v="rowTitle" numberOfLines={2}>
            {title}
          </T>
        ) : (
          title
        )}
        {typeof subtitle === "string" ? (
          <T v="rowSub" numberOfLines={2}>
            {subtitle}
          </T>
        ) : (
          subtitle
        )}
        {children}
      </View>
      {right}
      {chevron || (onPress && chevron !== false) ? <Icon as={ChevronRight} size={18} c="text4" /> : null}
    </>
  );
  const h = Math.max(minHeight, 44);
  if (!onPress) return <View style={[styles.row, { minHeight: h }]}>{content}</View>;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      haptic={haptic}
      scaleTo={false}
      style={({ pressed }) => [styles.row, { minHeight: h }, pressed && { backgroundColor: colors.highlight }, disabled && { opacity: 0.5 }]}
    >
      {content}
    </PressableScale>
  );
}

/** Titre de section (m-sec) avec lien optionnel à droite. */
export function Section({ title, action, onAction, right }: { title: string; action?: string; onAction?: () => void; right?: ReactNode }) {
  return (
    <View style={styles.sec}>
      <T v="secTitle" accessibilityRole="header">
        {title}
      </T>
      {action && onAction ? <Link label={action} onPress={onAction} /> : right}
    </View>
  );
}

/** Lien bleu roi (m-link), cible tactile élargie à 44 pt. */
export function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <PressableScale accessibilityRole="link" accessibilityLabel={label} onPress={onPress} hitSlop={12} scaleTo={0.95} style={({ pressed }) => pressed && { opacity: 0.6 }}>
      <T style={styles.link}>{label}</T>
    </PressableScale>
  );
}

/** Pastille d'icône carrée (ic-box). */
export function IconBox({
  icon,
  tone = "neutral",
  size = 40,
  round,
}: {
  icon: Parameters<typeof Icon>[0]["as"];
  tone?: "neutral" | "ink" | "mauve" | "roi" | "rouge" | "emeraude";
  size?: number;
  round?: boolean;
}) {
  const t = {
    neutral: { bg: colors.bg3, fg: colors.text2 },
    ink: { bg: colors.ink, fg: colors.onInk },
    mauve: { bg: colors.mauveTint, fg: colors.mauve },
    roi: { bg: colors.roiTint, fg: colors.roi },
    rouge: { bg: colors.rougeTint, fg: colors.rouge },
    emeraude: { bg: colors.emeraudeTint, fg: colors.emeraude },
  }[tone];
  return (
    <View style={{ width: size, height: size, borderRadius: round ? size / 2 : Math.round(size * 0.3), borderCurve: "continuous", backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
      <Icon as={icon} size={Math.round(size * 0.45)} color={t.fg} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, borderRadius: 18, borderCurve: "continuous", overflow: "hidden" },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 16, backgroundColor: colors.line },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  grow: { flex: 1, gap: 1 },
  sec: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, minHeight: 24 },
  link: { fontSize: 13, fontFamily: fonts.semibold, color: colors.roi },
});
