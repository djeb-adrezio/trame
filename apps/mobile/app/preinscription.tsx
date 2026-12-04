import { useLocalSearchParams, useRouter } from "expo-router";
import { Check } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import Animated, { FadeIn, ReduceMotion, SlideInRight } from "react-native-reanimated";
import type { PreRegistrationResponse, PublicCatalogueResponse } from "@api/types";
import { FilBar } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Checkbox, Seg } from "@/components/Controls";
import { Alert, Loader } from "@/components/Feedback";
import { Field, Input } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { IconBox, Section } from "@/components/List";
import { Body, Foot, HeaderBar, Screen } from "@/components/Screen";
import { T } from "@/components/Text";
import { api, ApiError, useApi } from "@/lib/api";
import { EMAIL_RE } from "@/lib/authErrors";
import { CATALOGUE_SLUG } from "@/lib/config";
import { dateLongue } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { colors, fonts, motion } from "@/theme";

/** Volet d'une étape : glisse depuis la droite à ressort (simple fondu si animations réduites). */
function StepPane({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const [entering] = useState(() =>
    reduce
      ? FadeIn.duration(150)
      : SlideInRight.springify().damping(motion.sheet.damping).stiffness(motion.sheet.stiffness).mass(motion.sheet.mass).reduceMotion(ReduceMotion.System),
  );
  return (
    <Animated.View entering={entering} style={{ gap: 16 }}>
      {children}
    </Animated.View>
  );
}

const SITUATIONS = [
  { key: "lyceen", label: "Lycéen·ne" },
  { key: "etudiant", label: "Étudiant·e" },
  { key: "demandeur_emploi", label: "Demandeur·se d'emploi" },
  { key: "salarie", label: "Salarié·e" },
  { key: "autre", label: "Autre situation" },
] as const;
type Situation = (typeof SITUATIONS)[number]["key"];

/** « 14/03/2007 » → « 2007-03-14 » (null si la date est invalide). */
function isoBirth(v: string): string | null {
  const m = v.trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCDate() !== d || date.getUTCMonth() !== mo - 1 || y < 1930 || y > new Date().getFullYear() - 14) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Masque de saisie JJ/MM/AAAA. */
function maskDate(v: string) {
  const d = v.replace(/\D/g, "").slice(0, 8);
  return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join("/");
}

/** Pré-inscription en 3 étapes (maquette PreInscription), sans compte. */
export default function PreInscription() {
  const router = useRouter();
  const { formation: slug } = useLocalSearchParams<{ formation?: string }>();
  const state = useApi<PublicCatalogueResponse>(`/public/catalogue/${CATALOGUE_SLUG}`);
  const f = state.data?.formations.find((x) => x.slug === slug) ?? null;
  const org = state.data?.org;
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", phone: "", birth: "", city: "", companyName: "", message: "" });
  const [situation, setSituation] = useState<Situation>("lyceen");
  const [company, setCompany] = useState<"yes" | "search" | "no">("search");
  const [disability, setDisability] = useState(false);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PreRegistrationResponse | null>(null);
  const submitting = useRef(false);

  // Retours haptiques des résultats : erreur d'envoi ou de saisie, pré-inscription reçue.
  const invalid = Object.values(errors).some(Boolean);
  useEffect(() => {
    if (error || invalid) haptic.error();
  }, [error, invalid]);
  useEffect(() => {
    if (step === 3) haptic.success();
  }, [step]);

  const set = (k: keyof typeof form) => (v: string) => {
    setForm((x) => ({ ...x, [k]: k === "birth" ? maskDate(v) : v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: "" }));
  };

  function check1() {
    const e: Record<string, string> = {};
    if (!form.firstName.trim()) e.firstName = "Prénom requis.";
    if (!form.lastName.trim()) e.lastName = "Nom requis.";
    if (!EMAIL_RE.test(form.email.trim())) e.email = "Adresse e-mail invalide.";
    if (form.phone.replace(/\D/g, "").length < 9) e.phone = "Numéro de téléphone incomplet.";
    if (form.birth && !isoBirth(form.birth)) e.birth = "Date attendue au format JJ/MM/AAAA.";
    setErrors(e);
    return !Object.values(e).some(Boolean);
  }

  async function submit() {
    if (!f || submitting.current) return;
    if (!consent) {
      setError("Cochez la case d'accord pour envoyer votre pré-inscription.");
      return;
    }
    submitting.current = true;
    setBusy(true);
    setError(null);
    try {
      const res = await api<PreRegistrationResponse>("/public/preinscription", {
        auth: false,
        body: {
          formationId: f.id,
          sessionId: f.nextSession?.id,
          firstName: form.firstName.trim(),
          lastName: form.lastName.trim(),
          email: form.email.trim().toLowerCase(),
          phone: form.phone.trim(),
          birthDate: isoBirth(form.birth) ?? undefined,
          city: form.city.trim() || undefined,
          situation,
          hasCompany: company === "yes",
          companyName: company === "yes" ? form.companyName.trim() || undefined : undefined,
          disability,
          message: form.message.trim() || undefined,
          consent: true,
        },
      });
      setResult(res);
      setStep(3);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "L'envoi a échoué. Réessayez.");
    } finally {
      setBusy(false);
      submitting.current = false;
    }
  }

  const subtitle = f ? [f.nextSession ? `rentrée ${dateLongue(f.nextSession.startDate)}` : null, f.nextSession?.city ?? f.cities[0]].filter(Boolean).join(" · ") : "";

  return (
    <Screen keyboard>
      <HeaderBar
        title={`Étape ${step} sur 3`}
        subtle
        right={null}
        onBack={() => (step === 2 ? setStep(1) : router.back())}
        backLabel={step === 2 ? "Étape précédente" : "Fermer"}
        accessory={<FilBar index={step === 3 ? 3 : step - 1} total={3} />}
      />
      <Body gap={16}>
        <Loader state={state} rows={3}>
          {() => (
            <StepPane key={f ? step : "introuvable"}>
              {!f ? (
              <Alert tone="rouge" title="Formation introuvable">
                Revenez au catalogue pour choisir une formation.
              </Alert>
            ) : step === 1 ? (
              <>
                <View style={{ gap: 6 }}>
                  <T v="mTitle" style={{ fontSize: 25, lineHeight: 28 }} accessibilityRole="header">
                    Faisons connaissance
                  </T>
                  <T v="small" c="text3">
                    {f.title}
                    {subtitle ? ` · ${subtitle}` : ""}
                  </T>
                </View>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Field label="Prénom" error={errors.firstName}>
                      <Input value={form.firstName} onChangeText={set("firstName")} autoComplete="given-name" textContentType="givenName" height={52} invalid={!!errors.firstName} />
                    </Field>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field label="Nom" error={errors.lastName}>
                      <Input value={form.lastName} onChangeText={set("lastName")} autoComplete="family-name" textContentType="familyName" height={52} invalid={!!errors.lastName} />
                    </Field>
                  </View>
                </View>
                <Field label="E-mail" error={errors.email}>
                  <Input value={form.email} onChangeText={set("email")} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" textContentType="emailAddress" height={52} invalid={!!errors.email} />
                </Field>
                <Field label="Téléphone" error={errors.phone}>
                  <Input value={form.phone} onChangeText={set("phone")} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="0692 00 00 00" height={52} invalid={!!errors.phone} />
                </Field>
                <Field label="Date de naissance" optional error={errors.birth}>
                  <Input value={form.birth} onChangeText={set("birth")} keyboardType="number-pad" placeholder="JJ/MM/AAAA" maxLength={10} height={52} invalid={!!errors.birth} />
                </Field>
                <T v="xs" c="text4">
                  Vos données servent uniquement à traiter votre candidature chez {org?.name ?? "le centre"}.
                </T>
              </>
            ) : step === 2 ? (
              <>
                <T v="mTitle" style={{ fontSize: 25, lineHeight: 28 }} accessibilityRole="header">
                  Votre situation
                </T>
                <View style={{ gap: 8 }}>
                  <T v="label">Aujourd'hui, vous êtes…</T>
                  {SITUATIONS.map((s) => (
                    <Button key={s.key} label={s.label} variant={situation === s.key ? "primary" : "secondary"} size="md" align="left" onPress={() => setSituation(s.key)} accessibilityLabel={`${s.label}${situation === s.key ? ", sélectionné" : ""}`} />
                  ))}
                </View>
                <View style={{ gap: 8 }}>
                  <T v="label">Avez-vous déjà une entreprise d'accueil ?</T>
                  <Seg
                    options={[
                      { key: "yes", label: "Oui" },
                      { key: "search", label: "Je cherche" },
                      { key: "no", label: "Non" },
                    ]}
                    value={company}
                    onChange={setCompany}
                  />
                  {company === "yes" ? (
                    <Field label="Nom de l'entreprise" optional>
                      <Input value={form.companyName} onChangeText={set("companyName")} height={52} />
                    </Field>
                  ) : f.kind !== "continue" ? (
                    <T v="xs" c="text3">
                      Pas d'inquiétude : notre équipe relations entreprises vous proposera des offres d'alternance.
                    </T>
                  ) : null}
                </View>
                <Field label="Commune" optional>
                  <Input value={form.city} onChangeText={set("city")} autoComplete="postal-address-locality" height={52} placeholder="Saint-Pierre, Le Tampon…" />
                </Field>
                <Field label="Un mot sur votre projet" optional>
                  <Input value={form.message} onChangeText={set("message")} multiline maxLength={2000} />
                </Field>
                <Checkbox value={disability} onChange={setDisability} label="Je souhaite échanger avec le référent handicap (aménagements)." />
                <Checkbox value={consent} onChange={setConsent} label={`J'accepte que ${org?.name ?? "le centre"} utilise ces informations pour traiter ma candidature.`} />
                {error ? <Alert tone="rouge">{error}</Alert> : null}
              </>
            ) : (
              <>
                <IconBox icon={Check} tone="emeraude" size={56} />
                <View style={{ gap: 6 }}>
                  <T v="mTitle" style={{ fontSize: 25, lineHeight: 28 }} accessibilityRole="header">
                    {result?.already ? "Pré-inscription déjà reçue" : "Pré-inscription envoyée"}
                  </T>
                  <T v="small" c="text3">
                    {result?.already ? `Votre demande pour ${result.formationTitle} était déjà enregistrée : nos équipes reviennent vers vous.` : "Un e-mail de confirmation vient de partir. Suivez votre candidature pas à pas, ici même."}
                  </T>
                </View>
                <Card gap={12}>
                  <Section title="Votre fil" />
                  <Step done label="Pré-inscription" right="Aujourd'hui" />
                  <Step now label="Test de positionnement" right="À faire · 20 min" />
                  <Step label="Entretien de motivation" />
                  <Step label="Admission" />
                </Card>
              </>
            )}
            </StepPane>
          )}
        </Loader>
      </Body>
      <Foot>
        {step === 3 ? (
          <Button label="Créer mon accès et passer le test" variant="primary" onPress={() => router.replace({ pathname: "/connexion", params: { email: form.email.trim().toLowerCase() } })} haptic />
        ) : (
          <View style={{ flexDirection: "row", gap: 8 }}>
            {step === 2 ? <Button label="Retour" style={{ width: 110 }} onPress={() => setStep(1)} /> : null}
            <Button
              label={step === 2 ? "Envoyer ma pré-inscription" : "Continuer"}
              variant="primary"
              grow
              loading={busy}
              disabled={!f}
              onPress={() => {
                if (step === 1) {
                  if (check1()) setStep(2);
                } else void submit();
              }}
              haptic
            />
          </View>
        )}
      </Foot>
    </Screen>
  );
}

function Step({ label, right, done, now }: { label: string; right?: string; done?: boolean; now?: boolean }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: done ? colors.ink : now ? colors.mauveTint : colors.bg,
          borderWidth: done ? 0 : 2,
          borderColor: now ? colors.mauve : colors.line,
        }}
      >
        {done ? <Icon as={Check} size={12} color={colors.onInk} strokeWidth={3} /> : now ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.mauve }} /> : null}
      </View>
      <T v="small" style={{ fontFamily: done || now ? fonts.semibold : fonts.regular, color: now ? colors.mauve : done ? colors.text : colors.text4, flex: 1 }}>
        {label}
      </T>
      {right ? (
        <T v="xs" c="text4">
          {right}
        </T>
      ) : null}
    </View>
  );
}

