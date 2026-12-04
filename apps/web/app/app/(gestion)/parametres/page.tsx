import { MODULES, PLANS, dateCourte, type Plan } from "@trame/core";
import { Check, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { staffPage, type OrgContext } from "@/lib/app/ctx";
import { centreKind } from "@/lib/public/catalog";
import { PageHeader } from "../../_components/page-header";
import { Abonnement } from "./abonnement";
import { Equipe } from "./equipe";
import { IdentityEditor } from "./identite";
import { Preferences, Referents } from "./autres";

export const metadata: Metadata = { title: "Paramètres" };

const TABS = [
  { key: "identite", label: "Identité et personnalisation" },
  { key: "equipe", label: "Équipe & rôles" },
  { key: "modules", label: "Modules" },
  { key: "abonnement", label: "Abonnement & usage" },
  { key: "referents", label: "Référents" },
  { key: "preferences", label: "Préférences" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const TYPE_LABEL: Record<string, string> = { cfa: "CFA", of: "Organisme de formation", cfa_of: "CFA et organisme de formation" };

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
  const v = (x: string | null | undefined) => x ?? "";
  return (
    <>
      <IdentityEditor
        canAdmin={canAdmin}
        slug={ctx.org.slug}
        kindLabel={centreKind(t.type)}
        showUai={t.type !== "of" || !!t.uai}
        assets={{ logo: ctx.org.logo, icon: t.iconUrl, banner: t.bannerUrl }}
        initial={{
          name: ctx.org.name, legalName: v(t.legalName), siret: v(t.siret), nda: v(t.nda), uai: v(t.uai), phone: v(t.phone), email: v(t.email),
          website: v(t.website), address: v(t.address), city: v(t.city), tagline: v(t.tagline), brandColor: v(t.brandColor),
          catalogTitle: v(t.catalogTitle), catalogIntro: v(t.catalogIntro), legalNotice: v(t.legalNotice), socials: t.socials ?? {},
        }}
      />
      <div className="card-sunk col g6 small">
        <div className="row between"><span className="muted">Type d'organisme</span><span className="strong">{TYPE_LABEL[t.type] ?? t.type}</span></div>
        <div className="row between"><span className="muted">Certification Qualiopi valable jusqu'au</span><span className="strong">{dateCourte(t.qualiopiExpiresAt)}</span></div>
        <div className="row between"><span className="muted">Prochain audit</span><span className="strong">{dateCourte(t.nextAuditAt)}</span></div>
        <div className="row between"><span className="muted">Domaine personnalisé</span><span className="strong">{t.customDomain ?? "Non configuré"}</span></div>
      </div>
    </>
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
