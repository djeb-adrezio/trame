import AsyncStorage from "@react-native-async-storage/async-storage";
import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { Bell, CloudOff, Globe, Info, LogOut, RefreshCw, Server, Tornado } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Alert as RNAlert, Linking, View } from "react-native";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Switch } from "@/components/Controls";
import { Icon } from "@/components/Icon";
import { List, Row, Section } from "@/components/List";
import { PressableScale } from "@/components/Pressable";
import { Body, Header, HeaderBar, Screen } from "@/components/Screen";
import { TabBar, tabsFor } from "@/components/TabBar";
import { UpdatesRow } from "@/components/Updates";
import { T } from "@/components/Text";
import { API_URL } from "@/lib/config";
import { depuis } from "@/lib/format";
import { useQueue } from "@/lib/offline";
import { PUSH_PREF_KEY, registerPush, unregisterPush } from "@/lib/push";
import { useMe } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { colors, fonts } from "@/theme";

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

/** Profil (maquette Profil) : espace, notifications, hors ligne, déconnexion. */
export default function Profil() {
  const router = useRouter();
  const toast = useToast();
  const { me, logout } = useMe();
  const queue = useQueue();
  const [push, setPush] = useState(true);
  const [busy, setBusy] = useState(false);
  const inTabs = tabsFor(me?.area).some((t) => t.href === "/profil");

  useEffect(() => {
    void AsyncStorage.getItem(PUSH_PREF_KEY).then((v) => setPush(v !== "off"));
  }, []);

  async function togglePush(on: boolean) {
    setPush(on);
    await AsyncStorage.setItem(PUSH_PREF_KEY, on ? "on" : "off");
    if (!on) {
      await unregisterPush();
      toast({ title: "Notifications désactivées", text: "Vous ne recevrez plus d'alertes sur ce téléphone." });
      return;
    }
    const res = await registerPush({ ask: true });
    if (res === "ok") toast({ title: "Notifications activées", tone: "emeraude" });
    else if (res === "refuse") {
      setPush(false);
      await AsyncStorage.setItem(PUSH_PREF_KEY, "off");
      toast({ title: "Autorisation refusée", text: "Activez les notifications de trame dans les réglages du téléphone.", tone: "rouge", action: { label: "Réglages", onPress: () => void Linking.openSettings() } });
    } else toast({ title: "Notifications indisponibles", text: "Elles fonctionneront dans la version publiée de l'app.", tone: "roi" });
  }

  function confirmLogout() {
    const pending = queue.items.length;
    RNAlert.alert(
      "Se déconnecter ?",
      pending
        ? `${pending} envoi${pending > 1 ? "s" : ""} hors ligne n'${pending > 1 ? "ont" : "a"} pas encore été synchronisé${pending > 1 ? "s" : ""}. En vous déconnectant, ${pending > 1 ? "ils seront perdus" : "il sera perdu"}.`
        : "Les données gardées sur ce téléphone seront effacées.",
      [
        { text: "Annuler", style: "cancel" },
        {
          text: "Se déconnecter",
          style: "destructive",
          onPress: async () => {
            setBusy(true);
            await logout();
            setBusy(false);
            router.replace("/connexion");
          },
        },
      ],
    );
  }

  if (!me) return <Screen soft>{null}</Screen>;
  const detail = [me.roleLabel, me.learner?.formation?.title ?? (me.tutor ? me.tutor.companyName : null)].filter(Boolean).join(" · ");

  return (
    <Screen soft>
      {/* Onglet racine : grand titre iOS ; ouvert depuis un autre écran : barre avec retour. */}
      {inTabs ? <Header title="Profil" /> : <HeaderBar title="Profil" />}
      <Body gap={14}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Avatar initials={me.user.initials} size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3" style={{ fontSize: 17 }}>
              {me.user.name}
            </T>
            <T v="small" c="text3">
              {me.user.email}
            </T>
          </View>
        </View>

        <Card row gap={12} padding={14} onPress={me.memberships.length > 1 ? () => router.push("/espace") : undefined} accessibilityLabel={`Espace ${me.org.name}. Changer d'espace`}>
          <Avatar initials={initialsOf(me.org.name)} size={36} ink square />
          <View style={{ flex: 1 }}>
            <T v="small" w="semibold">
              {me.org.name}
              {me.org.city ? ` · ${me.org.city}` : ""}
            </T>
            <T v="xs" c="text4">
              {detail}
            </T>
          </View>
          {me.memberships.length > 1 ? <T style={{ fontFamily: fonts.semibold, fontSize: 13.5, color: colors.roi }}>Changer</T> : null}
        </Card>

        <View style={{ gap: 6 }}>
          <Section title="Notifications" />
          <List>
            <Row minHeight={54} left={<Icon as={Bell} size={18} c="text3" />} title={<T style={{ fontSize: 14, fontFamily: fonts.medium }}>Notifications de l'app</T>} subtitle="Absences, notes, messages, alertes cycloniques" right={<Switch value={push} onChange={(v) => void togglePush(v)} label="Notifications de l'app" />} />
            <Row minHeight={54} left={<Icon as={Tornado} size={18} c="text3" />} title={<T style={{ fontSize: 14, fontFamily: fonts.medium }}>Alertes cycloniques</T>} subtitle="État de l'alerte et consignes du centre" onPress={() => router.push("/cyclone")} />
          </List>
        </View>

        <View style={{ gap: 6 }}>
          <Section title="Hors ligne" />
          <List>
            <Row
              minHeight={54}
              left={<Icon as={queue.online ? RefreshCw : CloudOff} size={18} c="text3" />}
              title={<T style={{ fontSize: 14, fontFamily: fonts.medium }}>Synchronisation</T>}
              subtitle={queue.items.length ? `${queue.items.length} envoi${queue.items.length > 1 ? "s" : ""} en attente` : queue.lastSyncAt ? `Tout est synchronisé · ${depuis(new Date(queue.lastSyncAt))}` : "Tout est synchronisé"}
              onPress={() => router.push("/etats")}
            />
            <Row minHeight={54} left={<Icon as={CloudOff} size={18} c="text3" />} title={<T style={{ fontSize: 14, fontFamily: fonts.medium }}>Consultation sans réseau</T>} subtitle="Planning, notes et documents déjà ouverts restent lisibles" />
          </List>
        </View>

        <View style={{ gap: 6 }}>
          <Section title="Préférences" />
          <List>
            <Row minHeight={54} left={<Icon as={Globe} size={18} c="text3" />} title={<T style={{ fontSize: 14, fontFamily: fonts.medium }}>Langue</T>} right={<T v="small" c="text3">Français</T>} />
            <Row minHeight={54} left={<Icon as={Info} size={18} c="text3" />} title={<T style={{ fontSize: 14, fontFamily: fonts.medium }}>Fuseau horaire</T>} right={<T v="small" c="text3">La Réunion</T>} />
            <Row minHeight={54} left={<Icon as={Server} size={18} c="text3" />} title={<T style={{ fontSize: 14, fontFamily: fonts.medium }}>Version</T>} subtitle={API_URL.replace(/^https?:\/\//, "")} right={<T v="small" c="text3">{Constants.expoConfig?.version ?? "—"}</T>} />
            <UpdatesRow />
          </List>
        </View>

        <Button label="Se déconnecter" variant="dangerGhost" size="md" icon={LogOut} loading={busy} onPress={confirmLogout} />
        <PressableScale onPress={() => router.push("/catalogue")} accessibilityRole="link" scaleTo={0.95} style={({ pressed }) => ({ alignSelf: "center", padding: 8, minHeight: 44, justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
          <T v="xs" c="text4">
            Voir le catalogue des formations
          </T>
        </PressableScale>
      </Body>
      {inTabs ? <TabBar /> : null}
    </Screen>
  );
}
