import {
  aiUsage, and, auditLog, count, db, desc, eq, gte, inArray, isNotNull, learner, licence, lt, lte, organization, pageView, platformInvoice, sql, supportTicket, tenant,
} from "@trame/db";
import { PLANS, euros, heure, dateCourte, nombre, pourcent, depuis } from "@trame/core";
import { Badge, BoostMark, buttonClass } from "@trame/ui";
import { AlertTriangle, Clock, Download, HeartPulse, KeyRound, LifeBuoy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarChart, Legend, Sparkline, StackBar } from "@/components/charts";
import { Delta, KpiCard, PageHeader, SegLinks, str, todayEyebrow } from "@/components/page";
import { actionLabel, invoicesByMonth, currentMrr, looksLikeId, pctDelta, safeDelta } from "@/lib/metrics";
import { planLabel } from "@/lib/labels";
import { requireConsole } from "@/lib/session";

export const metadata: Metadata = { title: "Vue d’ensemble" };

const PERIODS = { "7j": { days: 7, label: "7 jours" }, "30j": { days: 30, label: "30 jours" }, "12m": { days: 365, label: "12 mois" } } as const;
type P = keyof typeof PERIODS;
const PLAN_COLOR: Record<string, string> = { essentiel: "ink", pro: "mauve", reseau: "roi", essai: "doux" };

