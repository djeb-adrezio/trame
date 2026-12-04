/**
 * Toasts (retours d'action) : sombre (succès courant), émeraude, Boost (mauve),
 * information (bleu roi), erreur (rouge), avec action optionnelle (« Annuler », « Réessayer »).
 */
import { AlertTriangle, Check, Info, Zap } from "lucide-react-native";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type LucideIcon } from "@/components/Icon";
import { T } from "@/components/Text";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { colors, fonts, shadow } from "@/theme";

export type ToastTone = "dark" | "emeraude" | "mauve" | "roi" | "rouge";

export type ToastInput = {
  title: string;
  text?: string;
  tone?: ToastTone;
  action?: { label: string; onPress: () => void };
  /** Durée d'affichage (ms). */
  duration?: number;
  /** Appelé à la fermeture si l'action n'a pas été choisie (annulation différée). */
  onDismiss?: () => void;
};

type ToastState = ToastInput & { id: number };

const ToastContext = createContext<{ show: (t: ToastInput) => void; hide: () => void } | null>(null);

const TONES: Record<ToastTone, { icon: LucideIcon; bg: string; border: string; icBg: string; icFg: string; title: string; text: string }> = {
  dark: { icon: Check, bg: colors.ink, border: colors.ink, icBg: "#FAFAFA", icFg: colors.ink, title: "#FFFFFF", text: colors.inkMuted },
  emeraude: { icon: Check, bg: colors.bg, border: colors.emeraudeLine, icBg: colors.emeraudeTint, icFg: colors.emeraude, title: colors.emeraudeInk, text: colors.text3 },
  mauve: { icon: Zap, bg: colors.bg, border: colors.mauveLine, icBg: colors.mauveTint, icFg: colors.mauve, title: colors.text, text: colors.text3 },
  roi: { icon: Info, bg: colors.bg, border: colors.roiLine, icBg: colors.roiTint, icFg: colors.roi, title: colors.text, text: colors.text3 },
  rouge: { icon: AlertTriangle, bg: colors.bg, border: colors.rougeLine, icBg: colors.rougeTint, icFg: colors.rouge, title: colors.rougeInk, text: colors.text3 },
};

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const anim = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const current = useRef<ToastState | null>(null);
  /** Toasts déjà réglés (action choisie ou fermeture) : `onDismiss` n'est appelé qu'une fois. */
  const settled = useRef(new Set<number>());
  const insets = useSafeAreaInsets();
  /** « Réduire les animations » : simple fondu, sans glissement à ressort. */
  const reduce = useReducedMotion();

  const settle = useCallback((t: ToastState | null, acted: boolean) => {
    if (!t || settled.current.has(t.id)) return;
    settled.current.add(t.id);
    if (!acted) t.onDismiss?.();
  }, []);

  const close = useCallback(
    (t: ToastState | null, acted = false) => {
      if (timer.current) clearTimeout(timer.current);
      settle(t, acted);
      Animated.timing(anim, { toValue: 0, duration: 180, useNativeDriver: true }).start(() => {
        if (current.current?.id === t?.id) {
          current.current = null;
          setToast(null);
        }
      });
    },
    [anim, settle],
  );

  const show = useCallback(
    (t: ToastInput) => {
      if (timer.current) clearTimeout(timer.current);
      settle(current.current, false);
      const next = { ...t, id: Date.now() + Math.random() };
      current.current = next;
      setToast(next);
      const tone = t.tone ?? "dark";
      if (tone === "rouge") haptic.error();
      else if (tone === "dark" || tone === "emeraude") haptic.success();
      else haptic.light();
      anim.setValue(0);
      if (reduce) Animated.timing(anim, { toValue: 1, duration: 150, useNativeDriver: true }).start();
      else Animated.spring(anim, { toValue: 1, useNativeDriver: true, damping: 16, stiffness: 220, mass: 0.9 }).start();
    },
    [anim, settle, reduce],
  );

  useEffect(() => {
    if (!toast) return;
    timer.current = setTimeout(() => close(toast), toast.duration ?? (toast.action ? 5000 : 3200));
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [toast, close]);

  const value = useMemo(() => ({ show, hide: () => close(toast) }), [show, close, toast]);
  const t = toast ? TONES[toast.tone ?? "dark"] : null;

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast && t ? (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.wrap,
            { top: insets.top + 8, opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [reduce ? 0 : -20, 0] }) }] },
          ]}
        >
          <View style={[styles.toast, shadow.toast, { backgroundColor: t.bg, borderColor: t.border }]} accessibilityRole="alert" accessibilityLiveRegion="polite">
            <View style={[styles.ic, { backgroundColor: t.icBg }]}>
              <Icon as={t.icon} size={15} color={t.icFg} strokeWidth={toast.tone === "dark" || !toast.tone ? 2.6 : 2} />
            </View>
            <Pressable style={{ flex: 1 }} onPress={() => close(toast)} accessibilityRole="button" accessibilityLabel={`${toast.title}. ${toast.text ?? ""}. Fermer`}>
              <T style={{ fontFamily: fonts.semibold, fontSize: 13.5, color: t.title }}>{toast.title}</T>
              {toast.text ? <T style={{ fontSize: 12.5, lineHeight: 17, color: t.text }}>{toast.text}</T> : null}
            </Pressable>
            {toast.action ? (
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  toast.action?.onPress();
                  close(toast, true);
                }}
                style={({ pressed }) => [
                  styles.action,
                  toast.tone === "mauve" ? { backgroundColor: colors.mauveTint, borderColor: colors.mauveLine } : toast.tone === "dark" || !toast.tone ? { backgroundColor: "transparent", borderColor: colors.inkBorder } : null,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <T style={{ fontFamily: fonts.semibold, fontSize: 13, color: toast.tone === "mauve" ? colors.mauve : toast.tone === "dark" || !toast.tone ? "#FAFAFA" : colors.text }}>{toast.action.label}</T>
              </Pressable>
            ) : null}
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast doit être utilisé dans <ToastProvider>.");
  return ctx.show;
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 16, right: 16 },
  toast: { flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14 },
  ic: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  action: { minHeight: 40, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, alignItems: "center", justifyContent: "center" },
});
