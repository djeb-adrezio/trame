import { ChevronRight } from "lucide-react-native";
import { Children, Fragment, isValidElement, type ReactNode } from "react";
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { colors } from "@/theme";
import { Icon } from "./Icon";
import { T } from "./Text";

/** Liste groupée (m-list) : bordure, rayon 18, séparateurs fins entre les lignes. */
export function List({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const items = Children.toArray(children).filter(isValidElement);
  return (
    <View style={[styles.list, style]}>
      {items.map((child, i) => (
        <Fragment key={child.key ?? i}>
          {child}
          {i < items.length - 1 ? <View style={styles.sep} /> : null}
        </Fragment>
      ))}
    </View>
  );
}

/** Ligne de liste (m-row) : 60 px minimum, titre + sous-titre, élément à gauche et à droite. */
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
  if (!onPress) return <View style={[styles.row, { minHeight }]}>{content}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, { minHeight }, pressed && { backgroundColor: colors.bg2 }, disabled && { opacity: 0.5 }]}
    >
      {content}
    </Pressable>
  );
}

/** Titre de section (m-sec) avec lien optionnel à droite. */
export function Section({ title, action, onAction, right }: { title: string; action?: string; onAction?: () => void; right?: ReactNode }) {
  return (
    <View style={styles.sec}>
      <T v="secTitle" accessibilityRole="header">
        {title}
      </T>
      {action && onAction ? (
        <Pressable accessibilityRole="link" onPress={onAction} hitSlop={12}>
          <T style={styles.link}>{action}</T>
        </Pressable>
      ) : (
        right
      )}
    </View>
  );
}

/** Lien bleu roi (m-link). */
export function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} hitSlop={12}>
      <T style={styles.link}>{label}</T>
    </Pressable>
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
    <View style={{ width: size, height: size, borderRadius: round ? size / 2 : Math.round(size * 0.3), backgroundColor: t.bg, alignItems: "center", justifyContent: "center" }}>
      <Icon as={icon} size={Math.round(size * 0.45)} color={t.fg} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, borderRadius: 18, overflow: "hidden" },
  sep: { height: 1, backgroundColor: colors.line2 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 16 },
  grow: { flex: 1, gap: 1 },
  sec: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  link: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: colors.roi },
});
