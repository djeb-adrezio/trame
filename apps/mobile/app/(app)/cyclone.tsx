import { useRouter } from "expo-router";
import { CheckCircle2, Tornado, Zap } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Alert as RNAlert, View } from "react-native";
import type { BoostResponse, CycloneResponse } from "@api/types";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { HScroll, Pill, Seg, Switch } from "@/components/Controls";
import { Alert, Loader, OfflineBanner } from "@/components/Feedback";
import { Field, Input } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { IconBox, List, Row } from "@/components/List";
import { Body, Foot, HeaderBar, Screen } from "@/components/Screen";
import { T } from "@/components/Text";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { addDays, dateHeure, jourLong, nombre, pluriel, ymd } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { colors, fonts } from "@/theme";

type Level = "pre_alerte" | "orange" | "rouge";
type Action = "distanciel" | "report" | "fermeture";

const ACTIONS: { key: Action; label: string; sub: string }[] = [
  { key: "distanciel", label: "Basculer en distanciel", sub: "Les cours ont lieu en visio, l'émargement se fait dans l'app" },
  { key: "report", label: "Reporter les séances", sub: "Les séances sont annulées, à reprogrammer" },
  { key: "fermeture", label: "Fermer le centre", sub: "Aucune séance, entreprises prévenues" },
];

const LEVEL_LABEL: Record<string, string> = { pre_alerte: "pré-alerte", orange: "orange", rouge: "rouge" };

function template(level: Level, action: Action, day: string, org: string) {
  const d = jourLong(day).toLowerCase();
  const lvl = level === "rouge" ? "rouge" : level === "orange" ? "orange" : "(pré-alerte)";
  if (action === "distanciel") return `Alerte cyclonique ${lvl} : ${d}, tous les cours de ${org} passent à distance. Le lien de chaque séance est dans votre planning trame. Restez à l'abri.`;
  if (action === "report") return `Alerte cyclonique ${lvl} : les cours du ${d} sont reportés. Vos nouveaux horaires arriveront dans votre planning trame. Restez à l'abri.`;
  return `Alerte cyclonique ${lvl} : ${org} est fermé ${d}. Aucun cours n'est maintenu. Restez à l'abri et suivez les consignes de la préfecture.`;
}

