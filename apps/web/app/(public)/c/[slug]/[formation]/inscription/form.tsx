"use client";
import { Alert, Button, Fil, cn } from "@trame/ui";
import { ArrowRight, Check, Clock, FileText, Info, Upload } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { submitPreRegistration, type PreRegistrationState } from "@/lib/public/preregistration";

type Props = {
  slug: string;
  formation: { id: string; slug: string; title: string; kind: string };
  sessions: Array<{ id: string; label: string }>;
  defaultSession: string;
  funds: Array<{ key: string; label: string }>;
  communes: string[];
  aside: ReactNode;
};

const STEPS = ["Identité", "Situation", "Projet & financement", "Pièces", "Récapitulatif"] as const;
const STEP_OF_FIELD: Record<string, number> = {
  lastName: 0, firstName: 0, birthDate: 0, city: 0, email: 0, phone: 0, disability: 0,
  situation: 1, diploma: 1, hasCompany: 1, companyName: 1,
  formationId: 2, sessionId: 2, funding: 2, message: 2,
  consent: 4,
};
const SITUATIONS = [
  { key: "lyceen", label: "Lycéen(ne)" }, { key: "etudiant", label: "Étudiant(e)" }, { key: "demandeur_emploi", label: "Demandeur(se) d'emploi" },
  { key: "salarie", label: "Salarié(e)" }, { key: "autre", label: "Autre situation" },
];
const DIPLOMES = ["Aucun diplôme", "Brevet des collèges", "CAP / BEP", "Bac professionnel", "Bac technologique", "Bac général", "Bac+2 (BTS, BUT, DEUST)", "Bac+3 ou plus"];
const PIECES = [
  { label: "Pièce d'identité", sub: "CNI ou passeport, recto-verso", required: true },
  { label: "CV", sub: "Même court : expériences, stages, jobs d'été", required: true },
  { label: "Dernier diplôme ou relevé de notes", sub: "Bulletins de l'année en cours acceptés", required: true },
  { label: "Carte Vitale ou attestation", sub: "Requise pour le contrat d'apprentissage", required: false },
  { label: "Justificatif RQTH", sub: "Uniquement si vous êtes concerné(e)", required: false },
];
const DRAFT_SKIP = new Set(["consent", "partners", "slug", "formationId", "site_web"]);

