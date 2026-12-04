import { dateCourte } from "@trame/core";
import { and, company, db, eq, formation, jobOffer } from "@trame/db";
import { Avatar, Badge, Card, CardHeader, Empty } from "@trame/ui";
import { Archive, Briefcase, Building2, Handshake, Info, Mail, Pencil, Phone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hasModule, staffPage } from "@/lib/app/ctx";
import { matchingData, matchScore, type MatchOffer } from "@/lib/app/entreprises";
import { ActionButton } from "../../../_components/action-button";
import { Dialog } from "../../../_components/dialog";
import { InfoRow } from "../../../_components/info-row";
import { PageHeader } from "../../../_components/page-header";
import { setOfferStatus } from "../../entreprises/actions";
import { OfferStatusMenu } from "../../entreprises/_components/offer-status";
import { PlaceDialog } from "../../entreprises/_components/place-dialog";
import { OfferForm, offerOptions } from "../_ui";

type Params = Promise<{ id: string }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function load(orgId: string, id: string) {
  if (!UUID.test(id)) return null;
  const [row] = await db.select({ o: jobOffer, c: company, formationTitle: formation.title })
    .from(jobOffer)
    .innerJoin(company, eq(company.id, jobOffer.companyId))
    .leftJoin(formation, eq(formation.id, jobOffer.formationId))
    .where(and(eq(jobOffer.id, id), eq(jobOffer.organizationId, orgId))).limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const ctx = await staffPage();
  const row = await load(ctx.org.id, (await params).id);
  return { title: row ? `${row.o.title} — ${row.c.name}` : "Offre introuvable" };
}

export default async function OffrePage({ params }: { params: Params }) {
  const ctx = await staffPage();
  const { id } = await params;
  const org = ctx.org.id;
  const row = await load(org, id);
  if (!row) notFound();
  const { o, c } = row;

  const [options, matching] = await Promise.all([offerOptions(org), matchingData(org, c.id)]);
  const asMatch: MatchOffer = { id: o.id, title: o.title, city: o.city ?? c.city, startDate: o.startDate, formationId: o.formationId, formationTitle: row.formationTitle, companyId: c.id, companyName: c.name };
  const ranked = matching.candidates
    .map((cd) => ({ cd, ...matchScore(cd, asMatch) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const open = o.status === "ouverte";

  return (
    <>
      <PageHeader
        title={o.title}
        subtitle={<span className="row g8 wrap"><Link href={`/app/entreprises/${c.id}`}>{c.name}</Link>{o.city ? <span className="muted">· {o.city}</span> : null}<OfferStatusMenu id={o.id} status={o.status} /></span>}
        breadcrumb={[{ label: "Offres d'alternance", href: "/app/offres" }, { label: o.title }]}
        actions={
          <>
            <Dialog title="Modifier l'offre" triggerClassName="btn" trigger={<><Pencil className="i i-sm" />Modifier</>} width={620}>
              <OfferForm options={options} defaults={{ id: o.id, companyId: o.companyId, formationId: o.formationId, title: o.title, city: o.city, startDate: o.startDate, description: o.description, status: o.status }} />
            </Dialog>
            {o.status !== "fermee" ? (
              <ActionButton action={setOfferStatus.bind(null, o.id, "fermee")} className="btn" confirm={`Archiver l'offre « ${o.title} » ? Elle passe au statut « Fermée » et n'est plus proposée aux candidats.`}><Archive className="i i-sm" />Archiver</ActionButton>
            ) : null}
          </>
        }
      />

      <div className="split-2-1">
        <div className="col g16">
          <Card>
            <CardHeader title="Description du poste" icon={Briefcase} />
            {o.description ? <p className="small" style={{ whiteSpace: "pre-line" }}>{o.description}</p> : <p className="small muted">Aucune description. Ajoutez les missions, horaires et qualités recherchées.</p>}
          </Card>

          <section className="card card-flush">
            <div style={{ padding: "16px 20px 12px" }}>
              <CardHeader title="Candidats compatibles" icon={Handshake} subtitle="Admis sans entreprise : même formation, même commune ou même micro-région."
                actions={<Link href="/app/entreprises?onglet=rapprochement" className="small">Tout le rapprochement</Link>} />
            </div>
            {!open ? (
              <div style={{ padding: "0 20px 20px" }}><Empty icon={Handshake} title="Offre non ouverte">Rouvrez l'offre pour la proposer à des candidats.</Empty></div>
            ) : ranked.length === 0 ? (
              <div style={{ padding: "0 20px 20px" }}><Empty icon={Handshake} title="Aucun candidat compatible">Aucun candidat admis sans entreprise ne correspond à cette offre pour l'instant.</Empty></div>
            ) : (
              <div className="list list-pad" style={{ borderTop: "1px solid var(--line)" }}>
                {ranked.map(({ cd, score, reasons }) => (
                  <div key={cd.id} className="row g10 wrap" style={{ padding: "12px 20px", borderBottom: "1px solid var(--line-2)" }}>
                    <Avatar name={cd.name} />
                    <div className="col g2 grow" style={{ minWidth: 200 }}>
                      <Link href={`/app/apprenants/${cd.id}`} className="small strong" style={{ color: "var(--text)" }}>{cd.name}</Link>
                      <span className="xs muted">{[cd.formationTitle, cd.city, cd.stepLabel].filter(Boolean).join(" · ")}</span>
                      <span className="row g4 wrap">{reasons.map((r) => <Badge key={r.label} tone="outline">{r.label}</Badge>)}</span>
                    </div>
                    <Badge tone={score >= 80 ? "emeraude" : score >= 50 ? "roi" : "neutral"}>{score} %</Badge>
                    <PlaceDialog candidate={cd} offer={asMatch} tutors={matching.tutors} />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="col g16">
          <Card>
            <CardHeader title="Informations" icon={Info} />
            <dl className="col g8 small" style={{ margin: 0 }}>
              <InfoRow k="Formation">{o.formationId && row.formationTitle ? (hasModule(ctx, "catalogue") ? <Link href={`/app/catalogue/${o.formationId}`}>{row.formationTitle}</Link> : row.formationTitle) : "Toutes formations"}</InfoRow>
              <InfoRow k="Commune">{o.city ?? c.city}</InfoRow>
              <InfoRow k="Début souhaité">{o.startDate ? dateCourte(o.startDate) : null}</InfoRow>
              <InfoRow k="Publiée le">{dateCourte(o.createdAt)}</InfoRow>
            </dl>
          </Card>
          <Card>
            <CardHeader title="Entreprise" icon={Building2} actions={<Link href={`/app/entreprises/${c.id}`} className="small">Fiche</Link>} />
            <Link href={`/app/entreprises/${c.id}`} className="card-sunk row g10" style={{ color: "var(--text)" }}>
              <Avatar name={c.name} square />
              <span className="col grow" style={{ lineHeight: 1.3, minWidth: 0 }}><span className="small strong truncate">{c.name}</span><span className="xs faint truncate">{[c.sector, c.city, c.opco].filter(Boolean).join(" · ")}</span></span>
            </Link>
            <dl className="col g8 small" style={{ margin: 0 }}>
              <InfoRow k="Contact">{c.contactName}</InfoRow>
              <InfoRow k="E-mail">{c.email ? <a href={`mailto:${c.email}`} className="row g4"><Mail className="i i-sm" />{c.email}</a> : null}</InfoRow>
              <InfoRow k="Téléphone">{c.phone ? <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="row g4"><Phone className="i i-sm" />{c.phone}</a> : null}</InfoRow>
            </dl>
          </Card>
        </div>
      </div>
    </>
  );
}
