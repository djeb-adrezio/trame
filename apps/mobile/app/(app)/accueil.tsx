import { FIL_STEPS } from "@trame/core";
import { useRouter } from "expo-router";
import { AlertTriangle, Award, Briefcase, CalendarDays, ChevronRight, FileSignature, QrCode, Search, Tornado } from "lucide-react-native";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { View } from "react-native";
import type { CycloneResponse, DocumentsResponse, LearnerAttendanceResponse, LearnerGradesResponse, PlanningCourse, PlanningResponse } from "@api/types";
import { Badge } from "@/components/Badge";
import { BoostMark, FilBar } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Alert, Empty, OfflineBanner, Skeleton, StaleNote } from "@/components/Feedback";
import { HeaderActions } from "@/components/HeaderActions";
import { Icon } from "@/components/Icon";
import { IconBox, Section } from "@/components/List";
import { Body, Header, Screen } from "@/components/Screen";
import { TabBar } from "@/components/TabBar";
import { T } from "@/components/Text";
import { useApi } from "@/lib/api";
import { addDays, jourCourt, jourLong, moisAnnee, note, plage, pluriel, relatif, ymd } from "@/lib/format";
import { useMe } from "@/lib/session";
import { colors, fonts } from "@/theme";

const MODE: Record<string, string> = { presentiel: "Présentiel", distanciel: "À distance", entreprise: "Entreprise" };

