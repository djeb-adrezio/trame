import { useRouter } from "expo-router";
import { ArrowDown, ArrowUp, ChevronDown, Plus, Tornado, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import type { DirectionKpiResponse, DirectionWidget } from "@api/types";
import { BoostCard, BoostMark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Card, type CardTone } from "@/components/Card";
import { Alert, Loader, OfflineBanner } from "@/components/Feedback";
import { HeaderActions } from "@/components/HeaderActions";
import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { Link, List, Row } from "@/components/List";
import { PressableScale } from "@/components/Pressable";
import { Body, Header, Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { TabBar } from "@/components/TabBar";
import { T } from "@/components/Text";
import { api, ApiError, useApi } from "@/lib/api";
import { moisAnnee, nombre, pluriel, pourcent } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { colors, fonts } from "@/theme";

type WType = "kpi_apprenants" | "kpi_assiduite" | "kpi_contrats" | "kpi_qualiopi" | "kpi_risques" | "boost_risques" | "alertes_absences";

const CATALOG: { type: WType; label: string; size: DirectionWidget["size"] }[] = [
  { type: "kpi_apprenants", label: "Apprenants actifs", size: "s" },
  { type: "kpi_assiduite", label: "Présence de la semaine", size: "s" },
  { type: "kpi_contrats", label: "Contrats à déposer", size: "s" },
  { type: "kpi_qualiopi", label: "Préparation Qualiopi", size: "s" },
  { type: "kpi_risques", label: "Apprenants à risque", size: "s" },
  { type: "boost_risques", label: "Analyse Boost du décrochage", size: "l" },
  { type: "alertes_absences", label: "Alertes absences", size: "l" },
];

/** Tableau de pilotage (maquette DirectionTableau) : widgets personnalisables. */
export default function DirectionTableau() {
  const router = useRouter();
  const toast = useToast();
  const { me, refreshMe } = useMe();
  const state = useApi<DirectionKpiResponse>("/direction/kpi");
  const [editing, setEditing] = useState(false);
  const [widgets, setWidgets] = useState<DirectionWidget[]>([]);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (state.data && !editing) setWidgets(state.data.widgets);
  }, [state.data, editing]);

  async function finish() {
    setSaving(true);
    try {
      await api("/direction/kpi", { body: { widgets } });
      state.mutate((p) => (p ? { ...p, widgets } : p));
      setEditing(false);
      toast({ title: "Tableau enregistré", tone: "emeraude" });
    } catch (e) {
      toast({ title: "Enregistrement impossible", text: e instanceof ApiError ? e.message : undefined, tone: "rouge" });
    } finally {
      setSaving(false);
    }
  }

  function move(i: number, d: -1 | 1) {
    setWidgets((w) => {
      const j = i + d;
      if (j < 0 || j >= w.length) return w;
      const next = [...w];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  }

  return (
    <Screen soft>
      <Header
        overline={
          me && me.memberships.length > 1 ? (
            <PressableScale onPress={() => router.push("/espace")} accessibilityRole="button" accessibilityLabel="Changer d'espace" hitSlop={10} style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 24, alignSelf: "flex-start", opacity: pressed ? 0.6 : 1 })}>
              <T v="sub">{[me.org.name, state.data?.siteLabel].filter(Boolean).join(" · ")}</T>
              <Icon as={ChevronDown} size={15} c="text3" />
            </PressableScale>
          ) : (
            [me?.org.name, state.data?.siteLabel].filter(Boolean).join(" · ")
          )
        }
        title="Pilotage"
        right={
          editing ? (
            <Button label="Terminer" variant="primary" size="sm" loading={saving} onPress={() => void finish()} haptic />
          ) : (
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <Button label="Personnaliser" size="sm" onPress={() => setEditing(true)} disabled={!state.data} />
              <HeaderActions profile={false} />
            </View>
          )
        }
      />
      <Body
        gap={12}
        onRefresh={() => {
          void refreshMe();
          void state.reload();
        }}
        refreshing={state.refreshing}
      >
        <OfflineBanner />
        {editing ? (
          <Alert tone="roi" icon={null}>
            Réordonnez avec les flèches, retirez ce qui ne vous sert pas.
          </Alert>
        ) : null}
        <Loader state={state} rows={4}>
          {(data) => {
            const small = widgets.map((w, i) => ({ w, i })).filter((x) => x.w.size === "s");
            const large = widgets.map((w, i) => ({ w, i })).filter((x) => x.w.size !== "s");
            const edit = (i: number) =>
              editing ? (
                <View style={{ flexDirection: "row", gap: 4, marginTop: 6 }}>
                  <IconButton icon={ArrowUp} size={32} iconSize={15} label="Monter le widget" haptic="selection" onPress={() => move(i, -1)} disabled={i === 0} />
                  <IconButton icon={ArrowDown} size={32} iconSize={15} label="Descendre le widget" haptic="selection" onPress={() => move(i, 1)} disabled={i === widgets.length - 1} />
                  <IconButton icon={X} size={32} iconSize={15} tone="ink" label="Retirer le widget" haptic="light" onPress={() => setWidgets((w) => w.filter((_, k) => k !== i))} />
                </View>
              ) : null;
            return (
              <>
                {small.length ? (
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                    {small.map(({ w, i }) => {
                      const k = kpi(w.type as WType, data);
                      return (
                        <Card key={w.id} tone={k.tone} padding={14} gap={4} style={{ flexBasis: "45%", flexGrow: 1 }} onPress={!editing && k.href ? () => router.push(k.href as "/direction/validations") : undefined} accessibilityLabel={`${k.label} : ${k.value}`}>
                          <T v="xs" style={{ color: k.tone === "rouge" ? colors.rouge : k.tone === "mauve" ? colors.mauve : colors.text4 }}>
                            {k.label}
                          </T>
                          <T v="h2" num style={{ fontSize: 24, color: k.tone === "rouge" ? colors.rouge : k.tone === "mauve" ? colors.mauve : colors.text }}>
                            {k.value}
                          </T>
                          <T v="xs" c="text4">
                            {k.foot}
                          </T>
                          {edit(i)}
                        </Card>
                      );
                    })}
                  </View>
                ) : null}

                {large.map(({ w, i }) =>
                  w.type === "boost_risques" ? (
                    <View key={w.id}>
                      <BoostCard row onPress={editing ? undefined : () => router.push("/boost")}>
                        <BoostMark size={30} radius={9} />
                        <View style={{ flex: 1 }}>
                          <T v="small" style={{ fontFamily: fonts.semibold, color: colors.mauve }}>
                            {data.kpis.atRisk ? `${pluriel(data.kpis.atRisk, "apprenant", "apprenants")} à risque de décrochage` : "Aucun signal de décrochage"}
                          </T>
                          <T v="small" c="text2">
                            {data.kpis.atRisk ? "Absences répétées ou parcours en alerte. Voir l'analyse." : "Boost surveille les absences et les notes."}
                          </T>
                        </View>
                      </BoostCard>
                      {edit(i)}
                    </View>
                  ) : (
                    <Card key={w.id} padding={14} gap={6}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                        <T v="small" w="semibold">
                          Alertes absences
                        </T>
                        {!editing ? <Link label="Tout voir" onPress={() => router.replace("/direction/validations")} /> : null}
                      </View>
                      {data.absenceAlerts.length ? (
                        data.absenceAlerts.slice(0, 5).map((a) => (
                          <View key={a.learnerId} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 }}>
                            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: a.count >= 4 ? colors.rouge : colors.text4 }} />
                            <T v="small" style={{ flex: 1 }} numberOfLines={1}>
                              {a.name}
                              {a.sessionName ? ` · ${a.sessionName}` : ""}
                            </T>
                            <T v="small" w="semibold" style={a.count >= 4 ? { color: colors.rouge } : undefined}>
                              {a.count} abs.
                            </T>
                          </View>
                        ))
                      ) : (
                        <T v="small" c="text3">
                          Aucune absence répétée ce mois-ci.
                        </T>
                      )}
                      {edit(i)}
                    </Card>
                  ),
                )}

                {editing ? (
                  <Button label="Ajouter un widget" icon={Plus} size="md" onPress={() => setAdding(true)} disabled={widgets.length >= 12} />
                ) : (
                  <Card tone="rouge" row onPress={() => router.push("/cyclone")} accessibilityLabel="Alerte cyclonique">
                    <Icon as={Tornado} size={18} c="rouge" />
                    <View style={{ flex: 1 }}>
                      <T style={{ fontFamily: fonts.semibold, color: colors.rougeInk, fontSize: 13.5 }}>Alerte cyclonique</T>
                      <T v="small" c="text2">
                        Basculer les cours à distance et prévenir tout le monde
                      </T>
                    </View>
                  </Card>
                )}
              </>
            );
          }}
        </Loader>
      </Body>
      <TabBar />

      <Sheet visible={adding} onClose={() => setAdding(false)} title="Ajouter un widget">
        <List>
          {CATALOG.filter((c) => !widgets.some((w) => w.type === c.type)).map((c) => (
            <Row
              key={c.type}
              title={c.label}
              subtitle={c.size === "s" ? "Indicateur" : "Bloc pleine largeur"}
              right={<Icon as={Plus} size={18} c="text3" />}
              chevron={false}
              haptic="light"
              onPress={() => {
                setWidgets((w) => [...w, { id: `w${Date.now().toString(36).slice(-6)}`, type: c.type, size: c.size }]);
                setAdding(false);
              }}
            />
          ))}
        </List>
        {CATALOG.every((c) => widgets.some((w) => w.type === c.type)) ? (
          <T v="small" c="text3">
            Tous les widgets sont déjà affichés.
          </T>
        ) : null}
      </Sheet>
    </Screen>
  );
}

