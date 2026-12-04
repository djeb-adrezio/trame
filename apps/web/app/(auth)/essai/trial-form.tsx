"use client";
import { Button } from "@trame/ui";
import { Check } from "lucide-react";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { PasswordStrength } from "@/lib/public/password-strength";
import type { CentreType } from "@/lib/public/tenants";
import { createTrial, type TrialState } from "./actions";

const STEPS = ["Votre centre", "Votre compte", "Récapitulatif"] as const;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

type Props = {
  signedIn: { name: string; email: string } | null;
  communes: { name: string; region: string }[];
  types: { key: CentreType; label: string; hint: string }[];
  endDate: string;
  modules: string[];
};

export function TrialForm({ signedIn, communes, types, endDate, modules }: Props) {
  const [state, action, pending] = useActionState<TrialState, FormData>(createTrial, { ok: false });
  const [step, setStep] = useState(0);
  const [v, setV] = useState({ centre: "", type: "" as CentreType | "", ville: "", telephone: "", prenom: "", nom: "", email: "", motdepasse: "", cgu: false });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const headingRef = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);

  useEffect(() => {
    if (state.fieldErrors) setErrors(state.fieldErrors);
    if (state.step) setStep(state.step - 1);
  }, [state]);
  useEffect(() => { if (first.current) { first.current = false; return; } headingRef.current?.focus(); }, [step]);

  const set = <K extends keyof typeof v>(k: K, val: (typeof v)[K]) => { setV((o) => ({ ...o, [k]: val })); if (errors[k]) setErrors((e) => { const n = { ...e }; delete n[k]; return n; }); };

  function check(s: number): boolean {
    const e: Record<string, string> = {};
    if (s === 0) {
      if (v.centre.trim().length < 2) e.centre = "Indiquez le nom du centre.";
      if (!v.type) e.type = "Choisissez le type de centre.";
      if (!v.ville) e.ville = "Choisissez la commune du siège.";
    }
    if (s === 1 && !signedIn) {
      if (!v.prenom.trim()) e.prenom = "Indiquez votre prénom.";
      if (!v.nom.trim()) e.nom = "Indiquez votre nom.";
      if (!EMAIL_RE.test(v.email.trim())) e.email = "Adresse e-mail invalide.";
      if (v.motdepasse.length < 8) e.motdepasse = "8 caractères au minimum.";
    }
    setErrors(e);
    if (Object.keys(e).length) {
      const firstKey = Object.keys(e)[0]!;
      window.setTimeout(() => document.getElementById(`f-${firstKey}`)?.focus(), 0);
      return false;
    }
    return true;
  }

  const err = (k: string) => errors[k] ? <span id={`e-${k}`} className="hint c-rouge">{errors[k]}</span> : null;
  const aria = (k: string) => ({ "aria-invalid": !!errors[k] || undefined, "aria-describedby": errors[k] ? `e-${k}` : undefined });
  const typeLabel = types.find((t) => t.key === v.type)?.label ?? "—";
  const regions = ["Nord", "Est", "Ouest", "Sud"];

  return (
    <>
      <div className="col g8" style={{ width: "100%", maxWidth: 880 }}>
        <div className="row g6" aria-hidden="true">
          {STEPS.map((n, i) => <span key={n} className="progress" style={{ height: 4 }}><span style={{ width: i <= step ? "100%" : "0%" }} /></span>)}
        </div>
        <span className="xs faint">Étape {step + 1} sur 3 · {STEPS[step]}</span>
      </div>

      <form action={action} className="card" style={{ width: "100%", maxWidth: 880, padding: 32, gap: 24 }} noValidate
        onSubmit={(e) => { if (step < 2) { e.preventDefault(); if (check(step)) setStep(step + 1); } else if (!check(0) || !check(1)) { e.preventDefault(); } }}>
        {state.error && !pending ? <div className="alert alert-rouge" role="alert">{state.error}{state.fieldErrors?.email && !signedIn ? <> <Link href={`/connexion?email=${encodeURIComponent(v.email.trim())}&retour=%2Fessai`}>Me connecter</Link></> : null}</div> : null}
        <div aria-hidden="true" style={{ position: "absolute", left: -9999, width: 1, height: 1, overflow: "hidden" }}>
          <label>Site web<input name="site_web" tabIndex={-1} autoComplete="off" /></label>
        </div>

        {/* Étape 1 */}
        <div className="col g20" hidden={step !== 0}>
          <div className="col g6">
            <h1 className="h1" tabIndex={-1} ref={step === 0 ? headingRef : undefined} style={{ outline: "none" }}>Créez l'espace de votre centre</h1>
            <p className="muted">14 jours d'essai gratuit, avec toutes les fonctionnalités de l'offre Pro. Vous pourrez tout modifier ensuite dans les paramètres.</p>
          </div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))" }}>
            <div className="field">
              <label className="label" htmlFor="f-centre">Nom du centre</label>
              <input id="f-centre" name="centre" className="input" autoComplete="organization" maxLength={80} value={v.centre} onChange={(e) => set("centre", e.target.value)} placeholder="Ex. : Lékol Pro" {...aria("centre")} />
              {err("centre") ?? <span className="hint">Tel qu'il apparaîtra sur votre catalogue et vos documents.</span>}
            </div>
            <div className="field">
              <label className="label" htmlFor="f-ville">Commune du siège</label>
              <select id="f-ville" name="ville" className="select" value={v.ville} onChange={(e) => set("ville", e.target.value)} {...aria("ville")}>
                <option value="">Choisir une commune</option>
                {regions.map((r) => (
                  <optgroup key={r} label={r}>
                    {communes.filter((c) => c.region === r).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
                  </optgroup>
                ))}
              </select>
              {err("ville")}
            </div>
          </div>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }} aria-describedby={errors.type ? "e-type" : undefined}>
            <legend className="label" style={{ marginBottom: 8 }}>Type de centre</legend>
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 10 }}>
              {types.map((t, i) => (
                <label key={t.key} className="card card-tight" style={{ cursor: "pointer", gap: 4, outline: v.type === t.key ? "2px solid var(--ink)" : undefined, outlineOffset: -1 }}>
                  <span className="row g8">
                    <input id={i === 0 ? "f-type" : undefined} type="radio" name="type" value={t.key} checked={v.type === t.key} onChange={() => set("type", t.key)} style={{ accentColor: "var(--ink)" }} />
                    <span className="strong">{t.label}</span>
                  </span>
                  <span className="xs muted">{t.hint}</span>
                </label>
              ))}
            </div>
            {err("type")}
          </fieldset>
          <div className="field" style={{ maxWidth: 360 }}>
            <label className="label" htmlFor="f-telephone">Téléphone du centre <span className="faint">(facultatif)</span></label>
            <input id="f-telephone" name="telephone" className="input" type="tel" autoComplete="tel" value={v.telephone} onChange={(e) => set("telephone", e.target.value)} placeholder="0262 00 00 00" {...aria("telephone")} />
            {err("telephone")}
          </div>
        </div>

        {/* Étape 2 */}
        <div className="col g20" hidden={step !== 1}>
          <div className="col g6">
            <h2 className="h1" tabIndex={-1} ref={step === 1 ? headingRef : undefined} style={{ outline: "none" }}>Votre compte</h2>
            <p className="muted">Vous serez propriétaire de l'espace : vous pourrez ensuite inviter votre équipe, vos formateurs et vos apprenants.</p>
          </div>
          {signedIn ? (
            <div className="card-sunk col g4">
              <span className="xs faint">L'espace sera rattaché à votre compte</span>
              <span className="strong">{signedIn.name || signedIn.email}</span>
              <span className="small muted">{signedIn.email}</span>
            </div>
          ) : (
            <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
              <div className="field">
                <label className="label" htmlFor="f-prenom">Prénom</label>
                <input id="f-prenom" name="prenom" className="input" autoComplete="given-name" value={v.prenom} onChange={(e) => set("prenom", e.target.value)} {...aria("prenom")} />
                {err("prenom")}
              </div>
              <div className="field">
                <label className="label" htmlFor="f-nom">Nom</label>
                <input id="f-nom" name="nom" className="input" autoComplete="family-name" value={v.nom} onChange={(e) => set("nom", e.target.value)} {...aria("nom")} />
                {err("nom")}
              </div>
              <div className="field">
                <label className="label" htmlFor="f-email">Adresse e-mail professionnelle</label>
                <input id="f-email" name="email" type="email" className="input" autoComplete="email" value={v.email} onChange={(e) => set("email", e.target.value)} placeholder="prenom@moncentre.re" {...aria("email")} />
                {err("email")}
              </div>
              <div className="field">
                <label className="label" htmlFor="f-motdepasse">Mot de passe</label>
                <input id="f-motdepasse" name="motdepasse" type="password" className="input" autoComplete="new-password" value={v.motdepasse} onChange={(e) => set("motdepasse", e.target.value)} {...aria("motdepasse")} />
                {err("motdepasse") ?? <PasswordStrength value={v.motdepasse} />}
              </div>
            </div>
          )}
        </div>

        {/* Étape 3 */}
        <div className="col g20" hidden={step !== 2}>
          <div className="col g6">
            <h2 className="h1" tabIndex={-1} ref={step === 2 ? headingRef : undefined} style={{ outline: "none" }}>Tout est prêt</h2>
            <p className="muted">Vérifiez les informations, puis ouvrez votre espace. L'essai court jusqu'au <span className="strong" style={{ color: "var(--text)" }}>{endDate}</span>.</p>
          </div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 10 }}>
            <div className="card-sunk col g2"><span className="xs faint">Centre</span><span className="strong">{v.centre || "—"}</span><span className="small muted">{typeLabel} · {v.ville || "—"}</span></div>
            <div className="card-sunk col g2"><span className="xs faint">Propriétaire</span><span className="strong">{signedIn ? signedIn.name || signedIn.email : `${v.prenom} ${v.nom}`.trim() || "—"}</span><span className="small muted">{signedIn ? signedIn.email : v.email || "—"}</span></div>
          </div>
          <div className="col g8">
            <span className="eyebrow">Inclus pendant l'essai</span>
            <ul className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 8, listStyle: "none", margin: 0, padding: 0 }}>
              {modules.map((m) => <li key={m} className="row g8 small"><Check className="i i-sm c-emeraude" aria-hidden="true" />{m}</li>)}
              <li className="row g8 small"><Check className="i i-sm c-emeraude" aria-hidden="true" />Portails apprenant, entreprise, formateur et candidat</li>
            </ul>
          </div>
          <div className="field">
            <label className="check"><input id="f-cgu" type="checkbox" name="cgu" checked={v.cgu} onChange={(e) => set("cgu", e.target.checked)} {...aria("cgu")} />J'accepte les <Link href="/mentions-legales" target="_blank">conditions d'utilisation et la politique de confidentialité</Link>.</label>
            {err("cgu")}
          </div>
        </div>

        <div className="row between wrap g12" style={{ borderTop: "1px solid var(--line)", paddingTop: 20 }}>
          {step > 0 ? <button className="btn" type="button" onClick={() => setStep(step - 1)} disabled={pending}>Retour</button> : <Link className="btn btn-ghost" href="/tarifs">Voir les offres</Link>}
          {step < 2
            ? <button className="btn btn-primary" type="submit">Continuer</button>
            : <Button type="submit" variant="primary" loading={pending} disabled={!v.cgu}>Créer mon espace</Button>}
        </div>
      </form>
    </>
  );
}
