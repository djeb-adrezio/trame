import { MODULES, PLANS, dateCourte, type Plan } from "@trame/core";
import { Field } from "@trame/ui";
import { Check, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { staffPage, type OrgContext } from "@/lib/app/ctx";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { PageHeader } from "../../_components/page-header";
import { Abonnement } from "./abonnement";
import { updateIdentity } from "./actions";
import { Equipe } from "./equipe";
import { Preferences, Referents } from "./autres";

export const metadata: Metadata = { title: "Paramètres" };

const TABS = [
  { key: "identite", label: "Identité de l'espace" },
  { key: "equipe", label: "Équipe & rôles" },
  { key: "modules", label: "Modules" },
  { key: "abonnement", label: "Abonnement & usage" },
  { key: "referents", label: "Référents" },
  { key: "preferences", label: "Préférences" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const TYPE_LABEL: Record<string, string> = { cfa: "CFA", of: "Organisme de formation", cfa_of: "CFA et organisme de formation" };
const COLORS = [
  { v: "#6D28D9", l: "Mauve" }, { v: "#1D4ED8", l: "Bleu roi" }, { v: "#059669", l: "Émeraude" }, { v: "#DC2626", l: "Rouge" }, { v: "#0A0A0B", l: "Noir" },
];

export default async function ParametresPage({ searchParams }: { searchParams: Promise<{ onglet?: string }> }) {
  const ctx = await staffPage();
  const { onglet } = await searchParams;
  const tab: TabKey = TABS.find((t) => t.key === onglet)?.key ?? "identite";
  const canAdmin = ctx.role === "owner" || ctx.role === "direction";
  const readOnlyTabs: TabKey[] = ["identite", "equipe", "referents"];
  return (
    <>
      <PageHeader
        title="Paramètres de l'espace"
        subtitle={`${ctx.org.name} — ${TYPE_LABEL[ctx.tenant.type] ?? ctx.tenant.type}`}
        breadcrumb={[{ label: "Qualité & admin" }, { label: "Paramètres" }]}
      />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
        <nav className="col g2" aria-label="Sections des paramètres" style={{ flex: "0 0 220px" }}>
          {TABS.map((t) => (
            <Link key={t.key} href={t.key === "identite" ? "/app/parametres" : `/app/parametres?onglet=${t.key}`} className={`nav-item${tab === t.key ? " on" : ""}`} aria-current={tab === t.key ? "page" : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
        <div className="col g16" style={{ flex: "999 1 640px", minWidth: 0 }}>
          {!canAdmin && readOnlyTabs.includes(tab) ? (
            <div className="alert alert-roi" role="status">
              <Lock className="i" />
              <span className="small">Consultation seule : seules la direction et la personne propriétaire de l'espace peuvent modifier ces réglages.</span>
            </div>
          ) : null}
          {tab === "identite" ? <Identite ctx={ctx} canAdmin={canAdmin} /> : null}
          {tab === "equipe" ? <Equipe ctx={ctx} canAdmin={canAdmin} /> : null}
          {tab === "modules" ? <Modules ctx={ctx} /> : null}
          {tab === "abonnement" ? <Abonnement ctx={ctx} /> : null}
          {tab === "referents" ? <Referents ctx={ctx} canAdmin={canAdmin} /> : null}
          {tab === "preferences" ? <Preferences ctx={ctx} /> : null}
        </div>
      </div>
    </>
  );
}

function Identite({ ctx, canAdmin }: { ctx: OrgContext; canAdmin: boolean }) {
  const t = ctx.tenant;
  const custom = t.brandColor && !COLORS.some((c) => c.v === t.brandColor?.toUpperCase()) ? t.brandColor : null;
  return (
    <section className="card">
      <div className="card-h">
        <div className="col g2">
          <h2 className="h3">Identité de l'espace</h2>
          <span className="xs faint">Ces informations apparaissent sur le catalogue public, les conventions et les attestations.</span>
        </div>
      </div>
      <ActionForm action={updateIdentity} closeOnSuccess={false} className="col g16">
        <fieldset disabled={!canAdmin} className="col g12" style={{ border: 0, padding: 0, margin: 0 }}>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 12 }}>
            <Field label="Nom de l'espace" htmlFor="id-name"><input id="id-name" name="name" className="input" defaultValue={ctx.org.name} required /></Field>
            <Field label="Adresse du catalogue public" htmlFor="id-slug" hint="Identifiant de l'espace, non modifiable."><input id="id-slug" className="input mono" value={`/c/${ctx.org.slug}`} readOnly /></Field>
            <Field label="SIRET" htmlFor="id-siret"><input id="id-siret" name="siret" className="input mono" defaultValue={t.siret ?? ""} inputMode="numeric" placeholder="14 chiffres" /></Field>
            <Field label="N° de déclaration d'activité (NDA)" htmlFor="id-nda"><input id="id-nda" name="nda" className="input mono" defaultValue={t.nda ?? ""} inputMode="numeric" placeholder="11 chiffres" /></Field>
            <Field label="Code UAI" htmlFor="id-uai" hint="Pour les CFA (ex. 9741234A)."><input id="id-uai" name="uai" className="input mono" defaultValue={t.uai ?? ""} /></Field>
            <Field label="Téléphone" htmlFor="id-phone"><input id="id-phone" name="phone" type="tel" className="input" defaultValue={t.phone ?? ""} placeholder="0262 00 00 00" /></Field>
            <Field label="E-mail de contact" htmlFor="id-email"><input id="id-email" name="email" type="email" className="input" defaultValue={t.email ?? ""} /></Field>
            <Field label="Site web" htmlFor="id-web"><input id="id-web" name="website" className="input" defaultValue={t.website ?? ""} placeholder="https://" /></Field>
            <Field label="Adresse" htmlFor="id-address"><input id="id-address" name="address" className="input" defaultValue={t.address ?? ""} /></Field>
            <Field label="Commune" htmlFor="id-city"><input id="id-city" name="city" className="input" defaultValue={t.city ?? ""} /></Field>
          </div>
          <Field label="Accroche" htmlFor="id-tagline" hint="Une phrase affichée en tête du catalogue public.">
            <input id="id-tagline" name="tagline" className="input" defaultValue={t.tagline ?? ""} maxLength={140} />
          </Field>
          <fieldset className="col g8" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label" style={{ marginBottom: 6 }}>Couleur d'accent du catalogue public</legend>
            <div className="row g8 wrap">
              <label className="chip" style={{ cursor: "pointer" }}><input type="radio" name="brandColor" value="" defaultChecked={!t.brandColor} />Par défaut</label>
              {COLORS.map((c) => (
                <label key={c.v} className="chip" style={{ cursor: "pointer" }}>
                  <input type="radio" name="brandColor" value={c.v} defaultChecked={t.brandColor?.toUpperCase() === c.v} />
                  <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 4, background: c.v, display: "inline-block" }} />{c.l}
                </label>
              ))}
              {custom ? (
                <label className="chip" style={{ cursor: "pointer" }}>
                  <input type="radio" name="brandColor" value={custom} defaultChecked />
                  <span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: 4, background: custom, display: "inline-block" }} />{custom}
                </label>
              ) : null}
            </div>
          </fieldset>
        </fieldset>
        {canAdmin ? <div className="row" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton></div> : null}
      </ActionForm>
      <div className="card-sunk col g6 small">
        <div className="row between"><span className="muted">Type d'organisme</span><span className="strong">{TYPE_LABEL[t.type] ?? t.type}</span></div>
        <div className="row between"><span className="muted">Certification Qualiopi valable jusqu'au</span><span className="strong">{dateCourte(t.qualiopiExpiresAt)}</span></div>
        <div className="row between"><span className="muted">Prochain audit</span><span className="strong">{dateCourte(t.nextAuditAt)}</span></div>
        <div className="row between"><span className="muted">Domaine personnalisé</span><span className="strong">{t.customDomain ?? "Non configuré"}</span></div>
      </div>
    </section>
  );
}

function Modules({ ctx }: { ctx: OrgContext }) {
  const active = new Set(ctx.tenant.modules ?? []);
  const plan = PLANS[ctx.tenant.plan as Plan];
  return (
    <section className="card">
      <div className="card-h">
        <div className="col g2">
          <h2 className="h3">Modules</h2>
          <span className="xs faint">Modules de votre offre {plan?.label ?? ctx.tenant.plan}. Pour activer un module, contactez l'équipe trame.</span>
        </div>
        <span className="badge">{active.size} actif{active.size > 1 ? "s" : ""}</span>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))", gap: 10 }}>
        {Object.entries(MODULES).map(([k, label]) => {
          const on = active.has(k);
          return (
            <div key={k} className="card-sunk row g10" style={{ padding: 12 }}>
              <span className={`ic-box ${on ? "ic-soft-emeraude" : "ic-soft"}`} style={{ width: 30, height: 30, borderRadius: 8 }}>
                {on ? <Check className="i i-sm" /> : <Lock className="i i-sm" />}
              </span>
              <span className="small grow">{label}</span>
              {on ? <span className="badge badge-emeraude">Actif</span> : <span className="badge badge-outline">Non inclus</span>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
