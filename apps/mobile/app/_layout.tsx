// Import graisse par graisse : seules les polices utilisées entrent dans l'app.
import { Inter_400Regular } from "@expo-google-fonts/inter/400Regular";
import { Inter_500Medium } from "@expo-google-fonts/inter/500Medium";
import { Inter_600SemiBold } from "@expo-google-fonts/inter/600SemiBold";
import { Inter_700Bold } from "@expo-google-fonts/inter/700Bold";
import { SpaceGrotesk_500Medium } from "@expo-google-fonts/space-grotesk/500Medium";
import { SpaceGrotesk_600SemiBold } from "@expo-google-fonts/space-grotesk/600SemiBold";
import { SpaceGrotesk_700Bold } from "@expo-google-fonts/space-grotesk/700Bold";
import { useFonts } from "expo-font";
import * as Notifications from "expo-notifications";
import { Stack, useRouter, type Href } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { UpdateBanner, UpdateRequired } from "@/components/Updates";
import { invalidate } from "@/lib/api";
import { mobileHref } from "@/lib/links";
import { startOfflineSync } from "@/lib/offline";
import { SessionProvider } from "@/lib/session";
import { ToastProvider } from "@/lib/toast";
import { UpdatesProvider } from "@/lib/updates";
import { colors } from "@/theme";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

/** Ouvre l'écran lié à une notification touchée (`data.href`, chemin interne de l'app). */
function useNotificationLinks() {
  const router = useRouter();
  useEffect(() => {
    const open = (n: Notifications.Notification | undefined) => {
      const data = n?.request.content.data as { href?: string } | undefined;
      invalidate("/notifications");
      const href = mobileHref({ href: data?.href ?? null, kind: "info", title: n?.request.content.title ?? "" });
      if (href) router.push(href as Href);
    };
    void Notifications.getLastNotificationResponseAsync()
      .then((r) => r && open(r.notification))
      .catch(() => undefined);
    const sub = Notifications.addNotificationResponseReceivedListener((r) => open(r.notification));
    const received = Notifications.addNotificationReceivedListener(() => {
      invalidate("/notifications");
      invalidate("/me");
    });
    return () => {
      sub.remove();
      received.remove();
    };
  }, [router]);
}

function Root() {
  useNotificationLinks();
  useEffect(() => startOfflineSync(), []);
  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: "slide_from_right" }}>
      <Stack.Screen name="index" options={{ animation: "none" }} />
      <Stack.Screen name="connexion" options={{ animation: "fade" }} />
      <Stack.Screen name="(app)" options={{ animation: "fade" }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
    SpaceGrotesk_500Medium,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
  });

  useEffect(() => {
    if (loaded || error) void SplashScreen.hideAsync().catch(() => undefined);
  }, [loaded, error]);

  // Polices indisponibles : on affiche quand même l'app (polices système).
  if (!loaded && !error) return null;

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <SessionProvider>
          <ToastProvider>
            <UpdatesProvider>
              <StatusBar style="dark" />
              <Root />
              {/* Mises à jour OTA : bandeau « Mise à jour prête » et garde-fou de version du binaire. */}
              <UpdateBanner />
              <UpdateRequired />
            </UpdatesProvider>
          </ToastProvider>
        </SessionProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
