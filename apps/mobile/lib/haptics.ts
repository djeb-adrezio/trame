/**
 * Retours haptiques centralisés (expo-haptics), sans effet sur le web.
 * - `selection` : changement de valeur (onglet, contrôle segmenté, interrupteur) ;
 * - `light` / `medium` : appui sur une action ;
 * - `success` / `warning` / `error` : résultat d'une action.
 * Les erreurs de l'API (appareil sans moteur haptique) sont ignorées.
 */
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

const enabled = Platform.OS === "ios" || Platform.OS === "android";

const swallow = () => undefined;

export type HapticKind = "selection" | "light" | "medium" | "heavy" | "success" | "warning" | "error";

export const haptic = {
  selection() {
    if (enabled) void Haptics.selectionAsync().catch(swallow);
  },
  light() {
    if (enabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(swallow);
  },
  medium() {
    if (enabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(swallow);
  },
  heavy() {
    if (enabled) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(swallow);
  },
  success() {
    if (enabled) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(swallow);
  },
  warning() {
    if (enabled) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(swallow);
  },
  error() {
    if (enabled) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(swallow);
  },
  /** Déclenche le retour demandé (`false` ou `undefined` : aucun). */
  play(kind: HapticKind | false | undefined) {
    if (kind) haptic[kind]();
  },
};
