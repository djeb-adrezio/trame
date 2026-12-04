import { AlertTriangle, CheckCircle2, CircleAlert, Info, RefreshCw, WifiOff, Zap } from "lucide-react-native";
import { useEffect, useRef, type ReactNode } from "react";
import { Animated, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import type { ApiError, ApiState } from "@/lib/api";
import { depuis } from "@/lib/format";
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

/** Bandeau d'alerte (alert) : titre en couleur, texte, action optionnelle. */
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
  return (
    <View style={[styles.alert, { backgroundColor: t.bg, borderColor: t.border }, style]} accessibilityRole={tone === "rouge" ? "alert" : undefined}>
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
    </View>
  );
}

/** État vide (empty) : icône, titre, texte, action. */
export function Empty({ icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <View style={styles.empty}>
      <Icon as={icon} size={28} c="text4" />
      <T v="h3" center>
        {title}
      </T>
      {text ? (
        <T v="small" c="text3" center>
          {text}
        </T>
      ) : null}
      {action ? <View style={{ marginTop: 6 }}>{action}</View> : null}
    </View>
  );
}

/** Squelette de chargement : lignes grises qui pulsent doucement. */
export function Skeleton({ rows = 3, card = true }: { rows?: number; card?: boolean }) {
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.55, duration: 650, useNativeDriver: true }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [pulse]);
  return (
    <Animated.View style={[card && styles.skelCard, { opacity: pulse, gap: 14 }]} accessible accessibilityLabel="Chargement en cours" accessibilityRole="progressbar">
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: colors.bg3 }} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ height: 10, width: `${70 - (i % 2) * 10}%`, borderRadius: 5, backgroundColor: colors.bg3 }} />
            <View style={{ height: 10, width: `${45 - (i % 2) * 10}%`, borderRadius: 5, backgroundColor: colors.bg3 }} />
          </View>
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

/** Bandeau noir hors ligne (m-offline), avec le nombre d'actions en attente. */
export function OfflineBanner({ always }: { always?: boolean }) {
  const q = useQueue();
  const pending = q.items.length;
  if (q.online && !always && !q.syncing) return null;
  if (q.online && q.syncing) {
    return (
      <View style={[styles.offline, { backgroundColor: colors.roiTint }]} accessibilityLiveRegion="polite">
        <Icon as={RefreshCw} size={18} c="roi" />
        <T style={{ flex: 1, color: colors.roi, fontFamily: fonts.semibold, fontSize: 13 }}>Synchronisation… {pending > 0 ? `${pending} en attente` : ""}</T>
      </View>
    );
  }
  if (q.online) return null;
  return (
    <View style={styles.offline} accessibilityLiveRegion="polite">
      <Icon as={WifiOff} size={18} color="#FAFAFA" />
      <T style={{ flex: 1, color: "#FAFAFA", fontSize: 13 }}>
        Hors ligne{pending ? ` · ${pending} action${pending > 1 ? "s" : ""} en attente` : " · données enregistrées sur l'appareil"}
      </T>
    </View>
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
 * puis le contenu une fois les données disponibles.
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
  alert: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 10 },
  empty: { alignItems: "center", gap: 6, paddingVertical: 28, paddingHorizontal: 20, borderRadius: 18, borderWidth: 1, borderColor: colors.line, borderStyle: "dashed", backgroundColor: colors.bg },
  skelCard: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, borderRadius: 18, padding: 14 },
  offline: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 14, backgroundColor: colors.ink },
  stale: { flexDirection: "row", alignItems: "center", gap: 6 },
});