export function PreRegistrationForm({ slug, formation, sessions, defaultSession, funds, communes, aside }: Props) {
  const [state, action, pending] = useActionState<PreRegistrationState, FormData>(submitPreRegistration, { ok: false });
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const formRef = useRef<HTMLFormElement>(null);
  const draftKey = `trame:preinscription:${slug}:${formation.slug}`;

  // Restauration du brouillon (sur cet appareil uniquement)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const d = JSON.parse(raw) as { v: Record<string, string>; at: string };
      const el = formRef.current;
      if (!el) return;
      for (const [k, v] of Object.entries(d.v)) {
        const inputs = el.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(`[name="${k}"]`);
        inputs.forEach((i) => {
          if (i instanceof HTMLInputElement && (i.type === "radio" || i.type === "checkbox")) i.checked = i.type === "radio" ? i.value === v : v === "on";
          else i.value = v;
        });
      }
      setValues(d.v);
      setSavedAt(d.at);
    } catch { /* brouillon illisible : ignoré */ }
  }, [draftKey]);

  const snapshot = () => {
    const el = formRef.current;
    if (!el) return {};
    const fd = new FormData(el);
    const v: Record<string, string> = {};
    for (const [k, val] of fd.entries()) if (typeof val === "string" && !DRAFT_SKIP.has(k)) v[k] = val;
    return v;
  };
  const onChange = () => {
    const v = snapshot();
    setValues(v);
    const at = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Indian/Reunion" }).format(new Date());
    try { localStorage.setItem(draftKey, JSON.stringify({ v, at })); setSavedAt(at); } catch { /* stockage plein ou désactivé */ }
  };

  // Erreurs renvoyées par le serveur → étape concernée
  useEffect(() => {
    if (state.ok) { try { localStorage.removeItem(draftKey); } catch { /* */ } window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (state.fieldErrors) {
      setErrors(state.fieldErrors);
      const first = Math.min(...Object.keys(state.fieldErrors).map((k) => STEP_OF_FIELD[k] ?? 0));
      setStep(Number.isFinite(first) ? first : 0);
    }
  }, [state, draftKey]);

  /** Validation de l'étape avant de continuer (messages en français). */
  const validate = (s: number): boolean => {
    const el = formRef.current;
    if (!el) return true;
    const v = snapshot();
    const e: Record<string, string> = {};
    if (s === 0) {
      if (!v.lastName) e.lastName = "Nom requis";
      if (!v.firstName) e.firstName = "Prénom requis";
      if (!v.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email)) e.email = "Adresse e-mail invalide";
      if (!v.phone || v.phone.replace(/\D/g, "").length < 6) e.phone = "Téléphone requis";
    }
    if (s === 1 && (v.hasCompany === "oui") && !v.companyName) e.companyName = "Indiquez le nom de l'entreprise";
    setErrors(e);
    if (Object.keys(e).length) {
      const firstName = Object.keys(e)[0]!;
      el.querySelector<HTMLElement>(`[name="${firstName}"]`)?.focus();
      return false;
    }
    return true;
  };
  const go = (n: number) => { if (n > step && !validate(step)) return; setStep(n); formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); };

  if (state.ok) {
    return (
      <>
        <div className="card card-lg" style={{ gap: 16 }}>
          <div className="row between wrap g8"><span className="eyebrow">Votre parcours</span><span className="xs faint">Étape 3 sur 9</span></div>
          <Fil current="candidature" />
        </div>
        <div className="alert alert-ink anim-pop" role="status">
          <span className="ic-box" style={{ background: "#fff", color: "#0A0A0B", width: 26, height: 26, borderRadius: 8 }}><Check className="i i-sm" aria-hidden="true" /></span>
          <div className="col g2 grow">
            <span className="alert-t">{state.already ? `Vous êtes déjà pré-inscrit(e) à cette formation${state.firstName ? `, ${state.firstName}` : ""}.` : `Pré-inscription envoyée${state.firstName ? `, ${state.firstName}` : ""}.`}</span>
            <span className="small" style={{ opacity: 0.8 }}>
              {state.already ? "Votre dossier est déjà entre les mains de l'équipe d'admission." : <>Un e-mail de confirmation vient de partir à {state.email}.</>} Votre dossier porte le numéro <span className="mono">{state.dossier}</span>.
            </span>
          </div>
        </div>
        <div className="card card-lg anim-rise" style={{ gap: 18 }}>
          <h1 className="h1">Et maintenant ?</h1>
          <div className="grid cols-auto">
            <div className="card-sunk col g8"><span className="ic-box ic-soft-mauve"><Upload className="i" aria-hidden="true" /></span><span className="strong">Déposez vos pièces</span><span className="small muted">Pièce d'identité, CV et dernier diplôme, depuis votre espace candidat (photo acceptée).</span></div>
            <div className="card-sunk col g8"><span className="ic-box ic-soft-roi"><Clock className="i" aria-hidden="true" /></span><span className="strong">Entretien de motivation</span><span className="small muted">L'équipe d'admission vous propose un créneau, sur site ou en visio.</span></div>
            <div className="card-sunk col g8"><span className="ic-box ic-soft"><FileText className="i" aria-hidden="true" /></span><span className="strong">Suivez votre dossier</span><span className="small muted">Chaque étape s'affiche sur Le Fil, dans votre espace candidat.</span></div>
          </div>
          <div className="row g8 wrap">
            <Link className="btn btn-primary btn-lg" href={`/connexion?espace=${encodeURIComponent(slug)}&retour=${encodeURIComponent("/portail/candidat")}`}>Accéder à mon espace candidat<ArrowRight className="i i-sm" aria-hidden="true" /></Link>
            <Link className="btn btn-lg" href={`/c/${slug}`}>Retour au catalogue</Link>
          </div>
          <p className="xs faint">Pour vous connecter, saisissez votre adresse e-mail : un code à usage unique vous est envoyé. Aucun mot de passe à retenir.</p>
        </div>
      </>
    );
  }

  const fv = (k: string) => values[k] ?? "";
  const err = (k: string) => (errors[k] ? <span className="hint c-rouge" id={`${k}-err`}>{errors[k]}</span> : null);
  const aria = (k: string) => (errors[k] ? { "aria-invalid": true as const, "aria-describedby": `${k}-err` } : {});

  return (
    <>
      <div className="card card-lg" style={{ gap: 16 }}>
        <div className="row between wrap g8"><span className="eyebrow">Votre parcours</span><span className="xs faint">Étape 2 sur 9</span></div>
        <Fil current="preinscription" />
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
        <form ref={formRef} action={action} onChange={onChange} noValidate className="card card-lg" style={{ flex: "999 1 560px", padding: 0, gap: 0, scrollMarginTop: 16 }} aria-labelledby="preinscription-titre">
          <input type="hidden" name="slug" value={slug} />
          <input type="hidden" name="formationId" value={formation.id} />
          <div aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1, overflow: "hidden" }}>
            <label htmlFor="site_web">Ne pas remplir</label><input id="site_web" name="site_web" tabIndex={-1} autoComplete="off" />
          </div>
          <div style={{ padding: "24px clamp(18px, 4vw, 28px) 0", display: "flex", flexDirection: "column", gap: 16 }}>
            <div className="col g4">
              <h1 className="h1" id="preinscription-titre">Pré-inscription</h1>
              <p className="muted">Gratuite et sans engagement. Vos réponses sont enregistrées sur cet appareil au fur et à mesure.</p>
            </div>
            <ol className="tabs" style={{ margin: 0, padding: 0, listStyle: "none" }}>
              {STEPS.map((label, i) => (
                <li key={label}>
                  <button className={cn("tab", i === step && "on")} type="button" onClick={() => go(i)} aria-current={i === step ? "step" : undefined}>
                    <span className={cn("avatar", i <= step && "avatar-ink")} style={{ width: 20, height: 20, fontSize: 10.5 }} aria-hidden="true">{i < step ? "✓" : i + 1}</span>{label}
                  </button>
                </li>
              ))}
            </ol>
          </div>

          <div style={{ padding: "24px clamp(18px, 4vw, 28px)", display: "flex", flexDirection: "column", gap: 18, minHeight: 460 }}>
            {state.error && !state.ok ? <Alert tone="rouge" title={state.error} /> : null}

            <fieldset hidden={step !== 0} className="col g16 anim-rise" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="h3" style={{ marginBottom: 16 }}>Qui êtes-vous ?</legend>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
                <div className="field"><label className="label" htmlFor="lastName">Nom</label><input id="lastName" name="lastName" className="input" autoComplete="family-name" required {...aria("lastName")} />{err("lastName")}</div>
                <div className="field"><label className="label" htmlFor="firstName">Prénom</label><input id="firstName" name="firstName" className="input" autoComplete="given-name" required {...aria("firstName")} />{err("firstName")}</div>
                <div className="field"><label className="label" htmlFor="birthDate">Date de naissance</label><input id="birthDate" name="birthDate" type="date" className="input" autoComplete="bday" max={new Date().toISOString().slice(0, 10)} {...aria("birthDate")} />{err("birthDate")}</div>
                <div className="field">
                  <label className="label" htmlFor="city">Commune de résidence</label>
                  <select id="city" name="city" className="select" defaultValue="">
                    <option value="">Choisir…</option>
                    {communes.map((c) => <option key={c} value={c}>{c}</option>)}
                    <option value="Hors de La Réunion">Hors de La Réunion</option>
                  </select>
                </div>
                <div className="field"><label className="label" htmlFor="email">E-mail</label><input id="email" name="email" type="email" className="input" autoComplete="email" inputMode="email" required {...aria("email")} />{errors.email ? err("email") : <span className="hint">Il servira à vous connecter à votre espace candidat.</span>}</div>
                <div className="field"><label className="label" htmlFor="phone">Téléphone mobile</label><input id="phone" name="phone" type="tel" className="input" autoComplete="tel" inputMode="tel" placeholder="0692 00 00 00" required {...aria("phone")} />{err("phone")}</div>
              </div>
              <label className="check"><input type="checkbox" name="disability" />Je bénéficie d'une reconnaissance de handicap (RQTH) ou j'ai besoin d'aménagements</label>
              <p className="xs faint">Cette information reste confidentielle et n'est partagée qu'avec le référent handicap du centre.</p>
            </fieldset>

            <fieldset hidden={step !== 1} className="col g16 anim-rise" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="h3" style={{ marginBottom: 16 }}>Votre situation actuelle</legend>
              <div className="grid cols-auto-s" role="radiogroup" aria-label="Situation">
                {SITUATIONS.map((o, i) => (
                  <label key={o.key} className="card card-tight choice" style={{ flexDirection: "row", gap: 10, alignItems: "center", boxShadow: "none" }}>
                    <input type="radio" name="situation" value={o.key} defaultChecked={i === 0} style={{ accentColor: "var(--ink)" }} /><span className="small strong">{o.label}</span>
                  </label>
                ))}
              </div>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
                <div className="field">
                  <label className="label" htmlFor="diploma">Dernier diplôme obtenu</label>
                  <select id="diploma" name="diploma" className="select" defaultValue="">{[<option key="" value="">Choisir…</option>, ...DIPLOMES.map((d) => <option key={d} value={d}>{d}</option>)]}</select>
                </div>
                {formation.kind !== "continue" ? (
                  <div className="field">
                    <label className="label" htmlFor="hasCompany">Avez-vous déjà une entreprise d'accueil ?</label>
                    <select id="hasCompany" name="hasCompany" className="select" defaultValue="non">
                      <option value="non">Non, je cherche une entreprise</option>
                      <option value="oui">Oui, une entreprise est d'accord</option>
                      <option value="pistes">J'ai des pistes</option>
                    </select>
                  </div>
                ) : <input type="hidden" name="hasCompany" value="non" />}
                {fv("hasCompany") === "oui" || fv("hasCompany") === "pistes" ? (
                  <div className="field"><label className="label" htmlFor="companyName">Nom de l'entreprise</label><input id="companyName" name="companyName" className="input" autoComplete="organization" {...aria("companyName")} />{err("companyName")}</div>
                ) : null}
              </div>
              {formation.kind !== "continue" && fv("hasCompany") !== "oui" ? (
                <Alert tone="roi" icon={Info}>Pas encore d'entreprise ? Pas d'inquiétude : vous pouvez signer votre contrat jusqu'à 3 mois après la rentrée, et l'équipe vous accompagne dans la recherche.</Alert>
              ) : null}
            </fieldset>

            <fieldset hidden={step !== 2} className="col g16 anim-rise" style={{ border: 0, padding: 0, margin: 0 }}>
              <legend className="h3" style={{ marginBottom: 16 }}>Votre projet et son financement</legend>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
                <div className="field"><span className="label">Formation</span><span className="input" style={{ display: "flex", alignItems: "center", background: "var(--bg-2)" }}>{formation.title}</span></div>
                <div className="field">
                  <label className="label" htmlFor="sessionId">Session</label>
                  <select id="sessionId" name="sessionId" className="select" defaultValue={defaultSession}>
                    {sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                    <option value="">Je ne sais pas encore</option>
                  </select>
                </div>
              </div>
              <fieldset style={{ border: 0, padding: 0, margin: 0 }} className="col g8">
                <legend className="label" style={{ marginBottom: 8 }}>Comment pensez-vous financer votre formation ?</legend>
                <div className="row g8 wrap">
                  {[...funds, { key: "", label: "Je ne sais pas encore" }].map((f) => {
                    const on = (values.funding ?? funds[0]?.key ?? "") === f.key;
                    return (
                      <label key={f.key || "inconnu"} className={cn("chip tap", on && "on")} style={{ cursor: "pointer" }}>
                        <input type="radio" name="funding" value={f.key} className="sr-only" defaultChecked={f.key === funds[0]?.key} />{f.label}
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <div className="field">
                <label className="label" htmlFor="message">Votre motivation en quelques lignes <span className="faint">(facultatif)</span></label>
                <textarea id="message" name="message" className="textarea" maxLength={2000} placeholder="Ce qui vous attire dans ce métier, vos expériences (stages, jobs d'été, bénévolat)…" />
              </div>
            </fieldset>

            <div hidden={step !== 3} className="col g16 anim-rise">
              <h2 className="h3">Vos pièces justificatives</h2>
              <p className="small muted">Vous les déposerez depuis votre espace candidat, juste après l'envoi de ce formulaire : PDF, JPG ou simple photo prise avec votre téléphone.</p>
              <div className="col g8">
                {PIECES.map((d) => (
                  <div key={d.label} className="card card-tight" style={{ flexDirection: "row", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                    <span className={cn("ic-box", d.required ? "ic-soft-roi" : "ic-soft")}><Upload className="i" aria-hidden="true" /></span>
                    <div className="col grow" style={{ minWidth: 180 }}><span className="strong small">{d.label}</span><span className="xs muted">{d.sub}</span></div>
                    <span className={cn("badge", d.required && "badge-roi")}>{d.required ? "À préparer" : "Facultatif"}</span>
                  </div>
                ))}
              </div>
            </div>

            <div hidden={step !== 4} className="col g16">
              <h2 className="h3">Récapitulatif</h2>
              <div className="grid cols-auto">
                {[
                  { title: "Identité", body: `${fv("firstName")} ${fv("lastName")}${fv("birthDate") ? ` · né(e) le ${fv("birthDate").split("-").reverse().join("/")}` : ""}\n${[fv("city"), fv("phone")].filter(Boolean).join(" · ")}\n${fv("email")}`, s: 0 },
                  { title: "Situation", body: `${SITUATIONS.find((x) => x.key === (fv("situation") || "lyceen"))?.label ?? ""}${fv("diploma") ? ` — ${fv("diploma")}` : ""}\n${formation.kind === "continue" ? "" : fv("hasCompany") === "oui" ? `Entreprise : ${fv("companyName")}` : fv("hasCompany") === "pistes" ? "Pistes d'entreprise" : "En recherche d'entreprise"}`, s: 1 },
                  { title: "Projet", body: `${formation.title}\n${sessions.find((x) => x.id === (values.sessionId ?? defaultSession))?.label ?? "Session à définir"}\nFinancement : ${[...funds].find((x) => x.key === (values.funding ?? funds[0]?.key))?.label ?? "à définir"}`, s: 2 },
                  { title: "Pièces", body: "3 pièces à déposer après l'envoi\ndepuis votre espace candidat", s: 3 },
                ].map((r) => (
                  <div key={r.title} className="card-sunk col g6">
                    <div className="row between"><span className="eyebrow">{r.title}</span><button className="btn btn-ghost btn-sm" type="button" onClick={() => setStep(r.s)}>Modifier</button></div>
                    <span className="small" style={{ whiteSpace: "pre-line" }}>{r.body.trim() || "—"}</span>
                  </div>
                ))}
              </div>
              <label className="check" style={{ alignItems: "flex-start" }}><input type="checkbox" name="consent" style={{ marginTop: 2 }} {...aria("consent")} /><span>J'accepte que le centre traite mes données pour étudier ma candidature (<Link href="/mentions-legales#donnees" target="_blank">politique de confidentialité</Link>).</span></label>
              {err("consent")}
              <label className="check" style={{ alignItems: "flex-start" }}><input type="checkbox" name="partners" style={{ marginTop: 2 }} /><span>J'accepte que mon profil soit proposé aux entreprises partenaires qui recrutent.</span></label>
            </div>
          </div>

          <div className="row between wrap g12 glass-foot">
            <span className="row g6 xs faint" aria-live="polite"><Clock className="i i-sm" aria-hidden="true" />{savedAt ? `Brouillon enregistré à ${savedAt}` : "Brouillon enregistré sur cet appareil"}</span>
            <div className="row g8">
              {step > 0 ? <button className="btn" type="button" onClick={() => go(step - 1)}>Retour</button> : null}
              {step < STEPS.length - 1
                ? <button className="btn btn-primary" type="button" onClick={() => go(step + 1)}>Continuer<ArrowRight className="i i-sm" aria-hidden="true" /></button>
                : <Button variant="primary" type="submit" loading={pending}>Envoyer ma pré-inscription</Button>}
            </div>
          </div>
        </form>
        {aside}
      </div>
    </>
  );
}
