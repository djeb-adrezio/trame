import { CONTRACT_TYPES, dateCourte, euros, fullName, nombre } from "@trame/core";
import { and, company, contract, count, db, desc, eq, formation, inArray, invoice, learner, sql } from "@trame/db";
import { Card, CardHeader, Empty, Kpi, StatusBadge, cn } from "@trame/ui";
import { AlertTriangle, Download, FileText, Info, Landmark, Receipt, Wallet, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { modulePage } from "@/lib/app/ctx";
import { INVOICE_STATUSES, PAYER_TYPES } from "@/lib/app/facturation-labels";
import { invoiceConditions, isOverdue, todayYmd } from "@/lib/app/facturation";
import { ActionButton } from "../../_components/action-button";
import { PageHeader } from "../../_components/page-header";
import { Pagination, pageOf } from "../../_components/pagination";
import { SearchParamInput, SegParam, SelectParam } from "../../_components/url-filters";
import { cancelInvoice, emitInvoice, markInvoiceLate, markInvoicePaid, remindAllLate, remindInvoice } from "./actions";
import { InvoiceActions } from "./_components/invoice-actions";
import { NewInvoiceButton } from "./_components/new-invoice";

export const metadata: Metadata = { title: "Facturation & finances" };

const PAGE_SIZE = 25;
const MONTHS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
type SP = { q?: string; statut?: string; payeur?: string; page?: string; onglet?: string; annee?: string };

export default async function FacturationPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await modulePage("facturation");
  const sp = await searchParams;
  const tab = sp.onglet === "bpf" ? "bpf" : "factures";
  const year = String(new Date().getFullYear());
  const qs = new URLSearchParams(Object.entries({ q: sp.q, statut: sp.statut, payeur: sp.payeur }).filter(([, v]) => v) as [string, string][]).toString();

  return (
    <>
      <PageHeader
        title="Facturation & finances"
        subtitle={`Exercice ${year} · factures aux OPCO, entreprises, CPF, Région et France Travail.`}
        breadcrumb={[{ label: "Qualité & admin" }, { label: "Facturation" }]}
        actions={tab === "factures" ? <FacturesActions orgId={ctx.org.id} exportQs={qs} /> : null}
      />
      <nav className="tabs" aria-label="Sections de la facturation">
        <Link href="/app/facturation" className={cn("tab", tab === "factures" && "on")} aria-current={tab === "factures" ? "page" : undefined}><Receipt className="i i-sm" />Factures</Link>
        <Link href="/app/facturation?onglet=bpf" className={cn("tab", tab === "bpf" && "on")} aria-current={tab === "bpf" ? "page" : undefined}><Landmark className="i i-sm" />Bilan pédagogique et financier</Link>
      </nav>
      {tab === "bpf" ? <Bpf orgId={ctx.org.id} year={sp.annee && /^\d{4}$/.test(sp.annee) ? sp.annee : String(Number(year))} /> : <Factures orgId={ctx.org.id} sp={sp} year={year} />}
    </>
  );
}

async function FacturesActions({ orgId, exportQs }: { orgId: string; exportQs: string }) {
  const rows = await db.select({ id: contract.id, type: contract.type, funder: contract.funder, npec: contract.npecCents, total: contract.totalCents, firstName: learner.firstName, lastName: learner.lastName, companyName: company.name })
    .from(contract).innerJoin(learner, eq(learner.id, contract.learnerId)).leftJoin(company, eq(company.id, contract.companyId))
    .where(and(eq(contract.organizationId, orgId), inArray(contract.status, ["accepte", "depose", "signe"])))
    .orderBy(learner.lastName).limit(400);
  const contracts = rows.map((r) => {
    const payerType = r.type === "cpf" ? "cpf" : r.type === "convention" ? "entreprise" : "opco";
    const base = r.npec ?? r.total;
    return {
      id: r.id,
      label: `${fullName(r)} — ${CONTRACT_TYPES[r.type as keyof typeof CONTRACT_TYPES] ?? r.type}${r.funder ? ` · ${r.funder}` : ""}`,
      payerType,
      payerName: r.funder ?? r.companyName ?? "",
      amount: base ? String(base / 100).replace(".", ",") : "",
      object: payerType === "opco" ? `Prise en charge NPEC · ${fullName(r)}` : `Formation · ${fullName(r)}`,
    };
  });
  return (
    <>
      <a className="btn" href={`/app/facturation/export${exportQs ? `?${exportQs}` : ""}`} download><Download className="i i-sm" />Export CSV</a>
      <NewInvoiceButton contracts={contracts} />
    </>
  );
}