export default async function VueEnsemble({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireConsole();
  const params = await searchParams;
  const periode: P = (str(params.periode) in PERIODS ? str(params.periode) : "30j") as P;
  const days = PERIODS[periode].days;
  const now = new Date();
  const since = new Date(now.getTime() - days * 86_400_000);
  const prevSince = new Date(now.getTime() - 2 * days * 86_400_000);
  const sinceDay = since.toISOString().slice(0, 10);
  const prevDay = prevSince.toISOString().slice(0, 10);
  const in7 = new Date(now.getTime() + 7 * 86_400_000);
  const in45 = new Date(now.getTime() + 45 * 86_400_000);

  const [
    mrr, months, statuses, plans, [learners], [boost], boostDaily, [traffic], unpaid, trials, lowHealth, [tickets], [licencesSoon], activity, nearQuota, [newTenants],
  ] = await Promise.all([
    currentMrr(),
    invoicesByMonth(),
    db.select({ status: tenant.status, n: count() }).from(tenant).groupBy(tenant.status),
    db.select({ plan: tenant.plan, n: count(), dedie: sql<number>`count(*) filter (where ${tenant.hosting} = 'dedie')`.mapWith(Number) }).from(tenant).groupBy(tenant.plan),
    db.select({ n: count(), active: sql<number>`count(*) filter (where ${learner.filStep} in ('formation','examen'))`.mapWith(Number) }).from(learner),
    db.select({
      calls: count(),
      prev: sql<number>`(select count(*) from ai_usage where created_at >= ${prevSince} and created_at < ${since})`.mapWith(Number),
      accepted: sql<number>`count(*) filter (where ${aiUsage.accepted} = true)`.mapWith(Number),
      rated: sql<number>`count(${aiUsage.accepted})`.mapWith(Number),
    }).from(aiUsage).where(gte(aiUsage.createdAt, since)),
    db.select({ d: sql<string>`to_char(${aiUsage.createdAt} at time zone 'Indian/Reunion', 'YYYY-MM-DD')`, n: count() }).from(aiUsage).where(gte(aiUsage.createdAt, since)).groupBy(sql`1`).orderBy(sql`1`),
    db.select({
      cur: sql<number>`coalesce(sum(${pageView.count}) filter (where ${pageView.day} >= ${sinceDay}::date), 0)`.mapWith(Number),
      prev: sql<number>`coalesce(sum(${pageView.count}) filter (where ${pageView.day} >= ${prevDay}::date and ${pageView.day} < ${sinceDay}::date), 0)`.mapWith(Number),
    }).from(pageView).where(gte(pageView.day, prevDay)),
    db.select({ org: organization.name, orgId: organization.id, n: count(), total: sql<number>`sum(${platformInvoice.amountCents})`.mapWith(Number), oldest: sql<string>`min(${platformInvoice.dueAt})` })
      .from(platformInvoice).innerJoin(organization, eq(organization.id, platformInvoice.organizationId))
      .where(eq(platformInvoice.status, "impayee")).groupBy(organization.id, organization.name).orderBy(sql`4 desc`),
    db.select({ id: organization.id, name: organization.name, ends: tenant.trialEndsAt }).from(tenant).innerJoin(organization, eq(organization.id, tenant.id))
      .where(and(eq(tenant.status, "essai"), isNotNull(tenant.trialEndsAt), lte(tenant.trialEndsAt, in7))).orderBy(tenant.trialEndsAt),
    db.select({ id: organization.id, name: organization.name, score: tenant.healthScore }).from(tenant).innerJoin(organization, eq(organization.id, tenant.id))
      .where(and(lt(tenant.healthScore, 50), inArray(tenant.status, ["actif", "essai", "impaye"]))).orderBy(tenant.healthScore),
    db.select({ n: count(), haute: sql<number>`count(*) filter (where ${supportTicket.priority} = 'haute')`.mapWith(Number) }).from(supportTicket).where(inArray(supportTicket.status, ["ouvert", "en_cours"])),
    db.select({ n: count() }).from(licence).where(and(eq(licence.status, "active"), isNotNull(licence.expiresAt), lte(licence.expiresAt, in45))),
    db.select({ id: auditLog.id, at: auditLog.createdAt, action: auditLog.action, target: auditLog.target, actor: auditLog.actorLabel, result: auditLog.result, orgId: auditLog.organizationId, org: organization.name })
      .from(auditLog).leftJoin(organization, eq(organization.id, auditLog.organizationId)).orderBy(desc(auditLog.createdAt)).limit(7),
    db.select({ id: organization.id, name: organization.name, plan: tenant.plan, quota: tenant.quotaLearners, n: sql<number>`(select count(*) from learner l where l.organization_id = ${organization.id})`.mapWith(Number) })
      .from(tenant).innerJoin(organization, eq(organization.id, tenant.id)).where(and(inArray(tenant.status, ["actif", "essai"]), inArray(tenant.plan, ["essai", "essentiel", "pro"]))),
    db.select({ n: count() }).from(tenant).where(gte(tenant.createdAt, since)),
  ]);

  const st = Object.fromEntries(statuses.map((s) => [s.status, s.n])) as Record<string, number>;
  const totalTenants = statuses.reduce((a, s) => a + s.n, 0);
  const cur = months[months.length - 1]!;
  const prevM = months[months.length - 2]!;
  const unpaidTotal = unpaid.reduce((a, u) => a + u.total, 0);
  const unpaidCount = unpaid.reduce((a, u) => a + u.n, 0);
  const upsell = nearQuota.filter((t) => t.quota > 0 && t.n / t.quota >= 0.9);
  const upsellGain = upsell.reduce((a, t) => a + (t.plan === "pro" ? 0 : PLANS.pro.priceCents - (PLANS[t.plan as keyof typeof PLANS]?.priceCents ?? 0)), 0);
  const acceptRate = boost!.rated ? boost!.accepted / boost!.rated : 0;
  const planOrder = ["essentiel", "pro", "reseau", "essai"];
  const planRows = planOrder.map((p) => ({ plan: p, n: plans.find((x) => x.plan === p)?.n ?? 0, dedie: plans.find((x) => x.plan === p)?.dedie ?? 0 }));
  const urgent = unpaid.length + lowHealth.length + (tickets!.haute ? 1 : 0);

  return (
    <>
      <PageHeader
        eyebrow={todayEyebrow()}
        title="Vue d’ensemble"
        actions={<>
          <SegLinks base="/" params={params} name="periode" value={periode} label="Période" options={Object.entries(PERIODS).map(([value, v]) => ({ value, label: v.label }))} />
          <a className={buttonClass("default", "sm")} href="/api/espaces/export"><Download className="i i-sm" />Exporter les espaces</a>
        </>}
      />

      {str(params.erreur) === "droits" ? (
        <div className="alert alert-roi" role="alert"><AlertTriangle className="i" /><p className="small">Cette page est réservée aux super administrateurs : votre rôle (support) est en lecture seule, sauf pour les tickets et l’accès support aux espaces.</p></div>
      ) : null}

      <div className="grid cols-auto-s">
        <KpiCard label="Revenu récurrent mensuel" value={euros(mrr.mrr)} foot={<>{mrr.payants} abonnement{mrr.payants > 1 ? "s" : ""} payant{mrr.payants > 1 ? "s" : ""}</>} />
        <KpiCard label="Revenu annuel récurrent" value={euros(mrr.mrr * 12)} foot="Projection sur 12 mois" />
        <KpiCard label="Espaces actifs" value={nombre((st.actif ?? 0) + (st.impaye ?? 0))} foot={<><Delta value={newTenants!.n} />{` sur ${PERIODS[periode].label} · ${st.essai ?? 0} en essai`}</>} />
        <KpiCard label="Impayés" value={euros(unpaidTotal)} tone={unpaidTotal ? "rouge" : undefined} foot={unpaidCount ? <><span className="delta-down">{unpaidCount} facture{unpaidCount > 1 ? "s" : ""}</span>{unpaid.length} espace{unpaid.length > 1 ? "s" : ""}</> : "Aucune facture en retard"} />
        <KpiCard label="Apprenants gérés" value={nombre(learners!.n)} foot={`${nombre(learners!.active)} en formation ou en examen`} />
        <KpiCard label="Requêtes Boost" value={nombre(boost!.calls)} foot={<>{safeDelta(boost!.calls, boost!.prev) !== null ? <Delta value={safeDelta(boost!.calls, boost!.prev)!} suffix=" %" /> : null}{`${pourcent(acceptRate)} acceptées`}</>} />
        <KpiCard label="Visites des catalogues" value={nombre(traffic!.cur)} foot={safeDelta(traffic!.cur, traffic!.prev) !== null ? <><Delta value={safeDelta(traffic!.cur, traffic!.prev)!} suffix=" %" />vs période précédente</> : "Pas d’historique comparable"} />
      </div>

      <div className="split-2-1">
        <div className="card">
          <div className="card-h">
            <div className="col g2"><h2 className="h3">Facturation plateforme</h2><span className="small muted">12 derniers mois, par mois d’échéance · {euros(cur.billed)} ce mois ({pctDelta(cur.billed, prevM.billed) >= 0 ? "+" : ""}{nombre(pctDelta(cur.billed, prevM.billed), 1)} %)</span></div>
            <Legend items={[{ label: "Encaissé", color: "ink" }, { label: "En attente", color: "roi" }, { label: "Impayé", color: "rouge" }]} />
          </div>
          <BarChart ariaLabel="Facturation plateforme des 12 derniers mois" format="euros" height={210}
            series={[{ name: "Encaissé", color: "ink" }, { name: "En attente", color: "roi" }, { name: "Impayé", color: "rouge" }]}
            data={months.map((m) => ({ label: m.label, values: [m.paid, m.pending, m.unpaid], hint: `${m.n} facture${m.n > 1 ? "s" : ""} · ${m.orgs} espace${m.orgs > 1 ? "s" : ""}` }))} />
        </div>

        <div className="card">
          <div className="card-h"><h2 className="h3">À traiter</h2>{urgent ? <Badge tone="rouge">{urgent} urgent{urgent > 1 ? "s" : ""}</Badge> : <Badge tone="emeraude">Rien d’urgent</Badge>}</div>
          <div className="list">
            {unpaid.length ? (
              <Todo icon={<AlertTriangle className="i" />} tone="rouge" title={`${unpaidCount} facture${unpaidCount > 1 ? "s" : ""} impayée${unpaidCount > 1 ? "s" : ""}`}
                sub={`${unpaid.slice(0, 2).map((u) => u.org).join(", ")} · ${euros(unpaidTotal)}`} href="/revenus?onglet=impayees" cta="Relancer" />
            ) : null}
            {trials.length ? (
              <Todo icon={<Clock className="i" />} tone="roi" title={trials.length > 1 ? `${trials.length} essais finissent sous 7 jours` : "1 essai finit sous 7 jours"}
                sub={trials.slice(0, 3).map((t) => `${t.name} (${dateCourte(t.ends)})`).join(", ")} href="/espaces?statut=essai" cta="Voir" />
            ) : null}
            {lowHealth.length ? (
              <Todo icon={<HeartPulse className="i" />} tone="rouge" title={`${lowHealth.length} espace${lowHealth.length > 1 ? "s" : ""} en santé faible`}
                sub={lowHealth.slice(0, 3).map((t) => `${t.name} (${t.score}/100)`).join(", ")} href={lowHealth.length === 1 ? `/espaces/${lowHealth[0]!.id}` : "/espaces?tri=sante"} cta="Examiner" />
            ) : null}
            <Todo icon={<LifeBuoy className="i" />} title={`${tickets!.n} ticket${tickets!.n > 1 ? "s" : ""} ouvert${tickets!.n > 1 ? "s" : ""}`} sub={tickets!.haute ? `Dont ${tickets!.haute} en priorité haute` : "Aucun en priorité haute"} href="/support" cta="Ouvrir" />
            <Todo icon={<KeyRound className="i" />} title={licencesSoon!.n ? `${licencesSoon!.n} licence${licencesSoon!.n > 1 ? "s" : ""} expire${licencesSoon!.n > 1 ? "nt" : ""} sous 45 jours` : "Aucune licence n’expire sous 45 jours"} sub={licencesSoon!.n ? "Renouvellement à contrôler" : "Licences actives à jour"} href="/licences" cta="Contrôler" />
          </div>
        </div>
      </div>

      {upsell.length ? (
        <div className="boost" style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 14 }}>
          <BoostMark />
          <div className="grow" style={{ minWidth: 260 }}>
            <p className="strong" style={{ color: "var(--mauve-2)" }}>Boost a repéré {upsell.length} espace{upsell.length > 1 ? "s" : ""} au-delà de 90 % de leur quota d’apprenants.</p>
            <p className="small muted">{upsell.map((t) => `${t.name} (${t.n}/${t.quota}, ${planLabel(t.plan)})`).join(", ")}.{upsellGain > 0 ? ` Une montée vers Pro représenterait +${euros(upsellGain)}/mois.` : ""}</p>
          </div>
          <Link className={buttonClass("default", "sm")} href={upsell.length === 1 ? `/espaces/${upsell[0]!.id}` : "/espaces?tri=quota"}>Voir {upsell.length > 1 ? "les espaces" : "l’espace"}</Link>
        </div>
      ) : null}

      <div className="grid cols-auto-l">
        <div className="card">
          <div className="card-h"><h2 className="h3">Activité récente</h2><Link className="small" href="/securite">Journal complet</Link></div>
          <div className="list">
            {activity.length === 0 ? <p className="small muted">Aucune action enregistrée.</p> : activity.map((a) => (
              <div key={a.id} className="list-item" style={{ alignItems: "flex-start" }}>
                <span className="faint xs mono" style={{ width: 44, paddingTop: 2 }} title={dateCourte(a.at)}>{heure(a.at)}</span>
                <div className="grow small">
                  <span className="strong">{a.org ?? (looksLikeId(a.target) ? a.actor : a.target ?? a.actor)}</span> — {actionLabel(a.action)}{a.org && a.target && !looksLikeId(a.target) && a.target !== a.org ? ` (${a.target})` : ""}
                  <div className="xs faint">{a.actor} · {depuis(a.at)}{a.result !== "ok" ? " · " : ""}{a.result === "bloque" ? <span className="c-rouge">bloqué</span> : a.result === "erreur" ? <span className="c-rouge">erreur</span> : null}</div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <div className="card-h"><h2 className="h3">Répartition des espaces</h2><span className="small muted">{totalTenants} au total</span></div>
          <StackBar ariaLabel="Répartition des espaces par offre" parts={planRows.map((p) => ({ label: planLabel(p.plan), value: p.n, color: PLAN_COLOR[p.plan] ?? "gris" }))} />
          <div className="list">
            {planRows.map((p) => (
              <Link key={p.plan} href={`/espaces?plan=${p.plan}`} className="list-item row-link">
                <i className="sw" style={{ background: `var(--${PLAN_COLOR[p.plan] === "doux" ? "bg-4" : PLAN_COLOR[p.plan]})` }} />
                <span className="grow small">{p.plan === "essai" ? "Essai gratuit" : planLabel(p.plan)}{p.dedie ? ` (dont ${p.dedie} dédié${p.dedie > 1 ? "s" : ""})` : ""}</span>
                <span className="small num strong">{p.n}</span>
              </Link>
            ))}
          </div>
          <div className="row g8 wrap xs muted">
            <span>Actifs {st.actif ?? 0}</span>·<span>Essai {st.essai ?? 0}</span>·<span className={st.impaye ? "c-rouge" : ""}>Impayés {st.impaye ?? 0}</span>·<span>Lecture seule {st.lecture_seule ?? 0}</span>·<span>Suspendus {st.suspendu ?? 0}</span>
          </div>
        </div>

        <div className="card">
          <div className="card-h"><h2 className="h3">Usage de Boost</h2><span className="small muted">{PERIODS[periode].label}</span></div>
          <div className="row g8" style={{ alignItems: "baseline" }}>
            <span className="display num" style={{ fontSize: 28, fontWeight: 600 }}>{nombre(boost!.calls)}</span><span className="small muted">requêtes</span>
          </div>
          <Sparkline ariaLabel="Requêtes Boost par jour" color="mauve" height={48} values={boostDaily.map((d) => d.n)} />
          <div className="col g6">
            <div className="row between small"><span>Suggestions acceptées</span><span className="num strong">{pourcent(acceptRate)}</span></div>
            <div className="progress mauve"><span style={{ width: `${acceptRate * 100}%` }} /></div>
          </div>
          <Link className="small" href="/ia">Détail par espace et par fonctionnalité</Link>
        </div>
      </div>
    </>
  );
}

function Todo({ icon, tone, title, sub, href, cta }: { icon: React.ReactNode; tone?: "rouge" | "roi"; title: string; sub: string; href: string; cta: string }) {
  return (
    <div className="list-item">
      <span className={`ic-box ${tone ? `ic-soft-${tone}` : "ic-soft"}`}>{icon}</span>
      <div className="grow" style={{ minWidth: 0 }}><p className="small strong">{title}</p><p className="xs muted truncate">{sub}</p></div>
      <Link className={buttonClass("default", "sm")} href={href}>{cta}</Link>
    </div>
  );
}
