import { and, count, db, desc, eq, ilike, or, organization, platformInvoice, sql, tenant } from "@trame/db";
import { PLANS, dateCourte, dateHeure, euros, nombre, pourcent } from "@trame/core";
import { Badge, Empty, Field } from "@trame/ui";
import { CreditCard, FileText, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Donut, LineChart, Waterfall } from "@/components/charts";
import { Delta, KpiCard, PageHeader, Pagination, SegLinks, hrefWith, pageParam, str } from "@/components/page";
import { ActionButton, ConfirmButton, FormModal } from "@/components/ui";
import { INVOICE_LABEL, INVOICE_TONE, METHOD_LABEL, planLabel } from "@/lib/labels";
import { currentMrr, invoicesByMonth, last12Months, moisCourt, pctDelta } from "@/lib/metrics";
import { can, requireConsole } from "@/lib/session";
import { stripeSnapshot } from "@/lib/stripe";
import { loadRules } from "../automatisations/rules";
import { creerFacture, marquerPayee, relancerFacture } from "./actions";

export const metadata: Metadata = { title: "Revenus & facturation" };

const PERIODS = { mois: { label: "Mois", n: 1 }, trimestre: { label: "Trimestre", n: 3 }, annee: { label: "Année", n: 12 } } as const;
type P = keyof typeof PERIODS;
const TABS = [
  { value: "", label: "Toutes les factures" },
  { value: "impayees", label: "Impayées" },
  { value: "a_venir", label: "En attente" },
  { value: "payees", label: "Payées" },
  { value: "avoirs", label: "Avoirs" },
] as const;
const PAGE_SIZE = 12;
const PLAN_COLOR: Record<string, string> = { pro: "ink", reseau: "roi", essentiel: "gris", essai: "doux" };
const today = () => new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);

