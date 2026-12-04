/**
 * Notifications push (expo-notifications) : autorisation, jeton Expo,
 * enregistrement auprès de l'API (`/api/v1/push-token`).
 * Le jeton Expo exige un identifiant de projet EAS (`extra.eas.projectId`) :
 * sans lui (développement local), l'enregistrement est simplement ignoré.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { api } from "./api";
import { colors } from "@/theme";

const TOKEN_KEY = "trame.push.token";
export const PUSH_PREF_KEY = "trame.pref.push";

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }),
});

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

export async function pushWanted(): Promise<boolean> {
  return (await AsyncStorage.getItem(PUSH_PREF_KEY)) !== "off";
}

/** Demande l'autorisation et enregistre l'appareil. Renvoie le statut pour l'interface. */
export async function registerPush(opts: { ask?: boolean } = {}): Promise<"ok" | "refuse" | "indisponible"> {
  if (Platform.OS === "web") return "indisponible";
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Notifications trame",
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: colors.mauve,
    }).catch(() => undefined);
  }
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== "granted" && opts.ask !== false) status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== "granted") return "refuse";
  const id = projectId();
  if (!id) return "indisponible";
  try {
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
    await api("/push-token", { body: { token, platform: Platform.OS === "ios" ? "ios" : "android" } });
    await AsyncStorage.setItem(TOKEN_KEY, token);
    return "ok";
  } catch {
    return "indisponible";
  }
}

export async function unregisterPush() {
  const token = await AsyncStorage.getItem(TOKEN_KEY);
  if (!token) return;
  await api("/push-token", { method: "DELETE", body: { token } }).catch(() => undefined);
  await AsyncStorage.removeItem(TOKEN_KEY);
}