async function Factures({ orgId, sp, year }: { orgId: string; sp: SP; year: string }) {
  const page = pageOf(sp);
  const today = todayYmd();
  const cond = invoiceConditions(orgId, sp);
  const [rows, [{ n: total } = { n: 0 }], all] = await Promise.all([
    db.select({ i: invoice, l: { firstName: learner.firstName, lastName: learner.lastName, id: learner.id } })
      .from(invoice).leftJoin(learner, eq(learner.id, invoice.learnerId)).where(cond)
      .orderBy(sql`case ${invoice.status} when 'brouillon' then 0 when 'en_retard' then 1 when 'emise' then 2 else 3 end`, desc(invoice.issuedAt), desc(invoice.number))
      .limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(invoice).leftJoin(learner, eq(learner.id, invoice.learnerId)).where(cond),
    db.select({ status: invoice.status, amountCents: invoice.amountCents, issuedAt: invoice.issuedAt, dueAt: invoice.dueAt, paidAt: invoice.paidAt, payerName: invoice.payerName, payerType: invoice.payerType })
      .from(invoice).where(eq(invoice.organizationId, orgId)),
  ]);

  const billed = all.filter((i) => ["emise", "en_retard", "payee"].includes(i.status) && (i.issuedAt ?? "").startsWith(year));
  const paid = all.filter((i) => i.status === "payee" && i.paidAt && String(i.paidAt.getFullYear()) === year);
  const open = all.filter((i) => ["emise", "en_retard"].includes(i.status));
  const late = open.filter((i) => isOverdue(i, today));
  const late30 = late.filter((i) => i.dueAt && i.dueAt < todayYmd(-30));
  const sum = (xs: { amountCents: number }[]) => xs.reduce((a, x) => a + x.amountCents, 0);
  const opcoPaid = sum(paid.filter((i) => i.payerType === "opco"));

  const monthly = Array.from({ length: 12 }, (_, m) => sum(paid.filter((i) => i.paidAt!.getMonth() === m)));
  const maxM = Math.max(1, ...monthly);
  const currentMonth = new Date().getMonth();
  const byPayer = new Map<string, { n: number; cents: number }>();
  for (const i of late) {
    const k = i.payerName;
    const v = byPayer.get(k) ?? { n: 0, cents: 0 };
    byPayer.set(k, { n: v.n + 1, cents: v.cents + i.amountCents });
  }
  const groups = [...byPayer.entries()].sort((a, b) => b[1].cents - a[1].cents);
  const drafts = all.filter((i) => i.status === "brouillon").length;
  const params = { q: sp.q, statut: sp.statut, payeur: sp.payeur };
  const filtered = !!(sp.q || sp.statut || sp.payeur);

  return (
    <>
      <div className="grid cols-auto-s">
        <Kpi label={`Facturé en ${year}`} value={euros(sum(billed))} icon={Receipt} foot={`${nombre(billed.length)} factures émises · ${nombre(drafts)} brouillon${drafts > 1 ? "s" : ""}`} />
        <Kpi label={`Encaissé en ${year}`} value={euros(sum(paid))} icon={Wallet} foot={`dont ${euros(opcoPaid)} des OPCO`} />
        <Kpi label="Reste à encaisser" value={euros(sum(open))} icon={FileText} foot={`${nombre(open.length)} factures, tous financeurs`} />
        <Kpi label="En retard" value={euros(sum(late))} tone={late.length ? "rouge" : undefined} icon={AlertTriangle} foot={`${nombre(late.length)} factures · ${nombre(late30.length)} à plus de 30 jours`} />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        <section className="card card-flush" style={{ flex: "999 1 640px", minWidth: 0 }}>
          <div className="row g8 wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
            <SegParam param="payeur" label="Type de financeur" options={[{ value: "", label: "Toutes" }, { value: "opco", label: "OPCO" }, { value: "region", label: "Région" }, { value: "cpf", label: "CPF" }, { value: "entreprise", label: "Entreprises" }, { value: "france_travail", label: "France Travail" }, { value: "apprenant", label: "Particuliers" }]} />
            <div className="row g8 wrap" style={{ marginLeft: "auto" }}>
              <SelectParam param="statut" label="Statut" allLabel="Tous les statuts" options={Object.entries(INVOICE_STATUSES).map(([k, v]) => ({ value: k, label: v }))} />
              <SearchParamInput placeholder="N°, financeur, apprenant" label="Rechercher une facture" style={{ maxWidth: 260 }} />
            </div>
          </div>
          {rows.length === 0 ? (
            <Empty icon={Receipt} title={filtered ? "Aucune facture ne correspond à ces filtres" : "Aucune facture pour le moment"}>
              {filtered ? "Modifiez ou effacez les filtres." : "Créez une facture ou facturez une échéance depuis un contrat pris en charge."}
            </Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>N°</th><th>Financeur</th><th>Objet</th><th className="r">Montant</th><th>Échéance</th><th>Statut</th><th className="r"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {rows.map(({ i, l }) => {
                    const overdue = isOverdue(i, today);
                    const shownStatus = overdue ? "en_retard" : i.status;
                    return (
                      <tr key={i.id}>
                        <td className="mono">{i.number}</td>
                        <td><span className="col" style={{ lineHeight: 1.3 }}><span className="strong">{i.payerName}</span><span className="xs faint">{PAYER_TYPES[i.payerType as keyof typeof PAYER_TYPES] ?? i.payerType}</span></span></td>
                        <td className="muted" style={{ whiteSpace: "normal", minWidth: 220 }}>
                          <span className="col" style={{ lineHeight: 1.3 }}>
                            <span>{i.label}</span>
                            {l?.id ? <Link href={`/app/apprenants/${l.id}`} className="xs">{fullName(l)}</Link> : null}
                          </span>
                        </td>
                        <td className="r num strong">{euros(i.amountCents, { decimals: true })}</td>
                        <td className={cn("num", overdue ? "c-rouge" : "muted")}>{i.status === "payee" ? <span className="xs">payée le {dateCourte(i.paidAt)}</span> : dateCourte(i.dueAt)}</td>
                        <td><StatusBadge status={shownStatus} label={INVOICE_STATUSES[shownStatus as keyof typeof INVOICE_STATUSES] ?? shownStatus} /></td>
                        <td className="r">
                          <InvoiceActions number={i.number} status={i.status} overdue={overdue}
                            emit={emitInvoice.bind(null, i.id)} pay={markInvoicePaid.bind(null, i.id)} remind={remindInvoice.bind(null, i.id)}
                            late={markInvoiceLate.bind(null, i.id)} cancel={cancelInvoice.bind(null, i.id)} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/app/facturation" params={params} />
        </section>

        <aside className="col g16" style={{ flex: "1 1 320px", minWidth: 0 }}>
          <Card style={{ gap: 10 }}>
            <CardHeader title={`Encaissements ${year}`} actions={<span className="xs faint">par mois</span>} />
            <div className="bars" style={{ height: 110 }} role="img" aria-label={`Encaissements mensuels ${year} : ${monthly.map((v, m) => `${MONTHS[m]} ${euros(v)}`).join(", ")}`}>
              {monthly.map((v, m) => <i key={m} className={m === currentMonth ? "emeraude" : m > currentMonth ? "soft" : undefined} style={{ height: `${Math.max(2, Math.round((v / maxM) * 100))}%` }} title={`${MONTHS[m]} : ${euros(v)}`} />)}
            </div>
            <div className="axis"><span>Janv.</span><span>Avr.</span><span>Juil.</span><span>Oct.</span><span>Déc.</span></div>
          </Card>
          <section className="boost">
            <div className="boost-h"><span className="boost-mark"><Zap className="i" /></span>Relances prêtes</div>
            {late.length ? (
              <>
                <span className="small" style={{ color: "var(--text-2)" }}>{nombre(late.length)} facture{late.length > 1 ? "s" : ""} en retard, regroupée{late.length > 1 ? "s" : ""} par financeur. Les entreprises et particuliers sont relancés par e-mail ; les OPCO se relancent depuis leur espace en ligne.</span>
                <div className="col g6 small">
                  {groups.slice(0, 5).map(([k, v]) => (
                    <div key={k} className="row between g8"><span className="truncate">{k} · {v.n} facture{v.n > 1 ? "s" : ""}</span><span className="strong num">{euros(v.cents)}</span></div>
                  ))}
                  {groups.length > 5 ? <span className="xs faint">et {groups.length - 5} autre{groups.length - 5 > 1 ? "s" : ""} financeur{groups.length - 5 > 1 ? "s" : ""}</span> : null}
                </div>
                <div className="row g8 wrap">
                  <ActionButton action={remindAllLate} className="btn btn-sm btn-mauve" confirm={`Envoyer les relances pour ${late.length} facture(s) en retard ?`}>Envoyer les relances</ActionButton>
                  <Link href="/app/facturation?statut=en_retard" className="btn btn-sm btn-soft-mauve">Voir les factures</Link>
                </div>
              </>
            ) : <span className="small" style={{ color: "var(--text-2)" }}>Aucune facture en retard : rien à relancer aujourd'hui.</span>}
          </section>
          <Card style={{ gap: 12 }}>
            <CardHeader title="Bilan pédagogique et financier" actions={<span className="badge badge-outline">Exercice {year}</span>} />
            <span className="small muted">trame prépare le cadre C (produits par financeur) et l'effectif formé à partir de vos factures et contrats. À transmettre avant le 31 mai {Number(year) + 1}.</span>
            <Link href={`/app/facturation?onglet=bpf&annee=${year}`} className="btn btn-sm" style={{ alignSelf: "flex-start" }}><Landmark className="i i-sm" />Préparer le BPF</Link>
          </Card>
        </aside>
      </div>
    </>
  );
}

/* ---------- Bilan pédagogique et financier (synthèse simple) ---------- */
const BPF_LINES: { key: string; label: string; match: (i: { payerType: string; contractType: string | null }) => boolean }[] = [
  { key: "entreprises", label: "Entreprises, pour la formation de leurs salariés", match: (i) => i.payerType === "entreprise" },
  { key: "opco_app", label: "OPCO — contrats d'apprentissage", match: (i) => i.payerType === "opco" && i.contractType === "apprentissage" },
  { key: "opco_pro", label: "OPCO — contrats de professionnalisation", match: (i) => i.payerType === "opco" && i.contractType === "professionnalisation" },
  { key: "opco_autres", label: "OPCO — autres dispositifs (plan, Pro-A…)", match: (i) => i.payerType === "opco" && i.contractType !== "apprentissage" && i.contractType !== "professionnalisation" },
  { key: "cpf", label: "Compte personnel de formation (Caisse des Dépôts)", match: (i) => i.payerType === "cpf" },
  { key: "region", label: "Conseil régional (Région Réunion)", match: (i) => i.payerType === "region" },
  { key: "france_travail", label: "France Travail", match: (i) => i.payerType === "france_travail" },
  { key: "particuliers", label: "Personnes à titre individuel et à leurs frais", match: (i) => i.payerType === "apprenant" },
];

async function Bpf({ orgId, year }: { orgId: string; year: string }) {
  const from = `${year}-01-01`;
  const to = `${year}-12-31`;
  const [invs, people, [{ min } = { min: null }]] = await Promise.all([
    db.select({ amountCents: invoice.amountCents, payerType: invoice.payerType, status: invoice.status, contractType: contract.type })
      .from(invoice).leftJoin(contract, eq(contract.id, invoice.contractId))
      .where(and(eq(invoice.organizationId, orgId), inArray(invoice.status, ["emise", "en_retard", "payee"]), sql`${invoice.issuedAt} between ${from} and ${to}`)),
    db.select({ learnerId: contract.learnerId, type: contract.type, hours: formation.durationHours })
      .from(contract).innerJoin(learner, eq(learner.id, contract.learnerId)).leftJoin(formation, eq(formation.id, learner.formationId))
      .where(and(eq(contract.organizationId, orgId), inArray(contract.status, ["signe", "depose", "accepte", "rompu"]),
        sql`coalesce(${contract.startDate}, ${from}) <= ${to}`, sql`coalesce(${contract.endDate}, ${to}) >= ${from}`)),
    db.select({ min: sql<string | null>`min(${invoice.issuedAt})` }).from(invoice).where(eq(invoice.organizationId, orgId)),
  ]);
  const lines = BPF_LINES.map((l) => {
    const xs = invs.filter((i) => l.match(i));
    return { ...l, n: xs.length, cents: xs.reduce((a, x) => a + x.amountCents, 0), paid: xs.filter((x) => x.status === "payee").reduce((a, x) => a + x.amountCents, 0) };
  });
  const totalCents = lines.reduce((a, l) => a + l.cents, 0);
  const seen = new Set<string>();
  const byType = new Map<string, { n: number; hours: number; withHours: number }>();
  for (const p of people) {
    const k = `${p.type}:${p.learnerId}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const v = byType.get(p.type) ?? { n: 0, hours: 0, withHours: 0 };
    byType.set(p.type, { n: v.n + 1, hours: v.hours + (p.hours ?? 0), withHours: v.withHours + (p.hours ? 1 : 0) });
  }
  const firstYear = min ? Number(String(min).slice(0, 4)) : Number(year);
  const nowYear = new Date().getFullYear();
  const years = Array.from({ length: Math.max(1, nowYear - Math.min(firstYear, nowYear) + 1) }, (_, k) => String(nowYear - k)).slice(0, 6);
  const totalPeople = [...byType.values()].reduce((a, v) => a + v.n, 0);
  const totalHours = [...byType.values()].reduce((a, v) => a + v.hours, 0);

  return (
    <>
      <div className="row between wrap g12">
        <p className="small muted" style={{ maxWidth: 760 }}>Synthèse indicative établie à partir des factures émises sur l'année civile et des contrats actifs. Vérifiez chaque ligne avant de reporter les montants dans le formulaire du BPF (Cerfa n° 10443) sur Mon Activité Formation.</p>
        <SelectParam param="annee" label="Exercice" allLabel={`Exercice ${nowYear}`} options={years.filter((y) => y !== String(nowYear)).map((y) => ({ value: y, label: `Exercice ${y}` }))} />
      </div>
      <div className="grid cols-auto-s">
        <Kpi label={`Produits ${year}`} value={euros(totalCents)} icon={Receipt} foot={`${nombre(invs.length)} factures émises`} />
        <Kpi label="Apprentis et stagiaires" value={nombre(totalPeople)} icon={FileText} foot="contrats actifs sur l'exercice" />
        <Kpi label="Heures de formation" value={nombre(totalHours)} icon={Landmark} foot="durée prévue des parcours" />
      </div>
      <div className="split">
        <section className="card card-flush">
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}><h2 className="h3">Cadre C — Origine des produits</h2><span className="xs faint">Montants hors taxes facturés en {year}</span></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Origine</th><th className="r">Factures</th><th className="r">Montant</th><th className="r">dont encaissé</th></tr></thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.key} style={l.cents ? undefined : { color: "var(--text-4)" }}>
                    <td style={{ whiteSpace: "normal" }}>{l.label}</td><td className="r num">{nombre(l.n)}</td><td className="r num strong">{euros(l.cents)}</td><td className="r num muted">{euros(l.paid)}</td>
                  </tr>
                ))}
                <tr><td className="strong">Total des produits de la formation</td><td className="r num strong">{nombre(invs.length)}</td><td className="r num strong">{euros(totalCents)}</td><td className="r num strong">{euros(lines.reduce((a, l) => a + l.paid, 0))}</td></tr>
              </tbody>
            </table>
          </div>
        </section>
        <section className="card card-flush">
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}><h2 className="h3">Personnes formées et heures</h2><span className="xs faint">Par type de dispositif, contrats actifs en {year}</span></div>
          {totalPeople === 0 ? (
            <Empty icon={FileText} title="Aucun contrat actif sur cet exercice" />
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Dispositif</th><th className="r">Personnes</th><th className="r">Heures</th></tr></thead>
                <tbody>
                  {[...byType.entries()].map(([k, v]) => (
                    <tr key={k}>
                      <td>{CONTRACT_TYPES[k as keyof typeof CONTRACT_TYPES] ?? k}</td>
                      <td className="r num">{nombre(v.n)}</td>
                      <td className="r num">{nombre(v.hours)}{v.withHours < v.n ? <span className="xs faint"> ({v.n - v.withHours} sans durée)</span> : null}</td>
                    </tr>
                  ))}
                  <tr><td className="strong">Total</td><td className="r num strong">{nombre(totalPeople)}</td><td className="r num strong">{nombre(totalHours)}</td></tr>
                </tbody>
              </table>
            </div>
          )}
          <div className="row g10" style={{ padding: "12px 16px", borderTop: "1px solid var(--line)" }}>
            <Info className="i i-sm faint" aria-hidden="true" />
            <span className="xs muted">Les heures correspondent à la durée prévue de chaque formation (fiche catalogue). Pour un bilan exact, rapprochez-les des heures réellement émargées.</span>
          </div>
        </section>
      </div>
    </>
  );
}
