import { useRouter } from "expo-router";
import { Award, FileText, GraduationCap } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import type { LearnerGradesResponse } from "@api/types";
import { Badge, type BadgeTone } from "@/components/Badge";
import { Card } from "@/components/Card";
import { Progress, Seg } from "@/components/Controls";
import { Empty, Loader, OfflineBanner } from "@/components/Feedback";
import { IconBox, List, Row, Section } from "@/components/List";
import { Body, Header, Screen } from "@/components/Screen";
import { TabBar } from "@/components/TabBar";
import { T } from "@/components/Text";
import { useApi } from "@/lib/api";
import { dateLongue, jourMois, moisAnnee, nombre, note } from "@/lib/format";
import { useMe } from "@/lib/session";
import { colors, fonts } from "@/theme";

const DECISION: Record<string, { label: string; tone: BadgeTone }> = {
  admis: { label: "Validée", tone: "emeraude" },
  admis_partiel: { label: "Validée en partie", tone: "roi" },
  ajourne: { label: "Non validée", tone: "rouge" },
  absent: { label: "Absent·e", tone: "rouge" },
};

const EXAM_STATUS: Record<string, { label: string; tone: BadgeTone }> = {
  deliberation: { label: "En délibération", tone: "mauve" },
  pv_signe: { label: "Résultat à venir", tone: "roi" },
  publie: { label: "Publié", tone: "ink" },
};

