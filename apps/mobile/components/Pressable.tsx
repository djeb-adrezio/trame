import { useState, type ComponentProps } from "react";
import { Pressable, type GestureResponderEvent, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from "react-native-reanimated";
import { haptic as play, type HapticKind } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { motion } from "@/theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type AnimatedExtras = Pick<ComponentProps<typeof AnimatedPressable>, "entering" | "exiting" | "layout">;

export type PressableScaleProps = Omit<PressableProps, "style"> &
  AnimatedExtras & {
    style?: StyleProp<ViewStyle> | ((state: { pressed: boolean }) => StyleProp<ViewStyle>);
    /** Échelle à l'appui (0,97 par défaut) ; `false` pour ne pas réduire (cellules de liste). */
    scaleTo?: number | false;
    /** Retour haptique déclenché à l'action (`onPress`). */
    haptic?: HapticKind | false;
  };

/**
 * Zone tactile commune : réduction à ressort à l'appui (0,97), retour haptique léger
 * optionnel, état `pressed` disponible pour le style comme avec `Pressable`.
 * Sans réduction quand « Réduire les animations » est actif.
 */
export function PressableScale({ style, scaleTo = motion.pressScale, haptic, onPressIn, onPressOut, onPress, disabled, accessibilityRole, ...rest }: PressableScaleProps) {
  const reduce = useReducedMotion();
  const [pressed, setPressed] = useState(false);
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const shrink = scaleTo !== false && !reduce;

  const resolved = typeof style === "function" ? style({ pressed }) : style;

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole ?? (onPress ? "button" : undefined)}
      disabled={disabled}
      onPressIn={(e: GestureResponderEvent) => {
        setPressed(true);
        if (shrink) scale.value = withSpring(scaleTo, motion.snappy);
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        setPressed(false);
        if (shrink) scale.value = withSpring(1, motion.snappy);
        onPressOut?.(e);
      }}
      onPress={
        onPress
          ? (e: GestureResponderEvent) => {
              play.play(haptic);
              onPress(e);
            }
          : undefined
      }
      {...rest}
      style={shrink ? [resolved, animated] : resolved}
    />
  );
}
