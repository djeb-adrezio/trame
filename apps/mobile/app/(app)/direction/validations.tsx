import { AlertTriangle, CheckCircle2, FileSignature, FileText, Zap } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import type { ValidationItem, ValidationsResponse } from "@api/types";
import { Badge, type BadgeTone } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { HScroll, Pill } from "@/components/Controls";
import { Empty, Loader, OfflineBanner } from "@/components/Feedback";
import { Icon } from "@/components/Icon";
import { IconBox } from "@/components/List";
import { Body, Header, Screen } from "@/components/Screen";
import { TabBar } from "@/components/TabBar";
import { T } from "@/components/Text";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { depuis, pluriel } from "@/lib/format";
import { useToast } from "@/lib/toast";
import { colors } from "@/theme";

type Kind = ValidationItem["kind"];

const KIND: Record<Kind, { label: string; badge: BadgeTone; icon: typeof FileText; tone: "rouge" | "roi" | "neutral"; yes: string; no: string; done: string; undone: string }> = {
  absence: { label: "Absence", badge: "rouge", icon: AlertTriangle, tone: "rouge", yes: "Valider", no: "Refuser", done: "Justificatif validé", undone: "Justificatif refusé" },
  contrat: { label: "Contrat", badge: "roi", icon: FileSignature, tone: "roi", yes: "Déposer", no: "Corriger", done: "Contrat marqué comme déposé", undone: "Contrat renvoyé en correction" },
  document: { label: "Document", badge: "outline", icon: FileText, tone: "neutral", yes: "Signer", no: "Refuser", done: "Document signé", undone: "Document refusé" },
};

/** Validations de l'équipe (maquette DirectionValidations) : action différée avec « Annuler ». */
export default function DirectionValidations() {
  const toast = useToast();
  const state = useApi<ValidationsResponse>("/direction/validations");
  const [filter, setFilter] = useState<"all" | Kind>("all");
  const [hidden, setHidden] = useState<string[]>([]);

  function decide(it: ValidationItem, decision: "accept" | "reject") {
    const k = KIND[it.kind];
    setHidden((h) => [...h, it.id]);
    // L'envoi part à la fermeture du toast : « Annuler » le remet dans la liste sans rien envoyer.
    toast({
      title: decision === "accept" ? k.done : k.undone,
      text: it.who,
      tone: "dark",
      action: { label: "Annuler", onPress: () => setHidden((h) => h.filter((x) => x !== it.id)) },
      onDismiss: () => {
        void api("/direction/validations", { body: { kind: it.kind, id: it.id, decision } })
          .then(() => {
            state.mutate((p) => (p ? { items: p.items.filter((x) => x.id !== it.id) } : p));
            invalidate("/direction/kpi");
          })
          .catch((e: unknown) => {
            setHidden((h) => h.filter((x) => x !== it.id));
            toast({ title: "Action non enregistrée", text: e instanceof ApiError ? e.message : undefined, tone: "rouge" });
          });
      },
    });
  }

  const items = (state.data?.items ?? []).filter((i) => !hidden.includes(i.id));
  const count = (k: Kind) => items.filter((i) => i.kind === k).length;
  const shown = items.filter((i) => filter === "all" || i.kind === filter);

  return (
    <Screen soft>
      <Header
        overline={state.data ? (items.length ? `${items.length} en attente` : "Tout est à jour") : " "}
        title="À valider"
        accessory={
          <HScroll>
            <Pill label="Tout" on={filter === "all"} onPress={() => setFilter("all")} />
            <Pill label="Absences" on={filter === "absence"} onPress={() => setFilter("absence")} count={count("absence") || undefined} />
            <Pill label="Contrats" on={filter === "contrat"} onPress={() => setFilter("contrat")} count={count("contrat") || undefined} />
            <Pill label="Documents" on={filter === "document"} onPress={() => setFilter("document")} count={count("document") || undefined} />
          </HScroll>
        }
      />
      <Body gap={12} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
        <OfflineBanner />
        <Loader state={state} rows={3}>
          {() =>
            shown.length ? (
              <>
                {shown.map((it) => {
                  const k = KIND[it.kind];
                  return (
                    <Card key={it.id} gap={10} padding={14} animateExit>
                      <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                        <IconBox icon={k.icon} tone={k.tone} size={34} />
                        <View style={{ flex: 1, gap: 2 }}>
                          <T v="small" w="semibold">
                            {it.title}
                          </T>
                          <T v="xs" c="text4">
                            {it.who} · {depuis(it.createdAt)}
                          </T>
                        </View>
                        <Badge label={k.label} tone={k.badge} />
                      </View>
                      <T v="small" c="text3">
                        {it.detail}
                      </T>
                      {it.boostHint ? (
                        <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start" }}>
                          <Icon as={Zap} size={13} c="mauve" />
                          <T v="xs" style={{ color: colors.mauve, flex: 1 }}>
                            {it.boostHint}
                          </T>
                        </View>
                      ) : null}
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <Button label={k.no} variant="dangerGhost" size="sm" grow onPress={() => decide(it, "reject")} />
                        <Button label={k.yes} variant="primary" size="sm" grow onPress={() => decide(it, "accept")} haptic />
                      </View>
                    </Card>
                  );
                })}
                <T v="xs" c="text4" center>
                  {pluriel(shown.length, "demande affichée", "demandes affichées")}
                </T>
              </>
            ) : (
              <Empty icon={CheckCircle2} title="Tout est à jour" text="Rien d'autre à valider pour le moment." />
            )
          }
        </Loader>
      </Body>
      <TabBar />
    </Screen>
  );
}