export default async function RevenusPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireConsole();
  const canWrite = can(ctx.role, "write");
  const params = await searchParams;
  const periode: P = (str(params.periode) in PERIODS ? str(params.periode) : "mois") as P;
  const onglet = TABS.some((t) => t.value === str(params.onglet)) ? str(params.onglet) : "";
  const q = str(params.q).trim().slice(0, 60);
  const page = pageParam(params.page);
  const months = last12Months();
  const periodMonths = months.slice(-PERIODS[periode].n);
  const fromDay = `${periodMonths[0]}-01`;

  const tabWhere = {
    "": undefined,
    impayees: eq(platformInvoice.status, "impayee"),
    a_venir: eq(platformInvoice.status, "en_attente"),
    payees: eq(platformInvoice.status, "payee"),
    avoirs: eq(platformInvoice.status, "avoir"),
  }[onglet];
  const like = `%${q.replace(/[%_]/g, "\\$&")}%`;
  const where = and(tabWhere, q ? or(ilike(platformInvoice.number, like), ilike(organization.name, like), ilike(platformInvoice.label, like)) : undefined);

  const [mrr, byMonth, [period], byPlan, perOrg, list, [{ total }], tabCounts, orgs, rules, stripe] = await Promise.all([
    currentMrr(),
    invoicesByMonth(),
    db.select({
      billed: sql<number>`coalesce(sum(${platformInvoice.amountCents}) filter (where ${platformInvoice.status} <> 'avoir'), 0)`.mapWith(Number),
      paid: sql<number>`coalesce(sum(${platformInvoice.amountCents}) filter (where ${platformInvoice.status} = 'payee'), 0)`.mapWith(Number),
      n: sql<number>`count(*) filter (where ${platformInvoice.status} <> 'avoir')`.mapWith(Number),
      credits: sql<number>`coalesce(sum(${platformInvoice.amountCents}) filter (where ${platformInvoice.status} = 'avoir'), 0)`.mapWith(Number),
    }).from(platformInvoice).where(sql`${platformInvoice.dueAt} >= ${fromDay}::date and ${platformInvoice.dueAt} <= ${today()}::date + interval '31 days'`),
    db.select({ plan: tenant.plan, n: count(), mrr: sql<number>`coalesce(sum(${tenant.mrrCents}), 0)`.mapWith(Number) }).from(tenant).where(sql`${tenant.status} in ('actif','impaye')`).groupBy(tenant.plan),
    db.select({
      org: platformInvoice.organizationId, ym: sql<string>`to_char(${platformInvoice.dueAt}, 'YYYY-MM')`,
      amount: sql<number>`sum(${platformInvoice.amountCents})`.mapWith(Number),
    }).from(platformInvoice).where(sql`${platformInvoice.status} <> 'avoir' and ${platformInvoice.dueAt} >= ${`${months[months.length - 4]}-01`}::date`).groupBy(sql`1`, sql`2`),
    db.select({ inv: platformInvoice, org: organization.name, plan: tenant.plan, hosting: tenant.hosting })
      .from(platformInvoice).innerJoin(organization, eq(organization.id, platformInvoice.organizationId)).leftJoin(tenant, eq(tenant.id, platformInvoice.organizationId))
      .where(where).orderBy(sql`case ${platformInvoice.status} when 'impayee' then 0 when 'en_attente' then 1 else 2 end`, desc(platformInvoice.dueAt), desc(platformInvoice.number))
      .limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ total: count() }).from(platformInvoice).innerJoin(organization, eq(organization.id, platformInvoice.organizationId)).where(where),
    db.select({ status: platformInvoice.status, n: count(), amount: sql<number>`coalesce(sum(${platformInvoice.amountCents}), 0)`.mapWith(Number) }).from(platformInvoice).groupBy(platformInvoice.status),
    canWrite ? db.select({ id: organization.id, name: organization.name }).from(organization).orderBy(organization.name) : Promise.resolve([]),
    loadRules().catch(() => []),
    stripeSnapshot(),
  ]);

  /* Mouvement du revenu : mois précédent → mois courant, espace par espace. */
  const cur = months[months.length - 1]!;
  const prev = months[months.length - 2]!;
  const amountOf = (ym: string) => new Map(perOrg.filter((r) => r.ym === ym).map((r) => [r.org, r.amount]));
  const mCur = amountOf(cur);
  const mPrev = amountOf(prev);
  let nouveaux = 0, hausses = 0, baisses = 0, resiliations = 0, nNew = 0, nChurn = 0;
  for (const [org, a] of mCur) { const b = mPrev.get(org); if (b === undefined) { nouveaux += a; nNew++; } else if (a > b) hausses += a - b; else if (a < b) baisses += b - a; }
  for (const [org, b] of mPrev) if (!mCur.has(org)) { resiliations += b; nChurn++; }
  const prevTotal = [...mPrev.values()].reduce((a, b) => a + b, 0);
  const curTotal = [...mCur.values()].reduce((a, b) => a + b, 0);
  const churnRate = mPrev.size ? nChurn / mPrev.size : 0;

  /* Attrition moyenne sur 3 mois et prévision (tendance des 3 derniers mois). */
  const churn3 = [-3, -2].map((k) => {
    const a = amountOf(months[months.length + k - 1]!), b = amountOf(months[months.length + k]!);
    return a.size ? [...a.keys()].filter((o) => !b.has(o)).length / a.size : 0;
  });
  const avgChurn = (churn3.reduce((x, y) => x + y, 0) + churnRate) / 3;
  const billed = byMonth.map((m) => m.billed);
  const growth = (billed[11]! - billed[8]!) / 3;
  const forecastLabels: string[] = [];
  const forecast: number[] = [];
  const base = Math.max(mrr.mrr, billed[11]!);
  for (let k = 1; k <= 6; k++) {
    const d = new Date(`${cur}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + k);
    forecastLabels.push(moisCourt(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`));
    forecast.push(Math.max(0, Math.round(base + growth * k)));
  }

  const counts = Object.fromEntries(tabCounts.map((t) => [t.status, t])) as Record<string, { n: number; amount: number }>;
  const unpaid = counts.impayee ?? { n: 0, amount: 0 };
  const collectRate = period!.billed ? period!.paid / period!.billed : 0;
  const payingOrgs = byPlan.reduce((a, p) => a + (p.mrr > 0 ? p.n : 0), 0);
  const arpa = payingOrgs ? mrr.mrr / payingOrgs : 0;
  const relances = rules.filter((r) => r.key.startsWith("auto_relance") || r.key === "auto_suspension_impayes");
  const lateDays = (due: string) => Math.max(0, Math.floor((Date.now() - new Date(`${due}T00:00:00+04:00`).getTime()) / 86_400_000));

  return (
    <>
      <PageHeader
        eyebrow={`${moisCourt(cur).replace(/\s\d+$/, "")} ${cur.slice(0, 4)} · revenu récurrent ${euros(mrr.mrr)} / mois`}
        title="Revenus & facturation"
        actions={<>
          <SegLinks base="/revenus" params={params} name="periode" value={periode} label="Période" options={Object.entries(PERIODS).map(([value, v]) => ({ value, label: v.label }))} />
          {canWrite ? (
            <FormModal trigger="Facture manuelle" triggerVariant="primary" triggerIcon="Plus" title="Facture manuelle" description="Pour un contrat signé hors ligne, une prestation ponctuelle ou un avoir. Elle est inscrite au journal d’audit." action={creerFacture} submitLabel="Créer">
              <Field label="Espace" htmlFor="f-org"><select id="f-org" name="organizationId" className="select" required defaultValue=""><option value="" disabled>Choisir un espace…</option>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <Field label="Type" htmlFor="f-kind"><select id="f-kind" name="kind" className="select" defaultValue="facture"><option value="facture">Facture</option><option value="avoir">Avoir</option></select></Field>
                <Field label="Moyen de paiement" htmlFor="f-method"><select id="f-method" name="method" className="select" defaultValue="virement">{Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              </div>
              <Field label="Libellé" htmlFor="f-label"><input id="f-label" name="label" className="input" required placeholder="Accompagnement au démarrage — 2 demi-journées" /></Field>
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <Field label="Montant HT (€)" htmlFor="f-amount"><input id="f-amount" name="amount" className="input num" inputMode="decimal" required placeholder="349,00" /></Field>
                <Field label="Échéance" htmlFor="f-due"><input id="f-due" name="dueAt" type="date" className="input" required defaultValue={today()} /></Field>
              </div>
            </FormModal>
          ) : null}
        </>}
      />

      <div className="grid cols-auto-s">
        <KpiCard label={periode === "mois" ? "Encaissé ce mois" : `Encaissé (${PERIODS[periode].label.toLowerCase()})`} value={euros(period!.paid)} foot={`${pourcent(collectRate)} des échéances`} />
        <KpiCard label={periode === "mois" ? "Facturé ce mois" : `Facturé (${PERIODS[periode].label.toLowerCase()})`} value={euros(period!.billed)} foot={`${period!.n} facture${period!.n > 1 ? "s" : ""}${period!.credits ? ` · avoirs ${euros(period!.credits)}` : ""}`} />
        <KpiCard label="Impayés" value={euros(unpaid.amount)} tone={unpaid.n ? "rouge" : undefined} foot={unpaid.n ? <><span className="delta-down">{unpaid.n} facture{unpaid.n > 1 ? "s" : ""}</span>à relancer</> : "Aucun impayé"} />
        <KpiCard label="Revenu moyen par espace" value={euros(arpa)} foot={`${payingOrgs} espace${payingOrgs > 1 ? "s" : ""} payant${payingOrgs > 1 ? "s" : ""}`} />
        <KpiCard label="Attrition mensuelle" value={pourcent(churnRate, 1)} tone={churnRate > 0.03 ? "rouge" : undefined} foot={nChurn ? <><span className="delta-down">{nChurn} résiliation{nChurn > 1 ? "s" : ""}</span>ce mois</> : `Moyenne 3 mois : ${pourcent(avgChurn, 1)}`} />
      </div>

      <div className="split">
        <div className="card">
          <div className="card-h"><div className="col g2"><h2 className="h3">Mouvement du revenu mensuel</h2><span className="small muted">{moisCourt(prev)} → {moisCourt(cur)} · d’après les factures émises</span></div>
            <Badge tone={curTotal >= prevTotal ? "emeraude" : "rouge"}>{curTotal >= prevTotal ? "+" : "−"}{euros(Math.abs(curTotal - prevTotal))} net</Badge></div>
          <Waterfall ariaLabel="Mouvement du revenu mensuel" steps={[
            { label: moisCourt(prev), value: prevTotal, kind: "total" },
            { label: `Nouveaux (${nNew})`, value: nouveaux, kind: "plus" },
            { label: "Hausses", value: hausses, kind: "plus", color: "mauve" },
            { label: "Baisses", value: baisses, kind: "moins" },
            { label: `Résiliations (${nChurn})`, value: resiliations, kind: "moins" },
            { label: moisCourt(cur), value: curTotal, kind: "total" },
          ]} />
        </div>
        <div className="card">
          <div className="card-h"><h2 className="h3">Répartition du revenu mensuel</h2><span className="small muted">{euros(mrr.mrr)}</span></div>
          {mrr.mrr ? (
            <Donut ariaLabel="Revenu mensuel par offre" format="euros" center={euros(mrr.mrr)} sub="par mois"
              segments={byPlan.filter((p) => p.mrr > 0).sort((a, b) => b.mrr - a.mrr).map((p) => ({ label: `${planLabel(p.plan)} · ${p.n} espace${p.n > 1 ? "s" : ""}${p.plan in PLANS && PLANS[p.plan as keyof typeof PLANS].priceCents ? ` × ${euros(PLANS[p.plan as keyof typeof PLANS].priceCents)}` : " sur devis"}`, value: p.mrr, color: PLAN_COLOR[p.plan] ?? "mauve" }))} />
          ) : <Empty icon={CreditCard} title="Aucun abonnement payant" />}
        </div>
      </div>

      <div className="card">
        <div className="card-h">
          <div className="col g2"><h2 className="h3">Facturé et prévision</h2><span className="small muted">12 mois de factures, puis 6 mois projetés sur la tendance des 3 derniers mois ({growth >= 0 ? "+" : "−"}{euros(Math.abs(growth))}/mois)</span></div>
        </div>
        <LineChart ariaLabel="Facturation mensuelle et prévision" format="euros" height={200}
          labels={[...byMonth.map((m) => m.label), ...forecastLabels]}
          series={[
            { name: "Facturé", color: "ink", values: [...byMonth.map((m) => m.billed), ...forecast.map(() => null)] },
            { name: "Encaissé", color: "emeraude", values: [...byMonth.map((m) => m.paid), ...forecast.map(() => null)] },
            { name: "Prévision", color: "mauve", dashed: true, values: [...byMonth.map((m, i) => (i === 11 ? m.billed : null)), ...forecast] },
          ]} />
      </div>

      <div className="card card-flush" id="factures">
        <div className="card-h" style={{ padding: "16px 20px" }}>
          <div className="tabs" style={{ border: 0 }} role="tablist">
            {TABS.map((t) => {
              const n = t.value === "impayees" ? counts.impayee?.n : t.value === "a_venir" ? counts.en_attente?.n : t.value === "avoirs" ? counts.avoir?.n : undefined;
              return (
                <Link key={t.value} role="tab" aria-selected={onglet === t.value} className={`tab${onglet === t.value ? " on" : ""}`} href={hrefWith("/revenus", params, { onglet: t.value || null }) + "#factures"} scroll={false}>
                  {t.label}{n ? <Badge tone={t.value === "impayees" ? "rouge" : "neutral"}>{n}</Badge> : null}
                </Link>
              );
            })}
          </div>
          <form className="row g8" action="/revenus">
            {onglet ? <input type="hidden" name="onglet" value={onglet} /> : null}
            {periode !== "mois" ? <input type="hidden" name="periode" value={periode} /> : null}
            <div className="input-wrap" style={{ width: 240 }}><Search className="i i-sm" /><input name="q" className="input" defaultValue={q} aria-label="Rechercher une facture" placeholder="N°, espace, libellé…" /></div>
            {q ? <Link className="btn btn-sm btn-ghost" href={hrefWith("/revenus", params, { q: null })}>Effacer</Link> : null}
          </form>
        </div>
        {list.length === 0 ? (
          <div style={{ padding: 20 }}><Empty icon={FileText} title="Aucune facture">{q ? "Aucune facture ne correspond à cette recherche." : "Rien dans cette catégorie."}</Empty></div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>N° facture</th><th>Espace</th><th>Libellé</th><th>Moyen</th><th>Échéance</th><th className="r">Montant HT</th><th>Statut</th><th className="r"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {list.map(({ inv, org, plan, hosting }) => {
                  const late = inv.status === "impayee" ? lateDays(inv.dueAt) : 0;
                  return (
                    <tr key={inv.id}>
                      <td className="mono">{inv.number}</td>
                      <td><Link href={`/espaces/${inv.organizationId}`} className="row-link"><span className="strong">{org}</span></Link><div className="xs faint">{plan ? planLabel(plan) : ""}{hosting === "dedie" ? " · dédié" : ""}</div></td>
                      <td className="muted truncate" style={{ maxWidth: 260 }} title={inv.label}>{inv.label}</td>
                      <td>{inv.method ? METHOD_LABEL[inv.method] ?? inv.method : "—"}</td>
                      <td>{dateCourte(inv.dueAt)}{inv.paidAt ? <div className="xs faint">payée le {dateCourte(inv.paidAt)}</div> : null}</td>
                      <td className="r num">{euros(inv.amountCents, { decimals: true })}</td>
                      <td><Badge tone={INVOICE_TONE[inv.status] ?? "neutral"} dot>{INVOICE_LABEL[inv.status] ?? inv.status}{late ? ` · J+${late}` : ""}</Badge></td>
                      <td className="r">
                        {canWrite && (inv.status === "impayee" || inv.status === "en_attente") ? (
                          <div className="row g4" style={{ justifyContent: "flex-end" }}>
                            {inv.status === "impayee" ? <ActionButton action={relancerFacture.bind(null, inv.id)} icon="Mail">Relancer</ActionButton> : null}
                            <ConfirmButton action={marquerPayee.bind(null, inv.id)} icon="Check" variant="ghost" title={`Marquer ${inv.number} comme payée ?`} body={`${org} · ${euros(inv.amountCents, { decimals: true })}. À utiliser pour un virement reçu hors Stripe. Si c’était le dernier impayé, l’espace repasse en actif.`} confirmLabel="Marquer payée" confirmVariant="emeraude">Payée</ConfirmButton>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination base="/revenus" params={params} page={page} pageSize={PAGE_SIZE} total={total} label="factures" />
      </div>

      <div className="grid cols-auto-l">
        <div className="card">
          <div className="card-h"><h2 className="h3">Relances automatiques</h2><Link className="small" href="/automatisations">Configurer</Link></div>
          {relances.length ? (
            <div className="list">
              {relances.map((r) => (
                <div key={r.key} className="list-item">
                  <Badge tone={r.key === "auto_suspension_impayes" ? "rouge" : "neutral"}>J+{r.delayDays}</Badge>
                  <span className="grow small">{r.actions}</span>
                  <Badge tone={r.enabled ? "emeraude" : "outline"}>{r.enabled ? "Active" : "Inactive"}</Badge>
                </div>
              ))}
            </div>
          ) : <p className="small muted">Aucune règle configurée.</p>}
        </div>

        <div className="card">
          <div className="card-h">
            <h2 className="h3">Encaissement Stripe</h2>
            {!stripe.configured ? <Badge tone="outline">Non configuré</Badge> : !stripe.ok ? <Badge tone="rouge" dot>Injoignable</Badge> : <Badge tone={stripe.testMode ? "roi" : "emeraude"} dot>{stripe.testMode ? "Connecté · mode test" : "Connecté"}</Badge>}
          </div>
          {!stripe.configured ? (
            <p className="small muted">Renseignez <span className="mono">STRIPE_SECRET_KEY</span> pour afficher le solde et les derniers paiements (cartes et prélèvements SEPA).</p>
          ) : !stripe.ok ? (
            <p className="small c-rouge">Stripe n’a pas répondu : {stripe.error}</p>
          ) : (
            <>
              <div className="row g16 wrap">
                <div className="col g2"><span className="xs muted">Disponible</span><span className="display num" style={{ fontSize: 22, fontWeight: 600 }}>{stripe.available.map((b) => euros(b.amount)).join(" · ") || euros(0)}</span></div>
                <div className="col g2"><span className="xs muted">En transit</span><span className="display num" style={{ fontSize: 22, fontWeight: 600 }}>{stripe.pending.map((b) => euros(b.amount)).join(" · ") || euros(0)}</span></div>
              </div>
              {stripe.payments.length ? (
                <div className="list">
                  {stripe.payments.map((p) => (
                    <div key={p.id} className="list-item">
                      <div className="grow" style={{ minWidth: 0 }}><p className="small strong truncate">{p.description || p.email || p.id}</p><p className="xs faint">{dateHeure(p.created)}{p.method ? ` · ${p.method === "card" ? "carte" : p.method === "sepa_debit" ? "SEPA" : p.method}` : ""}</p></div>
                      <span className="small num strong">{euros(p.amount, { decimals: true })}</span>
                      <Badge tone={p.refunded ? "outline" : p.status === "succeeded" ? "emeraude" : p.status === "pending" ? "roi" : "rouge"}>{p.refunded ? "Remboursé" : p.status === "succeeded" ? "Réussi" : p.status === "pending" ? "En cours" : "Échoué"}</Badge>
                    </div>
                  ))}
                </div>
              ) : <p className="small muted">Aucun paiement sur ce compte Stripe pour le moment.</p>}
              <a className="small" href={stripe.testMode ? "https://dashboard.stripe.com/test/payments" : "https://dashboard.stripe.com/payments"} target="_blank" rel="noreferrer">Ouvrir le tableau de bord Stripe</a>
            </>
          )}
        </div>

        <div className="card">
          <div className="card-h"><h2 className="h3">Revenu par offre</h2><span className="small muted">Abonnements en cours</span></div>
          <div className="list">
            {["pro", "reseau", "essentiel", "essai"].map((p) => {
              const row = byPlan.find((x) => x.plan === p);
              return (
                <div key={p} className="list-item">
                  <i className="sw" style={{ background: `var(--${p === "pro" ? "ink" : p === "reseau" ? "roi" : p === "essentiel" ? "text-4" : "bg-4"})` }} />
                  <div className="grow"><p className="small strong">{planLabel(p)}</p><p className="xs muted">{row?.n ?? 0} espace{(row?.n ?? 0) > 1 ? "s" : ""}{p in PLANS && PLANS[p as keyof typeof PLANS].priceCents ? ` × ${euros(PLANS[p as keyof typeof PLANS].priceCents)}` : p === "reseau" ? " sur devis" : ""}</p></div>
                  <div className="col" style={{ alignItems: "flex-end" }}><span className="small num strong">{euros(row?.mrr ?? 0)}</span><span className="xs faint">{mrr.mrr ? pourcent((row?.mrr ?? 0) / mrr.mrr) : "—"}</span></div>
                </div>
              );
            })}
          </div>
          <p className="xs faint">Évolution du facturé vs mois précédent : <Delta value={pctDelta(byMonth[11]!.billed, byMonth[10]!.billed)} suffix=" %" /> ({nombre(byMonth[11]!.n)} factures ce mois).</p>
        </div>
      </div>
    </>
  );
}
