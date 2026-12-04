import { Redirect, type Href } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { LogoMark } from "@/components/Brand";
import { ErrorState } from "@/components/Feedback";
import { Button } from "@/components/Button";
import { homeFor, useMe } from "@/lib/session";
import { colors } from "@/theme";

/** Aiguillage au lancement : connexion, choix de l'espace ou accueil selon le rôle. */
export default function Index() {
  const { ready, signedIn, me, meError, refreshMe, logout } = useMe();

  if (ready && !signedIn) return <Redirect href="/connexion" />;
  if (me) return <Redirect href={homeFor(me.area) as Href} />;

  if (meError && !meError.offline) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12, backgroundColor: colors.bg }}>
        <ErrorState error={meError} title="Impossible d'ouvrir votre espace" onRetry={() => void refreshMe()} />
        <Button label="Se déconnecter" variant="ghost" onPress={() => void logout()} />
      </View>
    );
  }
  if (meError?.offline) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 12, backgroundColor: colors.bg }}>
        <ErrorState error={meError} title="Vous êtes hors ligne" onRetry={() => void refreshMe()} />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 18, backgroundColor: colors.bg }}>
      <LogoMark size={56} />
      <ActivityIndicator color={colors.text4} />
    </View>
  );
}