function kpi(type: WType, d: DirectionKpiResponse): { label: string; value: string; foot: string; tone: CardTone; href?: string } {
  const k = d.kpis;
  switch (type) {
    case "kpi_apprenants":
      return { label: "Apprenants actifs", value: nombre(k.activeLearners), foot: k.newThisYear ? `+${nombre(k.newThisYear)} depuis la rentrée` : "Effectif en formation", tone: "default" };
    case "kpi_assiduite":
      return { label: "Présence cette semaine", value: k.attendanceWeek == null ? "—" : pourcent(k.attendanceWeek), foot: "Objectif 95 %", tone: k.attendanceWeek != null && k.attendanceWeek < 0.9 ? "rouge" : "default" };
    case "kpi_contrats":
      return { label: "Contrats à déposer", value: nombre(k.contractsToDeposit), foot: k.contractsLate ? `dont ${k.contractsLate} hors délai OPCO` : "Aucun retard", tone: k.contractsLate ? "rouge" : "default", href: "/direction/validations" };
    case "kpi_qualiopi":
      return { label: "Préparation Qualiopi", value: k.qualiopi == null ? "—" : pourcent(k.qualiopi), foot: k.nextAudit ? `Audit en ${moisAnnee(k.nextAudit)}` : "Preuves par indicateur", tone: "mauve" };
    case "kpi_risques":
      return { label: "À risque de décrochage", value: nombre(k.atRisk), foot: "Absences ou parcours en alerte", tone: k.atRisk ? "rouge" : "default" };
    default:
      return { label: "Indicateur", value: "—", foot: "", tone: "default" };
  }
}
