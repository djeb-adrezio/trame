import { dateCourte, nombre } from "@trame/core";
import { and, asc, company, count, db, desc, eq, formation, ilike, jobOffer, or } from "@trame/db";
import { Empty, Kpi } from "@trame/ui";
import { Briefcase, CheckCircle2, Filter, Megaphone, Plus, UserX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { SQL } from "drizzle-orm";
import { staffPage } from "@/lib/app/ctx";
import { matchingData, rankOffers } from "@/lib/app/entreprises";
import { Dialog } from "../../_components/dialog";
import { PageHeader } from "../../_components/page-header";
import { SearchParamInput, SegParam, SelectParam } from "../../_components/url-filters";
import { OfferStatusMenu } from "../entreprises/_components/offer-status";
import { OfferForm, offerOptions } from "./_ui";

export const metadata: Metadata = { title: "Offres d'alternance" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const STATUS_VIEWS = ["ouverte", "pourvue", "fermee", "toutes"];

export default async function OffresPage({ searchParams }: { searchParams: SP }) {
  const ctx = await staffPage();
  const sp = await searchParams;
  const org = ctx.org.id;
  const q = one(sp.q).trim();
  const status = STATUS_VIEWS.includes(one(sp.statut)) ? one(sp.statut) : "ouverte";
  const formationId = one(sp.formation);
  const companyId = one(sp.entreprise);

  const where: SQL[] = [eq(jobOffer.organizationId, org)];
  if (status !== "toutes") where.push(eq(jobOffer.status, status));
  if (formationId) where.push(eq(jobOffer.formationId, formationId));
  if (companyId) where.push(eq(jobOffer.companyId, companyId));
  if (q) {
    const like = `%${q.replace(/[%_]/g, "").slice(0, 80)}%`;
    where.push(or(ilike(jobOffer.title, like), ilike(company.name, like), ilike(jobOffer.city, like))!);
  }

  const [options, rows, byStatus, matching] = await Promise.all([
    offerOptions(org),
    db.select({
      id: jobOffer.id, title: jobOffer.title, city: jobOffer.city, startDate: jobOffer.startDate, status: jobOffer.status, formationId: jobOffer.formationId,
      companyId: company.id, companyName: company.name, formationTitle: formation.title,
    })
      .from(jobOffer)
      .innerJoin(company, eq(company.id, jobOffer.companyId))
      .leftJoin(formation, eq(formation.id, jobOffer.formationId))
      .where(and(...where))
      .orderBy(asc(jobOffer.status), asc(jobOffer.startDate), desc(jobOffer.createdAt)),
    db.select({ status: jobOffer.status, n: count() }).from(jobOffer).where(eq(jobOffer.organizationId, org)).groupBy(jobOffer.status),
    matchingData(org),
  ]);
  const n = (s: string) => byStatus.find((b) => b.status === s)?.n ?? 0;
  // Candidats compatibles par offre (même formation, même commune ou micro-région).
  const compatible = new Map<string, number>();
  for (const c of matching.candidates) for (const p of rankOffers(c, matching.offers)) compatible.set(p.offer.id, (compatible.get(p.offer.id) ?? 0) + 1);
  const filtered = Boolean(q || formationId || companyId);

  return (
    <>
      <PageHeader
        title="Offres d'alternance"
        subtitle="La bourse à l'alternance du centre : les offres des entreprises partenaires, rapprochées des candidats admis sans entreprise."
        breadcrumb={[{ label: "Offres d'alternance" }]}
        actions={
          <>
            <Link href="/app/entreprises?onglet=rapprochement" className="btn">Rapprochement</Link>
            {options.companies.length ? (
              <Dialog title="Nouvelle offre d'alternance" description="L'offre est proposée aux candidats admis de la formation choisie." triggerClassName="btn btn-primary" trigger={<><Plus className="i i-sm" />Nouvelle offre</>} width={620}>
                <OfferForm options={options} defaults={{ companyId: companyId || undefined, formationId: formationId || undefined }} />
              </Dialog>
            ) : null}
          </>
        }
      />

      <div className="grid cols-auto-s">
        <Kpi label="Offres ouvertes" value={nombre(n("ouverte"))} icon={Megaphone} />
        <Kpi label="Offres pourvues" value={nombre(n("pourvue"))} icon={CheckCircle2} tone={n("pourvue") ? "emeraude" : undefined} />
        <Kpi label="Admis sans entreprise" value={nombre(matching.candidates.length)} icon={UserX} tone={matching.candidates.length ? "rouge" : undefined} foot="à placer" />
      </div>

      <section className="card card-flush">
        <div className="row g8 wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
          <SegParam param="statut" label="Statut des offres" options={[{ value: "ouverte", label: `Ouvertes (${n("ouverte")})` }, { value: "pourvue", label: "Pourvues" }, { value: "fermee", label: "Fermées" }, { value: "toutes", label: "Toutes" }]} />
          <SearchParamInput placeholder="Poste, entreprise, commune" label="Rechercher une offre" />
          <SelectParam param="formation" label="Formation" allLabel="Toutes les formations" options={options.formations.map((f) => ({ value: f.id, label: f.label }))} style={{ maxWidth: 240 }} />
          <SelectParam param="entreprise" label="Entreprise" allLabel="Toutes les entreprises" options={options.companies.map((c) => ({ value: c.id, label: c.label }))} style={{ maxWidth: 240 }} />
          {filtered ? <Link href={status === "ouverte" ? "/app/offres" : `/app/offres?statut=${status}`} className="btn btn-ghost btn-sm"><Filter className="i i-sm" />Réinitialiser</Link> : null}
        </div>
        {rows.length === 0 ? (
          <div style={{ padding: 24 }}><Empty icon={Briefcase} title="Aucune offre">{filtered ? "Aucune offre ne correspond à ces filtres." : options.companies.length ? "Publiez une offre pour la proposer aux candidats admis." : "Ajoutez d'abord une entreprise partenaire."}</Empty></div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Poste</th><th>Entreprise</th><th>Formation</th><th>Commune</th><th>Début</th><th className="r">Candidats compatibles</th><th>Statut</th></tr></thead>
              <tbody>
                {rows.map((o) => (
                  <tr key={o.id}>
                    <td><Link href={`/app/offres/${o.id}`} className="strong" style={{ color: "var(--text)" }}>{o.title}</Link></td>
                    <td><Link href={`/app/entreprises/${o.companyId}`}>{o.companyName}</Link></td>
                    <td className="muted">{o.formationTitle ?? "Toutes formations"}</td>
                    <td className="muted">{o.city ?? "—"}</td>
                    <td className="num muted">{dateCourte(o.startDate)}</td>
                    <td className="r num">{o.status === "ouverte" && compatible.get(o.id) ? <Link href={`/app/offres/${o.id}`} className="badge badge-roi">{compatible.get(o.id)}</Link> : <span className="faint">—</span>}</td>
                    <td><OfferStatusMenu id={o.id} status={o.status} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