/** Alerte cyclonique (maquette AlerteCyclone) : consultation pour tous, déclenchement par la direction. */
export default function Cyclone() {
  const router = useRouter();
  const toast = useToast();
  const { me } = useMe();
  const canTrigger = me?.role === "owner" || me?.role === "direction";
  const today = ymd();
  const [day, setDay] = useState(addDays(today, 1));
  const state = useApi<CycloneResponse>(`/cyclone?date=${day}`);
  const [level, setLevel] = useState<Level>("orange");
  const [action, setAction] = useState<Action>("distanciel");
  const [message, setMessage] = useState("");
  const [edited, setEdited] = useState(false);
  const [busy, setBusy] = useState<null | "send" | "boost">(null);
  const [error, setError] = useState<string | null>(null);
  const org = me?.org.name ?? "le centre";

  useEffect(() => {
    if (!edited) setMessage(template(level, action, day, org));
  }, [level, action, day, org, edited]);

  const days = useMemo(() => Array.from({ length: 4 }, (_, i) => addDays(today, i)), [today]);

  async function rewrite() {
    setBusy("boost");
    try {
      const res = await api<BoostResponse>("/boost", {
        body: { mode: "chat", question: `Reformule ce message d'alerte cyclonique pour qu'il soit clair, rassurant et court (moins de 300 caractères), sans rien inventer. Réponds uniquement par le message : « ${message} »` },
        timeoutMs: 45_000,
      });
      if (!res.fallback && res.answer.trim().length >= 20) {
        setMessage(res.answer.trim().replace(/^«\s*|\s*»$/g, "").slice(0, 600));
        setEdited(true);
      } else toast({ title: "Boost est indisponible", text: "Le message d'origine est conservé.", tone: "roi" });
    } catch (e) {
      toast({ title: "Boost est indisponible", text: e instanceof ApiError ? e.message : undefined, tone: "rouge" });
    } finally {
      setBusy(null);
    }
  }

  function confirm() {
    const n = state.data?.impact?.recipients ?? 0;
    RNAlert.alert("Déclencher l'alerte ?", `${n ? `${pluriel(n, "personne sera prévenue", "personnes seront prévenues")} immédiatement` : "Toutes les personnes concernées seront prévenues"}. ${action === "distanciel" ? "Les séances passent à distance." : "Les séances du jour sont annulées."}`, [
      { text: "Annuler", style: "cancel" },
      { text: "Déclencher", style: "destructive", onPress: () => void trigger() },
    ]);
  }

  async function trigger() {
    setBusy("send");
    setError(null);
    try {
      const res = await api<{ courses: number; notified: number }>("/cyclone", { body: { level, action, date: day, message } });
      invalidate("/cyclone");
      invalidate("/planning");
      toast({ title: "Alerte déclenchée", text: `${pluriel(res.courses, "séance mise à jour", "séances mises à jour")} · ${pluriel(res.notified, "personne prévenue", "personnes prévenues")}`, tone: "dark" });
      router.back();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Déclenchement impossible.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen keyboard>
      <HeaderBar title="Alerte cyclonique" />
      <Body gap={14} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
        <OfflineBanner />
        <Loader state={state} rows={2}>
          {(data) => (
            <>
              {data.alert ? (
                <Card tone="rouge" gap={8}>
                  <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                    <IconBox icon={Tornado} tone="rouge" size={44} />
                    <View style={{ flex: 1 }}>
                      <T style={{ fontFamily: fonts.semibold, fontSize: 15, color: colors.rougeInk }}>
                        Alerte {LEVEL_LABEL[data.alert.level] ?? data.alert.level}
                        {data.alert.name ? ` · ${data.alert.name}` : ""}
                      </T>
                      <T v="xs" c="text3">
                        Depuis le {dateHeure(data.alert.startsAt)}
                      </T>
                    </View>
                  </View>
                  <T v="small">{data.alert.message}</T>
                </Card>
              ) : (
                <Alert tone="emeraude" icon={CheckCircle2} title="Aucune alerte en cours">
                  Les cours ont lieu normalement. En cas d'alerte, vous serez prévenu·e par notification.
                </Alert>
              )}

              {!canTrigger ? (
                <Card tone="sunk" gap={8}>
                  <T v="h3">Consignes en cas d'alerte</T>
                  <T v="small" c="text2">
                    Pré-alerte : préparez-vous à suivre les cours à distance.{"\n"}Alerte orange : les déplacements sont déconseillés, les cours passent en général à distance.{"\n"}Alerte rouge : confinement, le centre est fermé. Restez à l'abri et suivez les consignes de la préfecture.
                  </T>
                </Card>
              ) : (
                <>
                  <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                    <IconBox icon={Tornado} tone="rouge" size={48} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <T v="h3">Niveau annoncé par la préfecture</T>
                      <T v="small" c="text3">
                        Appliqué à tout l'espace · {jourLong(day).toLowerCase()}
                      </T>
                    </View>
                  </View>
                  <HScroll>
                    {days.map((d, i) => (
                      <Pill key={d} label={i === 0 ? "Aujourd'hui" : i === 1 ? "Demain" : jourLong(d)} on={d === day} onPress={() => setDay(d)} />
                    ))}
                  </HScroll>
                  <Seg
                    options={[
                      { key: "pre_alerte", label: "Pré-alerte" },
                      { key: "orange", label: "Orange" },
                      { key: "rouge", label: "Rouge" },
                    ]}
                    value={level}
                    onChange={(l) => {
                      setLevel(l);
                      if (l === "rouge") setAction("fermeture");
                    }}
                  />
                  <Alert tone={level === "pre_alerte" ? "roi" : "rouge"} title={level === "rouge" ? "Alerte rouge : confinement, fermeture obligatoire" : level === "orange" ? "Alerte orange : déplacements déconseillés" : "Pré-alerte : préparez la bascule"}>
                    {data.impact ? (
                      <View style={{ flexDirection: "row", flexWrap: "wrap", rowGap: 4 }}>
                        {[pluriel(data.impact.courses, "séance", "séances"), pluriel(data.impact.learners, "apprenant", "apprenants"), pluriel(data.impact.trainers, "formateur", "formateurs"), pluriel(data.impact.employers, "employeur", "employeurs")].map((s) => (
                          <T key={s} v="small" style={{ width: "50%" }}>
                            {s}
                          </T>
                        ))}
                      </View>
                    ) : (
                      "Impact en cours de calcul."
                    )}
                  </Alert>
                  <View style={{ gap: 8 }}>
                    <T v="label">Que fait-on des séances ?</T>
                    <List>
                      {ACTIONS.map((a) => {
                        const disabled = level === "rouge" && a.key !== "fermeture";
                        return (
                          <Row
                            key={a.key}
                            minHeight={56}
                            title={<T style={{ fontSize: 14, fontFamily: fonts.semibold, opacity: disabled ? 0.45 : 1 }}>{a.label}</T>}
                            subtitle={a.sub}
                            right={<Switch value={action === a.key} onChange={() => !disabled && setAction(a.key)} label={a.label} disabled={disabled} />}
                            onPress={disabled ? undefined : () => setAction(a.key)}
                            chevron={false}
                          />
                        );
                      })}
                    </List>
                  </View>
                  <Field label="Message envoyé à tous" hint="Notification et e-mail · apprenants, formateurs, tuteurs">
                    <Input
                      value={message}
                      onChangeText={(v) => {
                        setMessage(v);
                        setEdited(true);
                      }}
                      multiline
                      maxLength={600}
                    />
                  </Field>
                  <Button label="Reformuler avec Boost" variant="softMauve" size="sm" icon={Zap} loading={busy === "boost"} onPress={() => void rewrite()} />
                  {error ? <Alert tone="rouge">{error}</Alert> : null}
                </>
              )}
            </>
          )}
        </Loader>
      </Body>
      {canTrigger ? (
        <Foot>
          <Button
            label={state.data?.impact?.recipients ? `Déclencher et prévenir ${nombre(state.data.impact.recipients)} personnes` : "Déclencher l'alerte"}
            variant="danger"
            icon={Tornado}
            loading={busy === "send"}
            disabled={message.trim().length < 20 || !state.data}
            onPress={confirm}
            haptic
          />
        </Foot>
      ) : null}
    </Screen>
  );
}
