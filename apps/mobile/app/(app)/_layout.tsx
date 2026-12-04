import { Redirect, Stack } from "expo-router";
import { useEffect } from "react";
import { pushWanted, registerPush } from "@/lib/push";
import { useMe } from "@/lib/session";
import { colors } from "@/theme";

/** Espace connecté : redirige vers la connexion sans session, enregistre l'appareil pour les notifications. */
export default function AppLayout() {
  const { ready, signedIn, me } = useMe();

  useEffect(() => {
    if (!me) return;
    void pushWanted().then((wanted) => {
      if (wanted) void registerPush({ ask: true }).catch(() => undefined);
    });
  }, [me?.user.id, me?.org.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (ready && !signedIn) return <Redirect href="/connexion" />;

  return (
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg }, animation: "slide_from_right" }}>
      {/* Écrans à onglets : simple fondu entre eux. */}
      {["accueil", "planning", "notes", "messages/index", "formateur/index", "formateur/notes", "tuteur/index", "tuteur/livret", "direction/index", "direction/validations", "profil"].map((name) => (
        <Stack.Screen key={name} name={name} options={{ animation: "fade" }} />
      ))}
      {/* Actions principales (bouton central) : ouverture par le bas. */}
      <Stack.Screen name="emargement" options={{ animation: "slide_from_bottom" }} />
      <Stack.Screen name="formateur/appel" options={{ animation: "slide_from_bottom" }} />
      <Stack.Screen name="boost" options={{ animation: "slide_from_bottom" }} />
      <Stack.Screen name="cyclone" options={{ animation: "slide_from_bottom" }} />
    </Stack>
  );
}
