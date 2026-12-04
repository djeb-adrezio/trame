import { useRouter } from "expo-router";
import { AlertTriangle, CalendarDays, ChevronRight, ClipboardList, QrCode, Zap } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { View } from "react-native";
import type { PlanningCourse, PlanningResponse } from "@api/types";
import { Badge, type BadgeTone } from "@/components/Badge";
import { BoostCard, BoostChip, BoostMark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Empty, OfflineBanner, Skeleton, StaleNote, ErrorState } from "@/components/Feedback";
import { HeaderActions } from "@/components/HeaderActions";
import { Icon } from "@/components/Icon";
import { List, Row, Section } from "@/components/List";
import { Body, Header, Screen } from "@/components/Screen";
import { TabBar } from "@/components/TabBar";
import { T } from "@/components/Text";
import { useApi } from "@/lib/api";
import { heure, jourCourt, jourLong, pluriel, ymd } from "@/lib/format";
import { useMe } from "@/lib/session";
import { colors, fonts } from "@/theme";

function useNow() {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function stateOf(c: PlanningCourse, now: number): { label: string; tone: BadgeTone } {
  if (c.status === "annulee") return { label: "Annulée", tone: "rouge" };
  if (c.status === "terminee") return { label: "Clôturée", tone: "emeraude" };
  const s = new Date(c.startsAt).getTime();
  const e = new Date(c.endsAt).getTime();
  if (now >= s && now <= e) return { label: "En cours", tone: "mauve" };
  if (now > e) return { label: "À clôturer", tone: "rouge" };
  return { label: "À venir", tone: "outline" };
}

/** Accueil formateur (maquette FormateurSeance) : séance suivante, Boost, émargements à compléter. */
export default function FormateurSeance() {
  const router = useRouter();
  const { me, refreshMe } = useMe();
  const now = useNow();
  const today = ymd();
  const state = useApi<PlanningResponse>(`/planning?from=${today}&to=${today}`);
  const upcoming = useApi<PlanningResponse>(`/planning?from=${today}&to=${ymd(new Date(Date.now() + 13 * 86_400_000))}`);

  const mine = useMemo(() => (state.data?.courses ?? []).filter((c) => c.isMine !== false).sort((a, b) => a.startsAt.localeCompare(b.startsAt)), [state.data]);
  const next = mine.find((c) => c.status !== "annulee" && c.status !== "terminee" && new Date(c.endsAt).getTime() > now) ?? null;
  const later = !next ? (upcoming.data?.courses ?? []).filter((c) => c.isMine !== false && c.status !== "annulee" && new Date(c.startsAt).getTime() > now).sort((a, b) => a.startsAt.localeCompare(b.startsAt))[0] : null;
  const toClose = mine.filter((c) => c.status === "prevue" && new Date(c.endsAt).getTime() < now && c.mode !== "entreprise");
  const firstName = (me?.user.name ?? "").split(" ")[0];
  const site = next?.site ?? mine[0]?.site ?? null;
  const live = next && now >= new Date(next.startsAt).getTime() - 30 * 60_000;

  return (
    <Screen soft>
      <Header overline={`${jourLong(new Date())}${site ? ` · ${site}` : ""}`} title={`Bonjour ${firstName}`} right={<HeaderActions />} />
      <Body
        gap={14}
        onRefresh={() => {
          void refreshMe();
          void state.reload();
          void upcoming.reload();
        }}
        refreshing={state.refreshing}
      >
        <OfflineBanner />
        {state.stale ? <StaleNote savedAt={state.savedAt} /> : null}

        {state.data === undefined ? (
          state.error ? (
            <ErrorState error={state.error} onRetry={() => void state.reload()} />
          ) : (
            <Skeleton rows={2} />
          )
        ) : next ? (
          <Card tone="ink" gap={14}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <T style={{ color: colors.inkMuted, fontFamily: fonts.semibold, fontSize: 11.5, letterSpacing: 0.8, textTransform: "uppercase", flex: 1 }}>
                {now >= new Date(next.startsAt).getTime() ? "Séance en cours" : "Séance suivante"} · {heure(next.startsAt)}
              </T>
              {next.module ? <Badge label={next.module} tone="inkMauve" /> : null}
            </View>
            <View style={{ gap: 4 }}>
              <T v="h2" style={{ color: "#FAFAFA" }}>
                {next.title}
              </T>
              <T v="small" style={{ color: colors.inkMuted }}>
                {[next.sessionName, next.room ? `Salle ${next.room}` : next.mode === "distanciel" ? "À distance" : null, next.summary ? pluriel(next.summary.expected, "apprenant", "apprenants") : null].filter(Boolean).join(" · ")}
              </T>
              {next.summary && live ? (
                <T v="small" style={{ color: colors.inkSoft }}>
                  {next.summary.present + next.summary.late} / {next.summary.expected} émargés
                </T>
              ) : null}
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button label="Faire l'appel" variant="light" size="md" icon={ClipboardList} grow onPress={() => router.push({ pathname: "/formateur/appel", params: { courseId: next.id } })} haptic />
              <Button label="Afficher le QR" variant="inkOutline" size="md" icon={QrCode} grow onPress={() => router.push({ pathname: "/formateur/appel", params: { courseId: next.id, tab: "qr" } })} />
            </View>
          </Card>
        ) : (
          <Empty
            icon={CalendarDays}
            title="Plus de séance aujourd'hui"
            text={later ? `Prochaine séance : ${later.title}, ${jourCourt(later.startsAt).toLowerCase()} à ${heure(later.startsAt)}.` : "Aucune séance prévue dans les deux prochaines semaines."}
          />
        )}

        <BoostCard>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <BoostMark />
            <T style={{ fontFamily: fonts.semibold, color: colors.mauve, fontSize: 14 }}>Boost pour cette séance</T>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <BoostChip label="Quiz de fin de séance" icon={Zap} onPress={() => router.push("/boost")} />
            <BoostChip label="Résumé pour les absents" onPress={() => router.push("/boost")} />
            <BoostChip label="Jeu de rôle client" onPress={() => router.push("/boost")} />
          </View>
        </BoostCard>

        {toClose.map((c) => (
          <Card key={c.id} tone="rouge" row onPress={() => router.push({ pathname: "/formateur/appel", params: { courseId: c.id } })} accessibilityLabel={`Émargement à clôturer : ${c.title}`}>
            <Icon as={AlertTriangle} size={18} c="rouge" />
            <View style={{ flex: 1 }}>
              <T style={{ fontFamily: fonts.semibold, color: colors.rougeInk, fontSize: 13.5 }}>Émargement à clôturer</T>
              <T v="small" c="text2">
                {c.summary?.unmarked ? `${pluriel(c.summary.unmarked, "signature manquante", "signatures manquantes")} · ` : ""}
                {c.title}
              </T>
            </View>
            <Icon as={ChevronRight} size={18} c="rougeInk" />
          </Card>
        ))}

        <View style={{ gap: 8 }}>
          <Section title="Aujourd'hui" action="Planning" onAction={() => router.replace("/planning")} />
          {mine.length ? (
            <List>
              {mine.map((c) => {
                const s = stateOf(c, now);
                return (
                  <Row
                    key={c.id}
                    left={
                      <T v="small" c="text4" num style={{ width: 44 }}>
                        {heure(c.startsAt)}
                      </T>
                    }
                    title={c.title}
                    subtitle={[c.sessionName, c.summary && (c.status === "terminee" || now > new Date(c.startsAt).getTime()) ? `${c.summary.present + c.summary.late} / ${c.summary.expected} présents` : c.room ? `Salle ${c.room}` : null].filter(Boolean).join(" · ")}
                    right={<Badge label={s.label} tone={s.tone} />}
                    onPress={c.status !== "annulee" ? () => router.push({ pathname: "/formateur/appel", params: { courseId: c.id } }) : undefined}
                    chevron={false}
                  />
                );
              })}
            </List>
          ) : state.data ? (
            <Empty icon={CalendarDays} title="Aucune séance aujourd'hui" text="Profitez-en pour préparer vos supports avec Boost." />
          ) : null}
        </View>
      </Body>
      <TabBar />
    </Screen>
  );
}
