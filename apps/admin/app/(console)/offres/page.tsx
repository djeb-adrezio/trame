import { asc, db, eq, featureFlag, ilike, not, organization, tenant } from "@trame/db";
import { dateCourte, DEFAULT_MODULES, euros, MODULES, nombre, PLANS, pourcent, type ModuleKey, type Plan } from "@trame/core";
import { Badge, Empty, Progress } from "@trame/ui";
import { ArrowUpRight, Flag, Lightbulb } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Donut, HBars } from "@/components/charts";
import { KpiCard, PageHeader, SectionTitle } from "@/components/page";
import { planLabel } from "@/lib/labels";
import { requireConsole } from "@/lib/session";

export const metadata: Metadata = { title: "Offres & modules" };

const PAID: Plan[] = ["essentiel", "pro", "reseau"];
const PLAN_ORDER: Plan[] = ["essai", "essentiel", "pro", "reseau"];
const PLAN_COLOR: Record<Plan, string> = { essai: "gris", essentiel: "roi", pro: "mauve", reseau: "ink" };
const PLAN_PITCH: Record<Plan, string> = {
  essai: "Découverte complète de trame pendant la période d’essai, sans engagement.",
  essentiel: "Pour les petits organismes de formation qui démarrent.",
  pro: "CFA et OF établis, multi-formations, audit Qualiopi.",
  reseau: "Multi-sites, groupements, hébergement dédié.",
};
/** Modules proposés en option payante, par offre (hors modules inclus). */
const OPTIONS: Record<Plan, ModuleKey[]> = {
  essai: [],
  essentiel: ["qualiopi", "desktop", "boost_plus", "marque_blanche", "sms"],
  pro: ["boost_plus", "marque_blanche", "sms", "api"],
  reseau: ["boost_plus", "sms"],
};
const OPTION_MODULES: ModuleKey[] = ["boost_plus", "marque_blanche", "sms", "api"];

