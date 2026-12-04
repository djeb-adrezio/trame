import { Check, CloudOff, RefreshCw, Trash2, Wifi } from "lucide-react-native";
import { useState } from "react";
import { Alert as RNAlert, View } from "react-native";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Progress } from "@/components/Controls";
import { Alert, Empty, OfflineBanner } from "@/components/Feedback";
import { Icon } from "@/components/Icon";
import { IconBox, List, Row, Section } from "@/components/List";
import { Body, HeaderBar, Screen } from "@/components/Screen";
import { T } from "@/components/Text";
import { dateHeure, depuis, pluriel } from "@/lib/format";
import { clearFailed, flush, useQueue } from "@/lib/offline";
import { useToast } from "@/lib/toast";
import { colors, fonts } from "@/theme";

/**
 * Synchronisation (maquette EtatsToasts, colonne « Réseau & synchronisation ») :
 * état du réseau, envois en attente (émargements, appels), envois refusés.
 */
export default function Etats() {
  const toast = useToast();
  const q = useQueue();
  const [busy, setBusy] = useState(false);
  const total = q.items.length;

  async function sync() {
    setBusy(true);
    const res = await flush();
    setBusy(false);
    if (res.sent && !res.failed) toast({ title: "Tout est synchronisé", text: pluriel(res.sent, "envoi transmis", "envois transmis"), tone: "emeraude" });
    else if (res.failed) toast({ title: "Certains envois ont été refusés", text: "Consultez le détail ci-dessous.", tone: "rouge" });
    else if (!q.online) toast({ title: "Toujours hors ligne", text: "Les envois partiront dès le retour du réseau.", tone: "roi" });
  }

  return (
    <Screen soft>
      <HeaderBar title="Synchronisation" />
      <Body gap={14}>
        <OfflineBanner always />
        {q.online && !q.syncing ? (
          <Card row gap={10} padding={14}>
            <IconBox icon={total ? Wifi : Check} tone={total ? "roi" : "emeraude"} size={28} round />
            <View style={{ flex: 1 }}>
              <T v="small" w="semibold">
                {total ? "En ligne" : "Tout est synchronisé"}
              </T>
              <T v="xs" c="text3">
                {q.lastSyncAt ? `Dernière synchronisation ${depuis(new Date(q.lastSyncAt))}` : "Aucune synchronisation nécessaire pour l'instant"}
              </T>
            </View>
          </Card>
        ) : null}

        {q.syncing ? (
          <Card padding={14} gap={8}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon as={RefreshCw} size={15} c="roi" />
                <T v="small" style={{ color: colors.roi, fontFamily: fonts.semibold }}>
                  Synchronisation…
                </T>
              </View>
              <T v="xs" c="text4" num>
                {Math.round(q.progress * 100)} %
              </T>
            </View>
            <Progress value={q.progress} tone="roi" />
          </Card>
        ) : null}

        <View style={{ gap: 8 }}>
          <Section title="En attente d'envoi" />
          {total ? (
            <List>
              {q.items.map((i) => (
                <Row
                  key={i.id}
                  title={i.label}
                  subtitle={`Enregistré le ${dateHeure(i.createdAt)}${i.attempts ? ` · ${pluriel(i.attempts, "essai", "essais")}` : ""}${i.lastError ? ` · ${i.lastError}` : ""}`}
                  left={<IconBox icon={CloudOff} size={34} />}
                  right={<Badge label={i.body.mode === "appel" ? "Appel" : i.body.mode === "qr" ? "QR code" : "Signature"} tone="outline" />}
                />
              ))}
            </List>
          ) : (
            <Empty icon={Check} title="Rien en attente" text="Les émargements et appels faits sans réseau apparaissent ici jusqu'à leur envoi." />
          )}
          {total ? <Button label="Synchroniser maintenant" variant="primary" size="md" icon={RefreshCw} loading={busy || q.syncing} disabled={!q.online} onPress={() => void sync()} /> : null}
        </View>

        {q.failed.length ? (
          <View style={{ gap: 8 }}>
            <Section title="Envois refusés" />
            <Alert tone="rouge" title={pluriel(q.failed.length, "envoi refusé par le serveur", "envois refusés par le serveur")}>
              Ces envois n'ont pas pu être enregistrés (cours clos, délai dépassé…). Prévenez votre formateur ou le centre.
            </Alert>
            <List>
              {q.failed.map((i) => (
                <Row key={i.id} title={i.label} subtitle={i.lastError ?? "Refusé"} right={<Badge label="Refusé" tone="rouge" />} />
              ))}
            </List>
            <Button
              label="Effacer la liste"
              variant="dangerGhost"
              size="sm"
              icon={Trash2}
              onPress={() =>
                RNAlert.alert("Effacer les envois refusés ?", "Ils ne seront plus affichés sur ce téléphone.", [
                  { text: "Annuler", style: "cancel" },
                  { text: "Effacer", style: "destructive", onPress: () => void clearFailed() },
                ])
              }
            />
          </View>
        ) : null}

        <T v="xs" c="text4">
          Sans réseau, trame garde vos émargements et l'appel sur le téléphone (jusqu'à 7 jours), puis les envoie automatiquement dès que la connexion revient.
        </T>
      </Body>
    </Screen>
  );
}
