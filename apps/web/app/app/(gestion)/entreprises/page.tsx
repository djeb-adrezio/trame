import { dateCourte, nombre, OPCOS } from "@trame/core";
import { and, asc, company, count, db, eq, formation, ilike, isNotNull, jobOffer, learner, or } from "@trame/db";
import { Badge, Empty, Kpi } from "@trame/ui";
import { Briefcase, Building2, GraduationCap, Plus, Save, UserX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { SQL } from "drizzle-orm";
import { staffPage } from "@/lib/app/ctx";
import { matchingData } from "@/lib/app/entreprises";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { Dialog } from "../../_components/dialog";
import { PageHeader } from "../../_components/page-header";
import { Pagination, pageOf } from "../../_components/pagination";
import { SearchParamInput, SelectParam } from "../../_components/url-filters";
import { saveCompany } from "./actions";
import { CompanyFields } from "./_components/fields";
import { MatchingList } from "./_components/matching";
import { OfferStatusMenu } from "./_components/offer-status";

export const metadata: Metadata = { title: "Entreprises" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const PAGE_SIZE = 25;

export default async function EntreprisesPage({ searchParams }: { searchParams: SP }) {
  const ctx = await staffPage();
  const sp = await searchParams;
  const org = ctx.org.id;
  const tab = ["offres", "rapprochement"].includes(one(sp.onglet)) ? one(sp.onglet) : "entreprises";
  const q = one(sp.q).trim();
  const sector = one(sp.secteur);
  const opco = one(sp.opco);
  const offerStatus = one(sp.statut);
  const page = pageOf({ page: one(sp.page) });

  const [placedRows, openRows, sectors, matching, [{ n: companiesTotal } = { n: 0 }]] = await Promise.all([
    db.select({ companyId: learner.companyId, n: count() }).from(learner).where(and(eq(learner.organizationId, org), isNotNull(learner.companyId))).groupBy(learner.companyId),
    db.select({ companyId: jobOffer.companyId, n: count() }).from(jobOffer).where(and(eq(jobOffer.organizationId, org), eq(jobOffer.status, "ouverte"))).groupBy(jobOffer.companyId),
    db.selectDistinct({ sector: company.sector }).from(company).where(and(eq(company.organizationId, org), isNotNull(company.sector))).orderBy(asc(company.sector)),
    matchingData(org),
    db.select({ n: count() }).from(company).where(and(eq(company.organizationId, org), eq(company.partner, true))),
  ]);
  const placed = new Map(placedRows.map((r) => [r.companyId, r.n]));
  const open = new Map(openRows.map((r) => [r.companyId, r.n]));
  const placedTotal = placedRows.reduce((a, r) => a + r.n, 0);
  const openTotal = openRows.reduce((a, r) => a + r.n, 0);

  const params = { onglet: tab === "entreprises" ? undefined : tab, q: q || undefined, secteur: sector || undefined, opco: opco || undefined, statut: offerStatus || undefined };
  const tabHref = (t: string) => (t === "entreprises" ? "/app/entreprises" : `/app/entreprises?onglet=${t}`);

  return (
    <>
      <PageHeader
        title="Entreprises"
        subtitle="Entreprises partenaires, maîtres d'apprentissage et offres d'alternance."
        breadcrumb={[{ label: "Parcours" }, { label: "Entreprises" }]}
        actions={
          <Dialog title="Nouvelle entreprise" description="Ajoutez une entreprise d'accueil ou un partenaire du centre." triggerClassName="btn btn-primary" trigger={<><Plus className="i i-sm" />Nouvelle entreprise</>} width={640}>
            <ActionForm action={saveCompany} className="col g12">
              <CompanyFields prefix="new" />
              <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…"><Save className="i i-sm" />Créer l'entreprise</SubmitButton></div>
            </ActionForm>
          </Dialog>
        }
      />

      <div className="grid cols-auto-s">
        <Kpi label="Entreprises partenaires" value={nombre(companiesTotal)} icon={Building2} />
        <Kpi label="Apprentis placés" value={nombre(placedTotal)} icon={GraduationCap} foot="en entreprise" />
        <Kpi label="Offres ouvertes" value={nombre(openTotal)} icon={Briefcase} foot="bourse à l'alternance" />
        <Kpi label="Admis sans entreprise" value={nombre(matching.candidates.length)} icon={UserX} tone={matching.candidates.length ? "rouge" : undefined} foot="à placer" />
      </div>

      <nav className="tabs" aria-label="Sections">
        <Link href={tabHref("entreprises")} className={`tab${tab === "entreprises" ? " on" : ""}`} aria-current={tab === "entreprises" ? "page" : undefined}>Entreprises</Link>
        <Link href={tabHref("offres")} className={`tab${tab === "offres" ? " on" : ""}`} aria-current={tab === "offres" ? "page" : undefined}>Offres d'alternance <Badge>{openTotal}</Badge></Link>
        <Link href={tabHref("rapprochement")} className={`tab${tab === "rapprochement" ? " on" : ""}`} aria-current={tab === "rapprochement" ? "page" : undefined}>
          Rapprochement {matching.candidates.length ? <Badge tone="rouge">{matching.candidates.length}</Badge> : null}
        </Link>
      </nav>

      {tab === "entreprises" ? (
        <CompaniesTable org={org} q={q} sector={sector} opco={opco} page={page} params={params} placed={placed} open={open} sectors={sectors.map((s) => s.sector!).filter(Boolean)} />
      ) : tab === "offres" ? (
        <OffersTable org={org} q={q} status={offerStatus} />
      ) : (
        <section className="card card-flush">
          <div className="row between g12 wrap" style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
            <div className="col g2">
              <h2 className="h3">Candidats admis sans entreprise ↔ offres ouvertes</h2>
              <span className="xs muted">Compatibilité : même formation, même commune ou même micro-région (Nord, Est, Ouest, Sud).</span>
            </div>
            <Badge tone="outline">{matching.offers.length} offre{matching.offers.length > 1 ? "s" : ""} ouverte{matching.offers.length > 1 ? "s" : ""}</Badge>
          </div>
          <MatchingList candidates={matching.candidates} offers={matching.offers} tutors={matching.tutors} />
        </section>
      )}
    </>
  );
}

async function CompaniesTable({ org, q, sector, opco, page, params, placed, open, sectors }: {
  org: string; q: string; sector: string; opco: string; page: number; params: Record<string, string | undefined>;
  placed: Map<string | null, number>; open: Map<string, number>; sectors: string[];
}) {
  const where: SQL[] = [eq(company.organizationId, org)];
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    where.push(or(ilike(company.name, like), ilike(company.city, like), ilike(company.contactName, like), ilike(company.siret, like))!);
  }
  if (sector) where.push(eq(company.sector, sector));
  if (opco) where.push(eq(company.opco, opco));
  const [rows, [{ n: total } = { n: 0 }]] = await Promise.all([
    db.select().from(company).where(and(...where)).orderBy(asc(company.name)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(company).where(and(...where)),
  ]);
  return (
    <section className="card card-flush">
      <div className="row g8 wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
        <SearchParamInput placeholder="Nom, commune, contact, SIRET" label="Rechercher une entreprise" />
        <SelectParam param="secteur" label="Secteur" allLabel="Tous les secteurs" options={sectors.map((s) => ({ value: s, label: s }))} />
        <SelectParam param="opco" label="OPCO" allLabel="Tous les OPCO" options={OPCOS.map((o) => ({ value: o, label: o }))} />
      </div>
      {rows.length === 0 ? (
        <div style={{ padding: 24 }}><Empty icon={Building2} title="Aucune entreprise">{q || sector || opco ? "Aucune entreprise ne correspond à ces filtres." : "Ajoutez vos entreprises partenaires pour suivre les apprentis et les offres."}</Empty></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Entreprise</th><th>Secteur</th><th>OPCO</th><th>Contact</th><th className="r">Apprentis</th><th className="r">Offres ouvertes</th><th>Statut</th></tr></thead>
            <tbody>
              {rows.map((c) => (
                <tr key={c.id}>
                  <td>
                    <Link href={`/app/entreprises/${c.id}`} className="row g10" style={{ color: "var(--text)" }}>
                      <span className="avatar avatar-sq">{c.name.slice(0, 2).toUpperCase()}</span>
                      <span className="col" style={{ lineHeight: 1.3 }}><span className="strong">{c.name}</span><span className="xs faint">{c.city ?? "—"}</span></span>
                    </Link>
                  </td>
                  <td className="muted">{c.sector ?? "—"}</td>
                  <td>{c.opco ? <Badge tone="outline">{c.opco}</Badge> : <span className="faint">—</span>}</td>
                  <td><span className="col" style={{ lineHeight: 1.3 }}><span>{c.contactName ?? "—"}</span>{c.email ? <span className="xs faint">{c.email}</span> : null}</span></td>
                  <td className="r num">{placed.get(c.id) ?? 0}</td>
                  <td className="r num">{open.get(c.id) ? <Badge tone="roi">{open.get(c.id)}</Badge> : <span className="faint">0</span>}</td>
                  <td>{c.partner ? <Badge tone="emeraude" dot>Partenaire</Badge> : <Badge tone="outline">Contact</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/app/entreprises" params={params} />
    </section>
  );
}

async function OffersTable({ org, q, status }: { org: string; q: string; status: string }) {
  const where: SQL[] = [eq(jobOffer.organizationId, org)];
  if (status) where.push(eq(jobOffer.status, status));
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    where.push(or(ilike(jobOffer.title, like), ilike(company.name, like), ilike(jobOffer.city, like))!);
  }
  const rows = await db.select({
    id: jobOffer.id, title: jobOffer.title, city: jobOffer.city, startDate: jobOffer.startDate, status: jobOffer.status, createdAt: jobOffer.createdAt,
    companyId: company.id, companyName: company.name, formationTitle: formation.title,
  })
    .from(jobOffer)
    .innerJoin(company, eq(company.id, jobOffer.companyId))
    .leftJoin(formation, eq(formation.id, jobOffer.formationId))
    .where(and(...where))
    .orderBy(asc(jobOffer.status), asc(jobOffer.startDate));
  return (
    <section className="card card-flush">
      <div className="row g8 wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
        <SearchParamInput placeholder="Poste, entreprise, commune" label="Rechercher une offre" />
        <SelectParam param="statut" label="Statut de l'offre" allLabel="Tous les statuts" options={[{ value: "ouverte", label: "Ouvertes" }, { value: "pourvue", label: "Pourvues" }, { value: "fermee", label: "Fermées" }]} />
        <span className="xs muted" style={{ marginLeft: "auto" }}>Pour publier une offre, ouvrez la fiche de l'entreprise.</span>
      </div>
      {rows.length === 0 ? (
        <div style={{ padding: 24 }}><Empty icon={Briefcase} title="Aucune offre d'alternance">Publiez des offres depuis la fiche d'une entreprise partenaire.</Empty></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Poste</th><th>Entreprise</th><th>Formation</th><th>Commune</th><th>Début</th><th>Statut</th></tr></thead>
            <tbody>
              {rows.map((o) => (
                <tr key={o.id}>
                  <td className="strong">{o.title}</td>
                  <td><Link href={`/app/entreprises/${o.companyId}`}>{o.companyName}</Link></td>
                  <td className="muted">{o.formationTitle ?? "Toutes formations"}</td>
                  <td className="muted">{o.city ?? "—"}</td>
                  <td className="num muted">{dateCourte(o.startDate)}</td>
                  <td><OfferStatusMenu id={o.id} status={o.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

