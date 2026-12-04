import { useRouter } from "expo-router";
import { AlertTriangle, BookOpen, CalendarDays, CheckCircle2, MessageCircle, Users } from "lucide-react-native";
import { useState } from "react";
import { View } from "react-native";
import type { ApprenticeItem, TutorApprenticesResponse } from "@api/types";
import { Avatar } from "@/components/Avatar";
import { Badge } from "@/components/Badge";
import { FilBar } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { HScroll, Pill } from "@/components/Controls";
import { Alert, Empty, Loader, OfflineBanner } from "@/components/Feedback";
import { HeaderActions } from "@/components/HeaderActions";
import { IconButton } from "@/components/IconButton";
import { IconBox, List, Row, Section } from "@/components/List";
import { Body, Header, Screen } from "@/components/Screen";
import { TabBar } from "@/components/TabBar";
import { T } from "@/components/Text";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { dateCourte, heure, jourCourt, note, plage, pourcent } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { colors, fonts } from "@/theme";

/** Suivi de l'apprenti par le tuteur (maquette TuteurSuivi). */
export default function TuteurSuivi() {
  const router = useRouter();
  const { me, refreshMe } = useMe();
  const state = useApi<TutorApprenticesResponse>("/tutor/apprentis");
  const [selected, setSelected] = useState<string | null>(null);

  return (
    <Screen soft>
      {/* Chargement : barre et squelette dans le corps, comme les autres écrans. */}
      {state.data === undefined ? (
        <>
          <Header right={<HeaderActions profile={false} />} />
          <Body gap={14}>
            <Loader state={state} rows={3}>
              {() => null}
            </Loader>
          </Body>
        </>
      ) : (
      <Loader state={state} rows={0}>
        {(data) => {
          const list = data.apprentices;
          const a = list.find((x) => x.id === selected) ?? list[0] ?? null;
          const company = data.company ?? (me?.tutor ? { name: me.tutor.companyName, city: me.tutor.city } : null);
          return (
            <>
              <Header overline={company ? [company.name, company.city].filter(Boolean).join(" · ") : undefined} title={list.length > 1 ? "Mes apprentis" : "Mon apprenti"} right={<HeaderActions profile={false} />} />
              <Body
                gap={14}
                onRefresh={() => {
                  void refreshMe();
                  void state.reload();
                }}
                refreshing={state.refreshing}
              >
                <OfflineBanner />
                {list.length > 1 ? (
                  <HScroll>
                    {list.map((x) => (
                      <Pill key={x.id} label={x.name} on={x.id === a?.id} onPress={() => setSelected(x.id)} count={x.pendingAbsences.length || undefined} />
                    ))}
                  </HScroll>
                ) : null}
                {a ? <Apprentice a={a} onLivret={() => router.push({ pathname: "/tuteur/livret", params: { learnerId: a.id } })} onMessage={() => router.replace("/messages")} /> : <Empty icon={Users} title="Aucun apprenti" text="Aucun apprenti n'est rattaché à votre compte pour le moment. Contactez le centre de formation." />}
              </Body>
            </>
          );
        }}
      </Loader>
      )}
      <TabBar />
    </Screen>
  );
}