export default async function OffresPage() {
  await requireConsole();

  const [tenants, flags] = await Promise.all([
    db.select({ id: tenant.id, name: organization.name, plan: tenant.plan, status: tenant.status, mrrCents: tenant.mrrCents, modules: tenant.modules, trialEndsAt: tenant.trialEndsAt })
      .from(tenant).innerJoin(organization, eq(organization.id, tenant.id)).orderBy(asc(organization.name)),
    db.select().from(featureFlag).where(not(ilike(featureFlag.key, "auto\\_%"))).orderBy(asc(featureFlag.key)),
  ]);
  const orgName = new Map(tenants.map((t) => [t.id, t.name]));
  const total = tenants.length;

  const byPlan = Object.fromEntries(PLAN_ORDER.map((p) => [p, { n: 0, mrr: 0 }])) as Record<Plan, { n: number; mrr: number }>;
  for (const t of tenants) {
    const p = (t.plan in byPlan ? t.plan : "essai") as Plan;
    byPlan[p].n += 1;
    byPlan[p].mrr += t.mrrCents;
  }
  const mrr = tenants.reduce((a, t) => a + t.mrrCents, 0);
  const paying = tenants.filter((t) => t.mrrCents > 0).length;
  const avgModules = total ? tenants.reduce((a, t) => a + (t.modules?.length ?? 0), 0) / total : 0;
  const favorite = PAID.reduce<Plan | null>((best, p) => (byPlan[p].n > 0 && (!best || byPlan[p].n > byPlan[best].n) ? p : best), null);

  const adoption = (Object.keys(MODULES) as ModuleKey[]).map((m) => ({ key: m, label: MODULES[m], n: tenants.filter((t) => t.modules?.includes(m)).length }));
  const adoptionOf = new Map(adoption.map((a) => [a.key, a.n]));

  // Pistes commerciales calculées sur les données réelles.
  const now = Date.now();
  const extras = tenants.flatMap((t) => {
    const base = DEFAULT_MODULES[(t.plan in DEFAULT_MODULES ? t.plan : "essai") as Plan];
    const more = (t.modules ?? []).filter((m) => !base.includes(m as ModuleKey));
    return more.length ? [{ id: t.id, name: t.name, plan: t.plan, modules: more }] : [];
  });
  const trials = tenants.filter((t) => t.status === "essai" && t.trialEndsAt).sort((a, b) => a.trialEndsAt!.getTime() - b.trialEndsAt!.getTime());

  const quota = (n: number, unit: string, unlimited: string) => (n > 0 ? `${nombre(n)} ${unit}` : unlimited);

  return (
    <>
      <PageHeader
        eyebrow="Produit"
        title="Offres, modules & drapeaux"
        description="Les offres et leurs quotas sont définis dans le code (@trame/core) : toute modification de prix ou de quota passe par une mise en production. Les chiffres d’adoption et de revenus sont calculés en direct sur les espaces."
        actions={<Link className="btn btn-sm" href="/securite#drapeaux"><Flag className="i i-sm" />Gérer les drapeaux</Link>}
      />

      <div className="grid cols-auto-s">
        <KpiCard label="Espaces clients" value={nombre(total)} foot={`${nombre(paying)} payant${paying > 1 ? "s" : ""} · ${nombre(byPlan.essai.n)} en essai`} />
        <KpiCard label="Revenu mensuel (MRR)" value={euros(mrr)} foot="Somme des abonnements HT" />
        <KpiCard label="Revenu moyen par espace payant" value={paying ? euros(Math.round(mrr / paying)) : "—"} foot="HT / mois" />
        <KpiCard label="Modules par espace" value={nombre(avgModules, 1)} foot={`sur ${Object.keys(MODULES).length} modules au catalogue`} />
      </div>

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
        {PLAN_ORDER.map((p) => {
          const plan = PLANS[p];
          const hot = p === favorite;
          return (
            <section key={p} className="card" style={{ gap: 12, borderColor: hot ? "var(--mauve)" : undefined }} aria-labelledby={`plan-${p}`}>
              <div className="card-h">
                <h2 className="h2" id={`plan-${p}`}>{plan.label}</h2>
                <Badge tone={hot ? "mauve" : p === "reseau" ? "roi" : "neutral"}>{hot ? `Le plus choisi · ${byPlan[p].n}` : `${byPlan[p].n} espace${byPlan[p].n > 1 ? "s" : ""}`}</Badge>
              </div>
              <p className="display" style={{ fontSize: 30, fontWeight: 600 }}>
                {p === "essai" ? "Gratuit" : plan.priceCents > 0 ? <>{euros(plan.priceCents)} <span className="small muted">HT / mois</span></> : "Sur devis"}
              </p>
              <p className="small muted">{PLAN_PITCH[p]}</p>
              <div className="list">
                <div className="list-item small">{quota(plan.learners, "apprenants actifs", "Apprenants illimités")}</div>
                <div className="list-item small">{quota(plan.seats, "sièges équipe", "Sièges équipe illimités")}</div>
                <div className="list-item small">{plan.boost > 0 ? `Boost : ${nombre(plan.boost)} requêtes / mois` : "Boost sur mesure"}</div>
                <div className="list-item small">{DEFAULT_MODULES[p].includes("desktop") ? `Web + mobile + desktop (${plan.desktop} postes)` : "Web + mobile"}</div>
                <div className="list-item small">{DEFAULT_MODULES[p].length} modules inclus</div>
              </div>
              <div className="row between small" style={{ marginTop: "auto", paddingTop: 4 }}>
                <span className="muted">MRR de l’offre</span>
                <span className="num strong">{euros(byPlan[p].mrr)}</span>
              </div>
            </section>
          );
        })}
      </div>

      <div className="split">
        <div className="card card-flush" style={{ alignSelf: "start" }}>
          <div className="card-h" style={{ padding: "16px 20px" }}>
            <div className="col g2"><h2 className="h3">Modules par offre</h2><span className="small muted">Adoption = part des espaces où le module est activé</span></div>
            <div className="legend"><span><Badge tone="emeraude">Inclus</Badge></span><span><Badge tone="mauve">Option</Badge></span></div>
          </div>
          <div className="table-wrap">
            <table className="table">
              <caption className="sr-only">Modules inclus ou en option par offre, et adoption réelle</caption>
              <thead><tr><th scope="col">Module</th>{PAID.map((p) => <th key={p} scope="col">{planLabel(p)}</th>)}<th scope="col" style={{ minWidth: 130 }}>Adoption</th></tr></thead>
              <tbody>
                {adoption.map((m) => (
                  <tr key={m.key}>
                    <td className="small strong">{m.label}</td>
                    {PAID.map((p) => (
                      <td key={p}>
                        {DEFAULT_MODULES[p].includes(m.key) ? <Badge tone="emeraude">Inclus</Badge> : OPTIONS[p].includes(m.key) ? <Badge tone="mauve">Option</Badge> : <span className="faint" aria-label="Non disponible">—</span>}
                      </td>
                    ))}
                    <td>
                      <div className="col g4">
                        <span className="xs num">{m.n} / {total} · {total ? pourcent(m.n / total) : "—"}</span>
                        <Progress value={total ? (m.n / total) * 100 : 0} />
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="col g16">
          <div className="card">
            <SectionTitle title="Répartition des espaces" sub="Par offre, tous statuts confondus" />
            {total ? (
              <Donut ariaLabel="Répartition des espaces par offre" center={nombre(total)} sub="espaces"
                segments={PLAN_ORDER.map((p) => ({ label: planLabel(p), value: byPlan[p].n, color: PLAN_COLOR[p] }))} />
            ) : <Empty title="Aucun espace">Les espaces créés apparaîtront ici.</Empty>}
          </div>

          <div className="card">
            <SectionTitle title="Revenu mensuel par offre" sub={`${euros(mrr)} HT au total`} />
            {mrr ? <HBars format="euros" tone="mauve" items={PAID.map((p) => ({ label: planLabel(p), value: byPlan[p].mrr, sub: `${byPlan[p].n} espace${byPlan[p].n > 1 ? "s" : ""}` }))} />
              : <Empty title="Aucun revenu">Aucun espace payant pour l’instant.</Empty>}
          </div>

          <div className="card">
            <SectionTitle title="Modules en option" sub="Espaces qui les ont activés" />
            <div className="list">
              {OPTION_MODULES.map((m) => (
                <div key={m} className="list-item">
                  <span className="grow small strong">{MODULES[m]}</span>
                  <span className="small num muted">{adoptionOf.get(m) ?? 0} espace{(adoptionOf.get(m) ?? 0) > 1 ? "s" : ""}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="card" style={{ gap: 12 }}>
            <div className="row g10"><span className="ic-box ic-soft-mauve" style={{ width: 30, height: 30 }}><Lightbulb className="i i-sm" /></span><h2 className="h3">Pistes commerciales</h2></div>
            {extras.length || trials.length ? (
              <div className="list">
                {trials.map((t) => {
                  const late = t.trialEndsAt!.getTime() < now;
                  return (
                    <div key={`t-${t.id}`} className="list-item">
                      <div className="grow col g2">
                        <Link className="small strong" href={`/espaces/${t.id}`}>{t.name}</Link>
                        <span className="xs muted">{late ? `Essai terminé le ${dateCourte(t.trialEndsAt)}` : `Fin d’essai le ${dateCourte(t.trialEndsAt)}`} · proposer {planLabel("essentiel")} ou {planLabel("pro")}</span>
                      </div>
                      <Badge tone={late ? "rouge" : "roi"}>Essai</Badge>
                    </div>
                  );
                })}
                {extras.map((e) => (
                  <div key={`x-${e.id}`} className="list-item">
                    <div className="grow col g2">
                      <Link className="small strong" href={`/espaces/${e.id}`}>{e.name}</Link>
                      <span className="xs muted">Modules hors offre {planLabel(e.plan)} : {e.modules.map((m) => MODULES[m as ModuleKey] ?? m).join(", ")}</span>
                    </div>
                    <Badge tone="mauve">Option</Badge>
                  </div>
                ))}
              </div>
            ) : <p className="small muted">Aucun essai en cours ni module hors offre : rien à signaler.</p>}
          </div>
        </div>
      </div>

      <div className="card card-flush" id="drapeaux">
        <div className="card-h" style={{ padding: "16px 20px" }}>
          <div className="col g2"><h2 className="h3">Drapeaux de fonctionnalité</h2><span className="small muted">Déploiement progressif, bêta ouverte à quelques espaces, coupure en un clic. Lecture seule ici.</span></div>
          <Link className="btn btn-sm" href="/securite#drapeaux">Modifier dans Sécurité<ArrowUpRight className="i i-sm" /></Link>
        </div>
        {flags.length ? (
          <div className="table-wrap">
            <table className="table">
              <caption className="sr-only">Drapeaux de fonctionnalité</caption>
              <thead><tr><th scope="col">Clé</th><th scope="col">Description</th><th scope="col">Diffusion</th><th scope="col">Espaces</th><th scope="col">Actif</th></tr></thead>
              <tbody>
                {flags.map((f) => {
                  const beta = f.orgIds.length > 0 && f.rollout < 100;
                  const mode = !f.enabled ? "Désactivé" : f.rollout >= 100 ? "Tous" : beta && f.rollout === 0 ? "Bêta" : `Progressif · ${f.rollout} %`;
                  const pct = !f.enabled ? 0 : beta && f.rollout === 0 ? (total ? (f.orgIds.length / total) * 100 : 0) : f.rollout;
                  const who = !f.enabled ? "—"
                    : f.orgIds.length ? f.orgIds.map((id) => orgName.get(id) ?? "Espace supprimé").join(", ") + (f.rollout > 0 && f.rollout < 100 ? ` + ${f.rollout} %` : "")
                      : f.rollout >= 100 ? `${total} espaces` : `≈ ${Math.round((total * f.rollout) / 100)} espace${Math.round((total * f.rollout) / 100) > 1 ? "s" : ""}`;
                  return (
                    <tr key={f.key}>
                      <td className="mono">{f.key}</td>
                      <td className="small" style={{ whiteSpace: "normal", minWidth: 220 }}>{f.description}</td>
                      <td style={{ minWidth: 160 }}><div className="col g4"><span className="xs">{mode}</span><Progress value={pct} tone={beta ? "roi" : f.rollout < 100 ? "mauve" : undefined} /></div></td>
                      <td className="small muted" style={{ whiteSpace: "normal" }}>{who}</td>
                      <td><span className={`switch${f.enabled ? " on" : ""}`} role="img" aria-label={f.enabled ? `${f.key} activé` : `${f.key} désactivé`} style={{ display: "inline-block", opacity: 0.85 }} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: 20 }}><Empty icon={Flag} title="Aucun drapeau">Les drapeaux de fonctionnalité se créent dans Sécurité & RGPD.</Empty></div>
        )}
      </div>
    </>
  );
}
