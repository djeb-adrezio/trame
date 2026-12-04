import type { ReactNode } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import Animated from "react-native-reanimated";
import { useEntering, useLayoutTransition } from "@/lib/motion";

/**
 * Bloc qui apparaît en cascade (fondu + montée à ressort) dans un corps défilant,
 * et se replace à ressort quand la liste change. Pour les lignes sur mesure
 * qui ne passent pas par `Card` ou `List`.
 */
export function Appear({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const entering = useEntering();
  const layout = useLayoutTransition();
  return (
    <Animated.View entering={entering} layout={layout} style={style}>
      {children}
    </Animated.View>
  );
}
