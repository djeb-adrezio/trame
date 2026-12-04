import { useLocalSearchParams, useRouter } from "expo-router";
import { Accessibility, Check, GraduationCap, Mail, Phone, Zap } from "lucide-react-native";
import { useState } from "react";
import { Linking, View } from "react-native";
import type { PublicCatalogueResponse } from "@api/types";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Tabs } from "@/components/Controls";
import { Alert, Empty, Loader } from "@/components/Feedback";
import { Icon } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { List } from "@/components/List";
import { Body, Foot, HeaderBar, Screen } from "@/components/Screen";
import { T } from "@/components/Text";
import { useApi } from "@/lib/api";
import { CATALOGUE_SLUG } from "@/lib/config";
import { dateLongue, nombre } from "@/lib/format";
import { useMe } from "@/lib/session";
import { fundingBadge, MODE_LABEL } from "@/lib/catalogue";

const FUNDING: Record<string, string> = {
  apprentissage: "Contrat d'apprentissage : formation financée par l'OPCO de l'employeur, sans frais pour l'apprenti·e, rémunération pendant tout le contrat.",
  opco: "Prise en charge par l'OPCO de l'entreprise.",
  cpf: "Mon Compte Formation (CPF).",
  france_travail: "Financement France Travail pour les demandeurs d'emploi.",
  region: "Financement de la Région Réunion.",
  agefiph: "Aides de l'Agefiph pour les personnes en situation de handicap.",
  personnel: "Financement personnel possible, avec paiement échelonné.",
  plan: "Plan de développement des compétences de l'employeur.",
  pro_a: "Reconversion ou promotion par l'alternance (Pro-A).",
};

type Tab = "prog" | "mod" | "fin" | "res";

