import { AlertTriangle, CheckCircle2, CircleAlert, Info, RefreshCw, WifiOff, Zap } from "lucide-react-native";
import { useEffect, type ReactNode } from "react";
import { StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import Animated, { cancelAnimation, FadeIn, FadeOut, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from "react-native-reanimated";
import type { ApiError, ApiState } from "@/lib/api";
import { depuis } from "@/lib/format";
import { useEntering, useLayoutTransition, useReducedMotion } from "@/lib/motion";
import { useQueue } from "@/lib/offline";
import { colors, fonts } from "@/theme";
import { Button } from "./Button";
import { Icon, type LucideIcon } from "./Icon";
import { T } from "./Text";

export type AlertTone = "rouge" | "roi" | "mauve" | "emeraude" | "neutral";

const ALERT: Record<AlertTone, { bg: string; border: string; fg: string; icon: LucideIcon }> = {
  rouge: { bg: colors.rougeTint, border: colors.rougeLine, fg: colors.rougeInk, icon: AlertTriangle },
  roi: { bg: colors.roiTint, border: colors.roiLine, fg: colors.roi, icon: Info },
  mauve: { bg: colors.mauveTint, border: colors.mauveLine, fg: colors.mauve, icon: Zap },
  emeraude: { bg: colors.emeraudeTint, border: colors.emeraudeLine, fg: colors.emeraudeInk, icon: CheckCircle2 },
  neutral: { bg: colors.bg3, border: colors.line, fg: colors.text2, icon: Info },
};

const fadeIn = FadeIn.duration(220).reduceMotion(ReduceMotion.System);
const fadeOut = FadeOut.duration(160).reduceMotion(ReduceMotion.System);

/** Bandeau d'alerte (alert) : titre en couleur, texte, action optionnelle ; apparition en cascade. */
export function Alert({
  tone = "roi",
  title,
  children,
  icon,
  action,
  style,
}: {
  tone?: AlertTone;
  title?: string;
  children?: ReactNode;
  icon?: LucideIcon | null;
  action?: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const t = ALERT[tone];
  const I = icon === null ? null : (icon ?? t.icon);
  const entering = useEntering();
  const layout = useLayoutTransition();
  return (
    <Animated.View entering={entering} layout={layout} style={[styles.alert, { backgroundColor: t.bg, borderColor: t.border }, style]} accessibilityRole={tone === "rouge" ? "alert" : undefined}>
      <View style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
        {I ? (
          <View style={{ paddingTop: 1 }}>
            <Icon as={I} size={18} color={t.fg} />
          </View>
        ) : null}
        <View style={{ flex: 1, gap: 2 }}>
          {title ? <T style={{ fontFamily: fonts.semibold, fontSize: 13.5, lineHeight: 19, color: t.fg }}>{title}</T> : null}
          {typeof children === "string" ? (
            <T v="small" c="text2">
              {children}
            </T>
          ) : (
            children
          )}
        </View>
      </View>
      {action ? <View style={{ alignSelf: "flex-start", marginLeft: I ? 28 : 0 }}>{action}</View> : null}
    </Animated.View>
  );
}

/** État vide (empty) : icône, titre, texte, action. */
export function Empty({ icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  const entering = useEntering();
  return (
    <Animated.View entering={entering} style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Icon as={icon} size={26} c="text4" />
      </View>
      <T v="h3" center accessibilityRole="header">
        {title}
      </T>
      {text ? (
        <T v="small" c="text3" center>
          {text}
        </T>
      ) : null}
      {action ? <View style={{ marginTop: 6 }}>{action}</View> : null}
    </Animated.View>
  );
}

/** Pulsation douce partagée par les squelettes (immobile si « Réduire les animations »). */
function usePulse() {
  const reduce = useReducedMotion();
  const o = useSharedValue(0.6);
  useEffect(() => {
    if (reduce) {
      o.value = 0.75;
      return;
    }
    o.value = withRepeat(withTiming(1, { duration: 750 }), -1, true);
    return () => cancelAnimation(o);
  }, [reduce, o]);
  return useAnimatedStyle(() => ({ opacity: o.value }));
}

/** Bloc gris d'un squelette (forme libre : ligne de texte, vignette, carte). */
export function SkeletonBlock({ width = "100%", height = 12, radius = 6, style }: { width?: DimensionValue; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const pulse = usePulse();
  return <Animated.View style={[{ width, height, borderRadius: radius, backgroundColor: colors.bg3 }, pulse, style]} />;
}

/** Squelette de chargement : lignes grises qui pulsent doucement (liste groupée par défaut). */
export function Skeleton({ rows = 3, card = true }: { rows?: number; card?: boolean }) {
  const pulse = usePulse();
  return (
    <Animated.View entering={fadeIn} style={[card && styles.skelCard, { gap: 0 }]} accessible accessibilityLabel="Chargement en cours" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i}>
          <Animated.View style={[styles.skelRow, card && { paddingHorizontal: 14 }, pulse]}>
            <View style={{ width: 40, height: 40, borderRadius: 12, borderCurve: "continuous", backgroundColor: colors.bg3 }} />
            <View style={{ flex: 1, gap: 7 }}>
              <View style={{ height: 11, width: `${72 - (i % 3) * 12}%`, borderRadius: 6, backgroundColor: colors.bg3 }} />
              <View style={{ height: 9, width: `${46 - (i % 2) * 12}%`, borderRadius: 5, backgroundColor: colors.bg3 }} />
            </View>
          </Animated.View>
          {card && i < rows - 1 ? <View style={styles.skelSep} /> : null}
        </View>
      ))}
    </Animated.View>
  );
}

/** Erreur de chargement (alert rouge + Réessayer). */
export function ErrorState({ error, title = "Chargement impossible", onRetry }: { error: ApiError | null; title?: string; onRetry?: () => void }) {
  return (
    <Alert tone="rouge" title={title} icon={error?.offline ? WifiOff : CircleAlert} action={onRetry ? <Button label="Réessayer" size="sm" variant="secondary" icon={RefreshCw} onPress={onRetry} /> : undefined}>
      {error?.message ?? "Le serveur ne répond pas."}
    </Alert>
  );
}

/** Bandeau noir hors ligne (m-offline), avec le nombre d'actions en attente ; apparaît et disparaît en fondu. */
export function OfflineBanner({ always }: { always?: boolean }) {
  const q = useQueue();
  const pending = q.items.length;
  if (q.online && !always && !q.syncing) return null;
  if (q.online && q.syncing) {
    return (
      <Animated.View entering={fadeIn} exiting={fadeOut} style={[styles.offline, { backgroundColor: colors.roiTint }]} accessibilityLiveRegion="polite">
        <Icon as={RefreshCw} size={18} c="roi" />
        <T style={{ flex: 1, color: colors.roi, fontFamily: fonts.semibold, fontSize: 13 }}>Synchronisation… {pending > 0 ? `${pending} en attente` : ""}</T>
      </Animated.View>
    );
  }
  if (q.online) return null;
  return (
    <Animated.View entering={fadeIn} exiting={fadeOut} style={styles.offline} accessibilityLiveRegion="polite">
      <Icon as={WifiOff} size={18} color="#FAFAFA" />
      <T style={{ flex: 1, color: "#FAFAFA", fontSize: 13 }}>
        Hors ligne{pending ? ` · ${pending} action${pending > 1 ? "s" : ""} en attente` : " · données enregistrées sur l'appareil"}
      </T>
    </Animated.View>
  );
}

/** Mention discrète quand l'écran affiche des données gardées sur l'appareil. */
export function StaleNote({ savedAt }: { savedAt: number | null }) {
  if (!savedAt) return null;
  return (
    <View style={styles.stale}>
      <Icon as={WifiOff} size={14} c="text4" />
      <T v="xs" c="text4">
        Données hors ligne · mises à jour {depuis(new Date(savedAt)).toLowerCase()}
      </T>
    </View>
  );
}

/**
 * Enveloppe de chargement standard : squelette, erreur, bandeau hors ligne,
 * puis le contenu une fois les données disponibles (qui apparaît en cascade).
 */
export function Loader<T>({ state, children, rows = 3, empty, errorTitle }: { state: ApiState<T>; children: (data: T) => ReactNode; rows?: number; empty?: (data: T) => ReactNode | null; errorTitle?: string }) {
  if (state.data === undefined) {
    if (state.error) return <ErrorState error={state.error} title={errorTitle} onRetry={() => void state.reload()} />;
    return <Skeleton rows={rows} />;
  }
  const emptyNode = empty?.(state.data);
  return (
    <>
      {state.stale ? <StaleNote savedAt={state.savedAt} /> : null}
      {emptyNode ?? children(state.data)}
    </>
  );
}

const styles = StyleSheet.create({
  alert: { borderWidth: 1, borderRadius: 14, borderCurve: "continuous", padding: 14, gap: 10 },
  empty: { alignItems: "center", gap: 6, paddingVertical: 28, paddingHorizontal: 20, borderRadius: 18, borderCurve: "continuous", borderWidth: 1, borderColor: colors.line, borderStyle: "dashed", backgroundColor: colors.bg },
  emptyIcon: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.bg3, alignItems: "center", justifyContent: "center", marginBottom: 4 },
  skelCard: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, borderRadius: 18, borderCurve: "continuous", overflow: "hidden" },
  skelRow: { flexDirection: "row", gap: 12, alignItems: "center", paddingVertical: 12 },
  skelSep: { height: StyleSheet.hairlineWidth, marginLeft: 66, backgroundColor: colors.line },
  offline: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, borderCurve: "continuous", backgroundColor: colors.ink },
  stale: { flexDirection: "row", alignItems: "center", gap: 6 },
});