/** Rafraîchit l'horloge chaque minute (« dans 25 min »). */
function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Accueil apprenant (maquette Accueil) : prochain cours, Fil, absences, raccourcis. */
export default function Accueil() {
  const router = useRouter();
  const { me, refreshMe } = useMe();
  const now = useNow();
  const today = ymd();
  const learner = me?.learner ?? null;
  const isCandidate = me?.area === "candidat";

  const planning = useApi<PlanningResponse>(learner ? `/planning?from=${today}&to=${addDays(today, 13)}` : null);
  const attendance = useApi<LearnerAttendanceResponse>(learner && !isCandidate ? "/attendance" : null);
  const grades = useApi<LearnerGradesResponse>(learner && !isCandidate ? "/grades" : null);
  const docs = useApi<DocumentsResponse>(learner ? "/documents" : null);
  const cyclone = useApi<CycloneResponse>("/cyclone");

  const refreshing = planning.refreshing || attendance.refreshing || grades.refreshing || docs.refreshing;
  const reload = () => {
    void refreshMe();
    void planning.reload();
    void attendance.reload();
    void grades.reload();
    void docs.reload();
    void cyclone.reload();
  };

  const next = useMemo<PlanningCourse | null>(() => {
    const list = (planning.data?.courses ?? []).filter((c) => c.status !== "annulee" && new Date(c.endsAt).getTime() > now);
    return list.sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] ?? null;
  }, [planning.data, now]);

  const tomorrow = addDays(today, 1);
  const tomorrowCourses = (planning.data?.courses ?? []).filter((c) => c.day === tomorrow && c.status !== "annulee");
  const tomorrowAtCompany = planning.data?.companyDays.includes(tomorrow);
  const toJustify = (attendance.data?.absences ?? []).filter((a) => a.toJustify);
  const firstName = (me?.user.name ?? "").split(" ")[0];
  const step = learner ? FIL_STEPS[learner.filStepIndex] : null;
  const nextStep = learner ? FIL_STEPS[learner.filStepIndex + 1] : null;
  const canSign = next && next.mode !== "entreprise" && !next.myAttendance && new Date(next.startsAt).getTime() - now < 30 * 60_000;

  return (
    <Screen soft>
      <Header overline={jourLong(new Date())} title={`Bonjour ${firstName}`} right={<HeaderActions />} />
      <Body gap={14} onRefresh={reload} refreshing={refreshing}>
        <OfflineBanner />
        {planning.stale ? <StaleNote savedAt={planning.savedAt} /> : null}

        {cyclone.data?.alert ? (
          <Card tone="rouge" row onPress={() => router.push("/cyclone")} accessibilityLabel="Voir l'alerte cyclonique">
            <Icon as={Tornado} size={20} c="rouge" />
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: fonts.semibold, color: colors.rougeInk, fontSize: 13.5 }}>Alerte cyclonique {cyclone.data.alert.level}</T>
              <T v="small" c="text2" numberOfLines={2}>
                {cyclone.data.alert.message}
              </T>
            </View>
            <Icon as={ChevronRight} size={18} c="rougeInk" />
          </Card>
        ) : null}

        {!learner ? (
          <Empty icon={Search} title="Aucun dossier de formation" text="Votre compte n'est rattaché à aucune formation dans cet espace. Découvrez les formations proposées." action={<Button label="Voir les formations" size="sm" onPress={() => router.push("/catalogue")} />} />
        ) : null}

        {/* Prochain cours (carte noire) */}
        {learner && !isCandidate ? (
          planning.data === undefined && planning.loading ? (
            <Skeleton rows={2} />
          ) : next ? (
            <Card tone="ink" gap={14}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <T style={{ color: colors.inkMuted, fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, textTransform: "uppercase", flex: 1 }} numberOfLines={1}>
                  {next.day === today ? `Prochain cours · ${relatif(next.startsAt, next.endsAt, now)}` : `Prochain cours · ${jourCourt(next.day)}`}
                </T>
                <Badge label={MODE[next.mode] ?? next.mode} tone="inkMauve" />
              </View>
              <View style={{ gap: 4 }}>
                <T v="h2" style={{ color: "#FAFAFA" }}>
                  {next.title}
                </T>
                <T v="small" style={{ color: colors.inkMuted }}>
                  {[plage(next.startsAt, next.endsAt), next.room ? `Salle ${next.room}` : null, next.site, next.trainerName].filter(Boolean).join(" · ")}
                </T>
              </View>
              {next.myAttendance ? (
                <Badge label={next.myAttendance === "retard" ? "Émargé (retard)" : "Émargé"} tone="light" dot />
              ) : canSign ? (
                <Button label="Émarger maintenant" variant="light" size="md" icon={QrCode} onPress={() => router.push("/emargement")} haptic />
              ) : (
                <Button label="Voir le planning" variant="inkOutline" size="md" icon={CalendarDays} onPress={() => router.replace("/planning")} />
              )}
            </Card>
          ) : (
            <Empty icon={CalendarDays} title="Aucun cours à venir" text="Profitez-en pour réviser avec Boost." />
          )
        ) : null}

        {/* Mon fil */}
        {learner && step ? (
          <Card gap={10} onPress={() => router.push("/documents")} accessibilityLabel={`Mon fil : étape ${learner.filStepIndex + 1} sur ${FIL_STEPS.length}, ${step.label}`}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <T v="secTitle" numberOfLines={1} style={{ flex: 1 }}>
                Mon fil{learner.formation ? ` · ${learner.formation.title}` : ""}
              </T>
              <T v="xs" style={{ color: learner.filAlert ? colors.rouge : colors.mauve, fontFamily: fonts.semibold }}>
                Étape {learner.filStepIndex + 1} / {FIL_STEPS.length} · {step.label}
              </T>
            </View>
            <FilBar index={learner.filStepIndex} alert={learner.filAlert} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
              <T v="small" c="text3" style={{ flex: 1 }}>
                {learner.filAlert && learner.filAlertReason ? learner.filAlertReason : nextStep ? `Prochain jalon : ${nextStep.label.toLowerCase()}` : "Parcours terminé"}
              </T>
              {learner.session?.endDate ? (
                <T v="small" w="semibold">
                  {moisAnnee(learner.session.endDate)}
                </T>
              ) : null}
            </View>
          </Card>
        ) : null}

        {/* Absences à justifier */}
        {toJustify.length ? (
          <Card tone="rouge" row onPress={() => router.push("/absences")} accessibilityLabel={`${pluriel(toJustify.length, "absence", "absences")} à justifier`}>
            <Icon as={AlertTriangle} size={18} c="rouge" />
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: fonts.semibold, color: colors.rougeInk, fontSize: 13.5 }}>{pluriel(toJustify.length, "absence", "absences")} à justifier</T>
              <T v="small" c="text2">
                {jourCourt(toJustify[0].startsAt)} · {plage(toJustify[0].startsAt, toJustify[0].endsAt)}
              </T>
            </View>
            <Icon as={ChevronRight} size={18} c="rougeInk" />
          </Card>
        ) : null}

        {isCandidate && learner ? (
          <Alert tone="roi" title="Votre candidature est en cours">
            L'équipe du centre étudie votre dossier. Vous serez prévenu·e ici et par e-mail à chaque étape.
          </Alert>
        ) : null}

        {/* Raccourcis */}
        {learner && !isCandidate ? (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
            <Tile onPress={() => router.replace("/notes")}>
              <IconBox icon={Award} size={34} />
              <T v="small" c="text3">
                Moyenne générale
              </T>
              <T v="h2" num>
                {grades.data ? note(grades.data.average) : "—"}
              </T>
            </Tile>
            <Tile onPress={() => router.push("/documents")}>
              <IconBox icon={FileSignature} size={34} tone="roi" />
              <T v="small" c="text3">
                À signer
              </T>
              <T v="h2" num>
                {docs.data ? (docs.data.toSign.length ? pluriel(docs.data.toSign.length, "document", "documents") : "Rien") : "—"}
              </T>
            </Tile>
            <Tile onPress={() => router.replace("/planning")}>
              <IconBox icon={tomorrowAtCompany ? Briefcase : CalendarDays} size={34} />
              <T v="small" c="text3">
                Demain
              </T>
              <T v="h3" numberOfLines={2}>
                {tomorrowCourses.length
                  ? `${pluriel(tomorrowCourses.length, "cours", "cours")} · ${tomorrowCourses[0].startsAt ? plage(tomorrowCourses[0].startsAt, tomorrowCourses[tomorrowCourses.length - 1].endsAt) : ""}`
                  : tomorrowAtCompany
                    ? `En entreprise${planning.data?.company ? ` · ${planning.data.company.name}` : ""}`
                    : "Pas de cours"}
              </T>
            </Tile>
            <Tile tone="mauve" onPress={() => router.push("/boost")}>
              <BoostMark size={34} radius={10} />
              <T v="small" style={{ color: colors.mauve, fontFamily: fonts.semibold }}>
                Boost
              </T>
              <T v="h3" numberOfLines={2}>
                Réviser avec un quiz
              </T>
            </Tile>
          </View>
        ) : null}

        {learner && !isCandidate ? (
          <View style={{ gap: 8 }}>
            <Section title="Raccourcis" />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Button label="Absences" size="sm" grow onPress={() => router.push("/absences")} />
              <Button label="Documents" size="sm" grow onPress={() => router.push("/documents")} />
            </View>
          </View>
        ) : null}
      </Body>
      <TabBar />
    </Screen>
  );
}

function Tile({ children, onPress, tone }: { children: ReactNode; onPress: () => void; tone?: "mauve" }) {
  return (
    <Card onPress={onPress} gap={6} padding={14} tone={tone ?? "default"} style={{ width: "48.5%", flexGrow: 1, flexBasis: "45%" }}>
      {children}
    </Card>
  );
}