/** Fiche formation publique (maquette FicheFormation). */
export default function FicheFormation() {
  const router = useRouter();
  const { signedIn } = useMe();
  const { formation: slug } = useLocalSearchParams<{ formation: string }>();
  const state = useApi<PublicCatalogueResponse>(`/public/catalogue/${CATALOGUE_SLUG}`);
  const [tab, setTab] = useState<Tab>("prog");
  const f = state.data?.formations.find((x) => x.slug === slug) ?? null;
  const org = state.data?.org;

  return (
    <Screen>
      <HeaderBar title={org ? [org.name, f?.cities[0]].filter(Boolean).join(" · ") : "Formation"} subtle backLabel="Retour au catalogue" />
      <Body gap={16}>
        <Loader state={state} rows={4}>
          {() =>
            !f ? (
              <Empty icon={GraduationCap} title="Formation introuvable" text="Cette formation n'est plus proposée." action={<Button label="Retour au catalogue" size="sm" onPress={() => router.back()} />} />
            ) : (
              <>
                <View style={{ gap: 10 }}>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    <Badge label={MODE_LABEL[f.kind] ?? f.kind} tone="outline" />
                    {fundingBadge(f) ? <Badge label={fundingBadge(f)!.label} tone={fundingBadge(f)!.tone} /> : null}
                    {f.rncpCode ? <Badge label={f.rncpCode} tone="outline" /> : null}
                  </View>
                  <T v="mTitle" style={{ fontSize: 25, lineHeight: 28 }} accessibilityRole="header">
                    {f.title}
                  </T>
                  {f.subtitle || f.objectives[0] ? (
                    <T v="small" c="text3">
                      {f.subtitle ?? ""}
                      {f.certifier ? `${f.subtitle ? " · " : ""}Certificateur : ${f.certifier}` : ""}
                    </T>
                  ) : null}
                </View>
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                  <Fact label="Niveau" value={[f.levelLabel, f.level ? `niveau ${f.level}` : null].filter(Boolean).join(" · ") || "—"} />
                  <Fact label="Durée" value={[f.durationLabel, f.durationHours ? `${nombre(f.durationHours)} h` : null].filter(Boolean).join(" · ") || "—"} />
                  <Fact label="Rythme" value={f.rhythm ?? "—"} />
                  <Fact label="Lieu" value={f.cities.join(", ") || "—"} />
                </View>
                <Tabs
                  options={[
                    { key: "prog", label: "Programme" },
                    { key: "mod", label: "Modalités" },
                    { key: "fin", label: "Financement" },
                    { key: "res", label: "Résultats" },
                  ]}
                  value={tab}
                  onChange={setTab}
                />
                {tab === "prog" ? (
                  <View style={{ gap: 10 }}>
                    <T v="small" w="semibold">
                      Ce que vous saurez faire
                    </T>
                    {f.objectives.map((o) => (
                      <View key={o} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                        <View style={{ paddingTop: 2 }}>
                          <Icon as={Check} size={16} c="emeraude" />
                        </View>
                        <T v="small" style={{ flex: 1 }}>
                          {o.replace(/^Être capable de : /, "")}
                        </T>
                      </View>
                    ))}
                    {f.programme.length ? (
                      <List>
                        {f.programme.map((b) => (
                          <View key={b.title} style={{ paddingVertical: 10, paddingHorizontal: 14, gap: 2 }}>
                            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                              <T v="small" w="semibold" style={{ flex: 1 }}>
                                {b.title}
                              </T>
                              {b.hours ? (
                                <T v="xs" c="text4">
                                  {b.hours} h
                                </T>
                              ) : null}
                            </View>
                            {b.skills.length ? (
                              <T v="xs" c="text3">
                                {b.skills.join(" · ")}
                              </T>
                            ) : null}
                          </View>
                        ))}
                      </List>
                    ) : null}
                    {f.prerequisites ? <Block title="Prérequis" text={f.prerequisites} /> : null}
                    {f.audience ? <Block title="Public" text={f.audience} /> : null}
                  </View>
                ) : tab === "mod" ? (
                  <View style={{ gap: 12 }}>
                    {f.methods ? <Block title="Méthodes pédagogiques" text={f.methods} /> : null}
                    {f.evaluationMethods ? <Block title="Évaluation" text={f.evaluationMethods} /> : null}
                    {f.accessDelay ? <Block title="Délai d'accès" text={f.accessDelay} /> : null}
                    {f.outcomes ? <Block title="Débouchés et suites de parcours" text={f.outcomes} /> : null}
                    {f.accessibility ? <Block title="Accessibilité" text={f.accessibility} /> : null}
                  </View>
                ) : tab === "fin" ? (
                  <View style={{ gap: 10 }}>
                    {f.priceLabel ? <Block title="Tarif" text={f.priceLabel} /> : null}
                    {f.fundings.length ? (
                      f.fundings.map((k) => (
                        <View key={k} style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
                          <View style={{ paddingTop: 2 }}>
                            <Icon as={Check} size={16} c="emeraude" />
                          </View>
                          <T v="small" style={{ flex: 1 }}>
                            {FUNDING[k] ?? k}
                          </T>
                        </View>
                      ))
                    ) : (
                      <T v="small" c="text3">
                        Contactez le centre pour étudier le financement de votre projet.
                      </T>
                    )}
                    {f.cpf ? <Alert tone="roi">Cette formation est éligible au CPF : vous pouvez mobiliser vos droits sur moncompteformation.gouv.fr.</Alert> : null}
                  </View>
                ) : (
                  <View style={{ gap: 8 }}>
                    <T v="small" w="semibold">
                      Indicateurs de résultats publiés{f.indicators?.annee ? ` · ${f.indicators.annee}` : ""}
                    </T>
                    {f.indicators ? (
                      <List>
                        {[
                          ["Taux de réussite à l'examen", f.indicators.reussite],
                          ["Satisfaction des apprenants", f.indicators.satisfaction],
                          ["Insertion à 6 mois", f.indicators.insertion],
                          ["Taux d'abandon", f.indicators.abandon],
                        ]
                          .filter(([, v]) => v != null)
                          .map(([l, v]) => (
                            <View key={String(l)} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 12, paddingHorizontal: 14 }}>
                              <T v="small">{l}</T>
                              <T v="small" w="semibold" num>
                                {v} %
                              </T>
                            </View>
                          ))}
                      </List>
                    ) : (
                      <T v="small" c="text3">
                        Les indicateurs seront publiés à la fin de la première session.
                      </T>
                    )}
                    <T v="xs" c="text4">
                      Valeurs calculées par trame à partir des sessions clôturées.
                    </T>
                  </View>
                )}
                <Card tone="sunk" row gap={10} padding={12}>
                  <Icon as={Accessibility} size={18} c="text2" />
                  <T v="small" style={{ flex: 1 }}>
                    <T v="small" w="semibold">
                      Situation de handicap ?
                    </T>{" "}
                    {org?.handicapReferent ? `${org.handicapReferent}, notre référente handicap, adapte votre parcours.` : "Notre référent handicap adapte votre parcours."}
                  </T>
                </Card>
                {org?.phone || org?.email ? (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    {org.phone ? <Button label="Appeler" icon={Phone} size="sm" grow onPress={() => void Linking.openURL(`tel:${org.phone!.replace(/\s/g, "")}`)} /> : null}
                    {org.email ? <Button label="Écrire" icon={Mail} size="sm" grow onPress={() => void Linking.openURL(`mailto:${org.email}?subject=${encodeURIComponent(f.title)}`)} /> : null}
                  </View>
                ) : null}
              </>
            )
          }
        </Loader>
      </Body>
      {f ? (
        <Foot>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <T v="small" c="text3">
              Prochaine rentrée
            </T>
            <T v="small" w="semibold">
              {f.nextSession ? `${dateLongue(f.nextSession.startDate)}${f.nextSession.placesLeft > 0 ? ` · ${f.nextSession.placesLeft} places` : " · complet"}` : "Entrées toute l'année"}
            </T>
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <IconButton icon={Zap} label="Poser une question à Boost" tone="softMauve" size={52} radius={14} iconSize={20} onPress={() => router.push(signedIn ? "/boost" : "/connexion")} />
            <Button label="Je me pré-inscris" variant="primary" grow onPress={() => router.push({ pathname: "/preinscription", params: { formation: f.slug } })} haptic />
          </View>
        </Foot>
      ) : null}
    </Screen>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <Card tone="sunk" padding={12} gap={2} style={{ flexBasis: "45%", flexGrow: 1 }}>
      <T v="xs" c="text4">
        {label}
      </T>
      <T v="small" w="semibold">
        {value}
      </T>
    </Card>
  );
}

function Block({ title, text }: { title: string; text: string }) {
  return (
    <View style={{ gap: 4 }}>
      <T v="small" w="semibold">
        {title}
      </T>
      <T v="small" c="text3">
        {text}
      </T>
    </View>
  );
}

