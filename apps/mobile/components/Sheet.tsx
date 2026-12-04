import { useEffect, useState, type ReactNode } from "react";
import { Dimensions, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { GestureDetector, GestureHandlerRootView, usePanGesture } from "react-native-gesture-handler";
import Animated, { Extrapolation, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "@/lib/motion";
import { colors, motion, radius, shadow } from "@/theme";
import { T } from "./Text";

const OFFSCREEN = Dimensions.get("window").height;

/**
 * Feuille modale (m-sheet, bottom sheet iOS) : voile qui s'assombrit, montée à ressort,
 * glisser vers le bas depuis la poignée ou le titre pour fermer. Sans ressort
 * (fondu court) quand « Réduire les animations » est actif.
 */
export function Sheet({ visible, onClose, title, subtitle, children, footer }: { visible: boolean; onClose: () => void; title?: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(visible);
  const [height, setHeight] = useState(0);
  const y = useSharedValue(OFFSCREEN);

  if (visible && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return;
    if (visible) {
      if (!height) return;
      y.value = reduce ? withTiming(0, { duration: 180 }) : withSpring(0, motion.sheet);
      return;
    }
    const target = (height || OFFSCREEN) + 40;
    const done = (finished?: boolean) => {
      "worklet";
      if (finished) runOnJS(setMounted)(false);
    };
    y.value = reduce ? withTiming(target, { duration: 160 }, done) : withSpring(target, { ...motion.sheet, overshootClamping: true }, done);
  }, [visible, mounted, height, reduce, y]);

  // Réinitialise la position pour la prochaine ouverture.
  useEffect(() => {
    if (!mounted) {
      y.value = OFFSCREEN;
      setHeight(0);
    }
  }, [mounted, y]);

  const drag = usePanGesture({
    activeOffsetY: [-8, 8],
    onUpdate: (e) => {
      "worklet";
      // Vers le haut : légère résistance élastique ; vers le bas : suit le doigt.
      y.value = e.translationY < 0 ? e.translationY * 0.15 : e.translationY;
    },
    onDeactivate: (e) => {
      "worklet";
      const h = Math.max(height, 1);
      if (e.translationY > h * 0.28 || e.velocityY > 900) {
        runOnJS(onClose)();
      } else {
        y.value = withSpring(0, motion.sheet);
      }
    },
  });

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const scrimStyle = useAnimatedStyle(() => ({ opacity: interpolate(y.value, [0, Math.max(height, 1)], [1, 0], Extrapolation.CLAMP) }), [height]);

  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          <Animated.View style={[styles.scrim, scrimStyle]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer" />
          </Animated.View>
          <Animated.View
            onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
            style={[styles.sheet, shadow.sheet, { paddingBottom: Math.max(insets.bottom, 14) + 16 }, sheetStyle]}
            accessibilityViewIsModal
          >
            <GestureDetector gesture={drag}>
              <View style={styles.handleZone}>
                <View style={styles.grab} />
                {title ? (
                  <View style={{ gap: 2 }}>
                    <T v="h2" accessibilityRole="header">
                      {title}
                    </T>
                    {subtitle ? <T v="sub">{subtitle}</T> : null}
                  </View>
                ) : null}
              </View>
            </GestureDetector>
            <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 14 }} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
              {children}
            </ScrollView>
            {footer ? <View style={{ gap: 10 }}>{footer}</View> : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.scrim },
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: "90%",
    backgroundColor: colors.bg,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderCurve: "continuous",
    paddingTop: 8,
    paddingHorizontal: 20,
    gap: 14,
  },
  handleZone: { gap: 12, paddingBottom: 2 },
  grab: { width: 40, height: 5, borderRadius: 3, backgroundColor: colors.bg4, alignSelf: "center" },
});