/** Notes et résultats de l'apprenant (maquette Notes). */
export default function Notes() {
  const router = useRouter();
  const { me } = useMe();
  const [tab, setTab] = useState<"notes" | "exam">("notes");
  const state = useApi<LearnerGradesResponse>(me?.area === "apprenant" ? "/grades" : null);

  return (
    <Screen soft>
      <Header title="Notes & résultats" />
      <View style={{ paddingHorizontal: 20, paddingBottom: 14 }}>
        <Seg
          options={[
            { key: "notes", label: "Mes notes" },
            { key: "exam", label: "Examens & relevés" },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      <Body gap={14} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
        <OfflineBanner />
        {me && me.area !== "apprenant" ? (
          <Empty icon={Award} title="Aucune note" text="Les notes concernent les apprenants en formation." />
        ) : (
          <Loader state={state} rows={4}>
            {(data) =>
              tab === "notes" ? (
                <>
                  <Card row gap={16}>
                    <View style={{ flex: 1, gap: 4 }}>
                      <T v="small" c="text3">
                        Moyenne{data.period ? ` · ${data.period}` : " générale"}
                      </T>
                      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
                        <T v="big" num>
                          {note(data.average)}
                        </T>
                        <T v="small" c="text4">
                          / 20
                        </T>
                      </View>
                    </View>
                    {data.average != null && data.previousAverage != null ? (
                      <Badge
                        label={`${data.average - data.previousAverage >= 0 ? "+" : "−"}${nombre(Math.abs(data.average - data.previousAverage), 1)} vs période préc.`}
                        tone={data.average >= data.previousAverage ? "emeraude" : "rouge"}
                      />
                    ) : null}
                  </Card>
                  {data.appreciation ? (
                    <Card tone="sunk" padding={12}>
                      <T v="small">« {data.appreciation} »</T>
                    </Card>
                  ) : null}

                  {data.blocks.length ? (
                    <List>
                      {data.blocks.map((b) => {
                        const low = b.average != null && b.average < 10;
                        return (
                          <View key={b.block} style={{ paddingVertical: 12, paddingHorizontal: 16, gap: 8 }}>
                            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                              <T v="rowTitle" style={{ flex: 1 }}>
                                {b.block}
                              </T>
                              <T style={{ fontFamily: fonts.semibold, fontSize: 14, color: low ? colors.rouge : colors.text }} num>
                                {note(b.average)}
                              </T>
                            </View>
                            <Progress value={(b.average ?? 0) / 20} tone={low ? "rouge" : "ink"} />
                          </View>
                        );
                      })}
                    </List>
                  ) : null}

                  <View style={{ gap: 8 }}>
                    <Section title="Dernières notes" />
                    {data.recent.length ? (
                      <List>
                        {data.recent.map((g) => (
                          <Row
                            key={g.id}
                            title={g.title}
                            subtitle={[g.block, jourMois(g.date), g.coefficient !== 1 ? `coef. ${nombre(g.coefficient, 1)}` : null].filter(Boolean).join(" · ")}
                            right={
                              g.absent ? (
                                <Badge label="Absent·e" tone="rouge" />
                              ) : (
                                <T style={{ fontFamily: fonts.semibold, fontSize: 15, color: g.score != null && g.score < g.outOf / 2 ? colors.rouge : colors.text }} num>
                                  {note(g.score)}
                                  {g.outOf !== 20 ? <T v="xs" c="text4">{` / ${g.outOf}`}</T> : null}
                                </T>
                              )
                            }
                          >
                            {g.comment ? (
                              <T v="xs" c="text3" numberOfLines={2}>
                                {g.comment}
                              </T>
                            ) : null}
                          </Row>
                        ))}
                      </List>
                    ) : (
                      <Empty icon={Award} title="Pas encore de note" text="Vos notes apparaîtront ici dès leur saisie par vos formateurs." />
                    )}
                  </View>
                </>
              ) : (
                <>
                  {data.exams
                    .filter((e) => e.status === "publie")
                    .slice(0, 1)
                    .map((e) => {
                      const d = e.decision ? DECISION[e.decision] : null;
                      return (
                        <Card key={e.id} tone="ink" gap={12}>
                          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                            <T style={{ color: colors.inkMuted, fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, textTransform: "uppercase" }}>Résultat publié</T>
                            {d ? <Badge label={d.label} tone={d.tone === "emeraude" ? "emeraude" : "light"} /> : null}
                          </View>
                          <T v="h2" style={{ color: "#FAFAFA" }}>
                            {e.title}
                          </T>
                          <View style={{ flexDirection: "row", alignItems: "baseline", gap: 12 }}>
                            <T v="big" num style={{ color: "#FAFAFA" }}>
                              {note(e.average)}
                            </T>
                            <T style={{ color: colors.inkMuted }}>/ 20{e.mention ? ` · mention ${e.mention}` : ""}</T>
                          </View>
                          <T v="xs" style={{ color: colors.inkMuted }}>
                            Jury du {dateLongue(e.date)}
                          </T>
                          {e.blocks.length ? (
                            <View style={{ gap: 6 }}>
                              {e.blocks.map((b) => (
                                <View key={b.block} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                                  <T v="small" style={{ color: colors.inkSoft, flex: 1 }}>
                                    {b.block}
                                  </T>
                                  <T v="small" style={{ color: b.validated ? "#FAFAFA" : colors.rougeLine, fontFamily: fonts.semibold }} num>
                                    {note(b.score)}
                                  </T>
                                </View>
                              ))}
                            </View>
                          ) : null}
                        </Card>
                      );
                    })}

                  {data.documents.length ? (
                    <List>
                      {data.documents.map((d) => (
                        <Row key={d.id} title={d.title} subtitle={`Disponible depuis le ${dateLongue(d.createdAt)}`} left={<IconBox icon={FileText} />} onPress={() => router.push("/documents")} />
                      ))}
                    </List>
                  ) : null}

                  <View style={{ gap: 8 }}>
                    <Section title="Épreuves" />
                    {data.exams.length ? (
                      <List>
                        {data.exams.map((e) => {
                          const s = e.status === "publie" && e.decision ? DECISION[e.decision] : EXAM_STATUS[e.status];
                          return <Row key={e.id} title={e.title} subtitle={`${moisAnnee(e.date)}${e.average != null ? ` · ${note(e.average)} / 20` : ""}`} right={s ? <Badge label={s.label} tone={s.tone} /> : null} />;
                        })}
                      </List>
                    ) : (
                      <Empty icon={GraduationCap} title="Aucune épreuve programmée" text="Les convocations aux épreuves apparaîtront ici." />
                    )}
                  </View>
                </>
              )
            }
          </Loader>
        )}
      </Body>
      <TabBar />
    </Screen>
  );
}