function Apprentice({ a, onLivret, onMessage }: { a: ApprenticeItem; onLivret: () => void; onMessage: () => void }) {
  const toast = useToast();
  const [answered, setAnswered] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const pending = a.pendingAbsences.filter((p) => !answered.includes(p.attendanceId));

  async function answer(attendanceId: string, presentInCompany: boolean) {
    setBusy(attendanceId);
    try {
      await api("/tutor/absence", { body: { attendanceId, presentInCompany } });
      setAnswered((x) => [...x, attendanceId]);
      invalidate("/tutor/apprentis");
      toast({ title: "Merci, le centre a été informé", tone: "emeraude" });
    } catch (e) {
      toast({ title: "Réponse non envoyée", text: e instanceof ApiError ? e.message : undefined, tone: "rouge" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Card gap={14}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
          <Avatar initials={a.initials} size={52} />
          <View style={{ flex: 1, gap: 2 }}>
            <T v="h3" style={{ fontSize: 16 }}>
              {a.name}
            </T>
            <T v="small" c="text3">
              {[a.formation, a.sessionName].filter(Boolean).join(" · ")}
            </T>
          </View>
          <IconButton icon={MessageCircle} label={`Écrire à ${a.name}`} onPress={onMessage} />
        </View>
        <FilBar index={a.filStepIndex} />
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Fact label="Contrat" value={a.contractEnd ? `jusqu'au ${dateCourte(a.contractEnd)}` : "—"} />
          <Fact label="Assiduité CFA" value={a.attendanceRate == null ? "—" : pourcent(a.attendanceRate)} tone={a.attendanceRate != null && a.attendanceRate < 0.9 ? "rouge" : undefined} />
          <Fact label="Moyenne" value={a.average == null ? "—" : `${note(a.average)} / 20`} />
        </View>
      </Card>

      {pending.map((p) => (
        <Alert
          key={p.attendanceId}
          tone="rouge"
          icon={AlertTriangle}
          title={`Absence au CFA ${jourCourt(p.startsAt).toLowerCase()} · ${plage(p.startsAt, p.endsAt)}`}
          action={
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button label="Oui, chez nous" size="sm" loading={busy === p.attendanceId} onPress={() => void answer(p.attendanceId, true)} />
              <Button label="Non" size="sm" variant="danger" disabled={busy === p.attendanceId} onPress={() => void answer(p.attendanceId, false)} />
            </View>
          }
        >
          {`${p.courseTitle}. Était-il ou elle présent·e dans votre entreprise ?`}
        </Alert>
      ))}
      {answered.length && !pending.length ? (
        <Alert tone="emeraude" icon={CheckCircle2}>
          Merci, le centre a été informé.
        </Alert>
      ) : null}

      <View style={{ gap: 8 }}>
        <Section title="À faire" />
        <List>
          {a.livret ? (
            <Row
              title={a.livret.signed ? `Livret · ${a.livret.period}` : `Évaluer le livret · ${a.livret.period}`}
              subtitle={a.livret.signed ? "Évaluation signée et envoyée au centre" : a.livret.toEvaluate ? `${a.livret.toEvaluate} compétence${a.livret.toEvaluate > 1 ? "s" : ""} à évaluer` : "Prêt à signer"}
              left={<IconBox icon={BookOpen} tone="roi" />}
              right={a.livret.signed ? <Badge label="Signé" tone="emeraude" /> : undefined}
              onPress={onLivret}
            />
          ) : (
            <Row title="Livret d'apprentissage" subtitle="Ouvrir l'évaluation de la période" left={<IconBox icon={BookOpen} tone="roi" />} onPress={onLivret} />
          )}
          {a.nextCourse ? (
            <Row title={`Prochain cours au centre`} subtitle={`${a.nextCourse.title} · ${jourCourt(a.nextCourse.startsAt)} à ${heure(a.nextCourse.startsAt)}`} left={<IconBox icon={CalendarDays} />} />
          ) : null}
        </List>
      </View>

      {a.week.length ? (
        <View style={{ gap: 8 }}>
          <Section title="Cette semaine" />
          <View style={{ flexDirection: "row", gap: 6 }}>
            {a.week.map((d) => {
              const ent = d.place === "E";
              return (
                <View
                  key={d.day}
                  accessible
                  accessibilityLabel={`${d.label} : ${d.place === "C" ? "au centre" : d.place === "E" ? "en entreprise" : "repos"}${d.today ? ", aujourd'hui" : ""}`}
                  style={{
                    flex: 1,
                    height: 54,
                    borderRadius: 14,
                    borderWidth: 1,
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 2,
                    backgroundColor: d.today ? colors.ink : ent ? colors.roiTint : colors.bg,
                    borderColor: d.today ? colors.ink : ent ? colors.roiLine : colors.line,
                  }}
                >
                  <T style={{ fontSize: 11, color: d.today ? colors.inkMuted : colors.text4 }}>{d.label}</T>
                  <T style={{ fontFamily: fonts.display, fontSize: 17, color: d.today ? colors.onInk : colors.text }}>{d.place ?? "·"}</T>
                </View>
              );
            })}
          </View>
          <T v="xs" c="text4">
            C : au centre de formation · E : dans votre entreprise
          </T>
        </View>
      ) : null}
    </>
  );
}

function Fact({ label, value, tone }: { label: string; value: string; tone?: "rouge" }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <T v="xs" c="text4">
        {label}
      </T>
      <T v="small" w="semibold" style={tone ? { color: colors.rouge } : undefined}>
        {value}
      </T>
    </View>
  );
}

