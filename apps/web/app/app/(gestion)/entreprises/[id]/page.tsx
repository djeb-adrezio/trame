import { CONTRACT_STATUSES, CONTRACT_TYPES, dateCourte, euros, FIL_STEPS, fullName, nombre } from "@trame/core";
import { and, asc, company, contract, db, desc, eq, formation, jobOffer, learner, tutor } from "@trame/db";
import { Avatar, Badge, Card, CardHeader, Empty, StatusBadge } from "@trame/ui";
import { Briefcase, Building2, FileSignature, GraduationCap, Handshake, Mail, MapPin, Pencil, Phone, Plus, Save, UserPlus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { staffPage } from "@/lib/app/ctx";
import { matchingData, matchScore } from "@/lib/app/entreprises";
import { ActionForm, SubmitButton } from "../../../_components/action-form";
import { Dialog } from "../../../_components/dialog";
import { PageHeader } from "../../../_components/page-header";
import { saveCompany, saveOffer, saveTutor } from "../actions";
import { CompanyFields, OfferFields, TutorFields } from "../_components/fields";
import { OfferStatusMenu } from "../_components/offer-status";
import { PlaceDialog } from "../_components/place-dialog";
import { KpiValue } from "@trame/ui/app-motion";

export const metadata: Metadata = { title: "Fiche entreprise" };

export default async function EntreprisePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await staffPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const org = ctx.org.id;
  const [c] = await db.select().from(company).where(and(eq(company.id, id), eq(company.organizationId, org))).limit(1);
  if (!c) notFound();

  const [tutors, apprentices, contracts, offers, formations, matching] = await Promise.all([
    db.select().from(tutor).where(and(eq(tutor.organizationId, org), eq(tutor.companyId, c.id))).orderBy(asc(tutor.lastName)),
    db.select({
      id: learner.id, firstName: learner.firstName, lastName: learner.lastName, step: learner.filStep, alert: learner.filAlert, tutorId: learner.tutorId,
      formationTitle: formation.title, tutorFirst: tutor.firstName, tutorLast: tutor.lastName,
    })
      .from(learner)
      .leftJoin(formation, eq(formation.id, learner.formationId))
      .leftJoin(tutor, eq(tutor.id, learner.tutorId))
      .where(and(eq(learner.organizationId, org), eq(learner.companyId, c.id)))
      .orderBy(asc(learner.lastName)),
    db.select({
      id: contract.id, type: contract.type, status: contract.status, startDate: contract.startDate, endDate: contract.endDate, funder: contract.funder,
      totalCents: contract.totalCents, firstName: learner.firstName, lastName: learner.lastName,
    })
      .from(contract)
      .innerJoin(learner, eq(learner.id, contract.learnerId))
      .where(and(eq(contract.organizationId, org), eq(contract.companyId, c.id)))
      .orderBy(desc(contract.startDate)),
    db.select({ o: jobOffer, formationTitle: formation.title }).from(jobOffer).leftJoin(formation, eq(formation.id, jobOffer.formationId))
      .where(and(eq(jobOffer.organizationId, org), eq(jobOffer.companyId, c.id))).orderBy(asc(jobOffer.status), desc(jobOffer.createdAt)),
    db.select({ id: formation.id, title: formation.title }).from(formation).where(eq(formation.organizationId, org)).orderBy(asc(formation.title)),
    matchingData(org, c.id),
  ]);

  const tutorOpts = tutors.map((t) => ({ id: t.id, name: fullName(t), jobTitle: t.jobTitle, companyId: c.id }));
  // Meilleurs candidats pour chaque offre ouverte de l'entreprise, puis pour l'entreprise elle-même.
  const perOffer = matching.offers.map((o) => ({
    offer: o,
    cands: matching.candidates.map((cd) => ({ cd, ...matchScore(cd, o) })).filter((x) => x.score > 0).sort((a, b) => b.score - a.score).slice(0, 4),
  }));
  const nearby = matching.candidates
    .map((cd) => ({ cd, ...matchScore(cd, { formationId: null, city: c.city }) }))
    .sort((a, b) => b.score - a.score);
  const openCount = offers.filter((x) => x.o.status === "ouverte").length;

  return (
    <>
      <PageHeader
        title={c.name}
        subtitle={<span className="row g8 wrap">{[c.sector, c.city].filter(Boolean).join(" · ") || "Entreprise"}{c.partner ? <Badge tone="emeraude" dot>Partenaire</Badge> : <Badge tone="outline">Contact</Badge>}</span>}
        breadcrumb={[{ label: "Entreprises", href: "/app/entreprises" }, { label: c.name }]}
        actions={
          <>
            <Dialog title="Modifier l'entreprise" triggerClassName="btn" trigger={<><Pencil className="i i-sm" />Modifier</>} width={640}>
              <ActionForm action={saveCompany} className="col g12">
                <CompanyFields c={c} prefix="edit" />
                <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…"><Save className="i i-sm" />Enregistrer</SubmitButton></div>
              </ActionForm>
            </Dialog>
            <Dialog title="Nouvelle offre d'alternance" description={`Offre publiée pour ${c.name}.`} triggerClassName="btn btn-primary" trigger={<><Plus className="i i-sm" />Nouvelle offre</>} width={620}>
              <ActionForm action={saveOffer} className="col g12" resetOnSuccess>
                <OfferFields companyId={c.id} formations={formations} prefix="new-offer" />
                <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Publication…"><Briefcase className="i i-sm" />Publier l'offre</SubmitButton></div>
              </ActionForm>
            </Dialog>
          </>
        }
      />

      <div className="grid cols-auto-s">
        <div className="card card-tight kpi"><span className="kpi-label"><GraduationCap className="i i-sm" />Apprentis placés</span><span className="kpi-value"><KpiValue value={nombre(apprentices.length)} /></span></div>
        <div className="card card-tight kpi"><span className="kpi-label"><Users className="i i-sm" />Tuteurs</span><span className="kpi-value"><KpiValue value={nombre(tutors.length)} /></span></div>
        <div className="card card-tight kpi"><span className="kpi-label"><FileSignature className="i i-sm" />Contrats</span><span className="kpi-value"><KpiValue value={nombre(contracts.length)} /></span></div>
        <div className="card card-tight kpi"><span className="kpi-label"><Briefcase className="i i-sm" />Offres ouvertes</span><span className="kpi-value"><KpiValue value={nombre(openCount)} /></span></div>
      </div>

      <div className="split-2-1">
        <div className="col g16">
          {/* Apprentis */}
          <section className="card card-flush">
            <div style={{ padding: "16px 20px 12px" }}><CardHeader title="Apprentis placés" icon={GraduationCap} actions={matching.candidates.length ? <PlaceDialog company={{ id: c.id, name: c.name }} tutors={tutorOpts} candidates={nearby.map((x) => x.cd)} triggerClassName="btn btn-sm" label="Placer un candidat" /> : null} /></div>
            {apprentices.length === 0 ? <div style={{ padding: "0 20px 20px" }}><Empty icon={GraduationCap} title="Aucun apprenti placé">Utilisez le rapprochement pour proposer des candidats admis.</Empty></div> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Apprenant</th><th>Formation</th><th>Étape du Fil</th><th>Tuteur</th></tr></thead>
                  <tbody>
                    {apprentices.map((a) => {
                      const name = fullName(a);
                      return (
                        <tr key={a.id}>
                          <td><Link href={`/app/apprenants/${a.id}`} className="row g10" style={{ color: "var(--text)" }}><Avatar name={name} /><span className="strong">{name}</span></Link></td>
                          <td className="muted">{a.formationTitle ?? "—"}</td>
                          <td>{a.alert ? <Badge tone="rouge" dot>{FIL_STEPS.find((s) => s.key === a.step)?.label ?? a.step}</Badge> : <Badge tone="mauve">{FIL_STEPS.find((s) => s.key === a.step)?.label ?? a.step}</Badge>}</td>
                          <td className="muted">{a.tutorFirst ? `${a.tutorFirst} ${a.tutorLast}` : "À désigner"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Offres */}
          <section className="card card-flush">
            <div style={{ padding: "16px 20px 12px" }}><CardHeader title="Offres d'alternance" icon={Briefcase} subtitle={`${openCount} ouverte${openCount > 1 ? "s" : ""} sur ${offers.length}`} /></div>
            {offers.length === 0 ? <div style={{ padding: "0 20px 20px" }}><Empty icon={Briefcase} title="Aucune offre">Publiez une offre pour la proposer aux candidats admis.</Empty></div> : (
              <div className="list list-pad" style={{ borderTop: "1px solid var(--line)" }}>
                {offers.map(({ o, formationTitle }) => {
                  const match = perOffer.find((p) => p.offer.id === o.id);
                  return (
                    <div key={o.id} className="col g10" style={{ padding: "14px 20px", borderBottom: "1px solid var(--line-2)" }}>
                      <div className="row g10 wrap" style={{ alignItems: "flex-start" }}>
                        <div className="col g2 grow" style={{ minWidth: 220 }}>
                          <Link href={`/app/offres/${o.id}`} className="small strong" style={{ color: "var(--text)" }}>{o.title}</Link>
                          <span className="xs muted">{formationTitle ?? "Toutes formations"}{o.city ? ` · ${o.city}` : ""}{o.startDate ? ` · dès le ${dateCourte(o.startDate)}` : ""}</span>
                          {o.description ? <span className="xs faint" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{o.description}</span> : null}
                        </div>
                        <OfferStatusMenu id={o.id} status={o.status} />
                        <Dialog title="Modifier l'offre" triggerClassName="btn btn-ghost btn-icon btn-sm" triggerLabel={`Modifier l'offre ${o.title}`} trigger={<Pencil className="i i-sm" />} width={620}>
                          <ActionForm action={saveOffer} className="col g12">
                            <OfferFields companyId={c.id} o={o} formations={formations} prefix={`offer-${o.id.slice(0, 8)}`} />
                            <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…"><Save className="i i-sm" />Enregistrer</SubmitButton></div>
                          </ActionForm>
                        </Dialog>
                      </div>
                      {match ? (
                        match.cands.length === 0 ? <span className="xs faint">Aucun candidat admis compatible pour le moment.</span> : (
                          <div className="col g6">
                            <span className="eyebrow">Candidats compatibles</span>
                            {match.cands.map(({ cd, score, reasons }) => (
                              <div key={cd.id} className="card-sunk row g10 wrap" style={{ padding: 10 }}>
                                <Avatar name={cd.name} />
                                <div className="col g2 grow" style={{ minWidth: 180 }}>
                                  <Link href={`/app/apprenants/${cd.id}`} className="small strong" style={{ color: "var(--text)" }}>{cd.name}</Link>
                                  <span className="row g4 wrap">{reasons.map((r) => <span key={r.label} className="badge badge-outline">{r.label}</span>)}</span>
                                </div>
                                <div className="row g6"><div className="progress mauve" style={{ width: 56 }}><span style={{ width: `${score}%` }} /></div><span className="xs num strong c-mauve">{score}</span></div>
                                <PlaceDialog candidate={cd} offer={match.offer} tutors={tutorOpts} />
                              </div>
                            ))}
                          </div>
                        )
                      ) : null}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Contrats */}
          <section className="card card-flush">
            <div style={{ padding: "16px 20px 12px" }}><CardHeader title="Contrats" icon={FileSignature} /></div>
            {contracts.length === 0 ? <div style={{ padding: "0 20px 20px" }}><span className="small muted">Aucun contrat avec cette entreprise.</span></div> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Apprenant</th><th>Type</th><th>Statut</th><th>Période</th><th>Financeur</th><th className="r">Montant</th></tr></thead>
                  <tbody>
                    {contracts.map((k) => (
                      <tr key={k.id}>
                        <td><Link href={`/app/contrats/${k.id}`} className="strong">{fullName(k)}</Link></td>
                        <td className="muted">{(CONTRACT_TYPES as Record<string, string>)[k.type] ?? k.type}</td>
                        <td><StatusBadge status={k.status} label={(CONTRACT_STATUSES as Record<string, string>)[k.status] ?? k.status} /></td>
                        <td className="muted num">{dateCourte(k.startDate)} → {dateCourte(k.endDate)}</td>
                        <td className="muted">{k.funder ?? "—"}</td>
                        <td className="r num">{k.totalCents ? euros(k.totalCents) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className="col g16">
          <Card>
            <CardHeader title="Coordonnées" icon={Building2} />
            <dl className="col g8 small" style={{ margin: 0 }}>
              <Row label="SIRET"><span className="mono">{c.siret ?? "—"}</span></Row>
              <Row label="OPCO">{c.opco ?? "—"}</Row>
              <Row label="Commune">{c.city ? <span className="row g4"><MapPin className="i i-sm faint" />{c.city}</span> : "—"}</Row>
              <Row label="Contact">{c.contactName ?? "—"}</Row>
              <Row label="E-mail">{c.email ? <a href={`mailto:${c.email}`} className="row g4"><Mail className="i i-sm" />{c.email}</a> : "—"}</Row>
              <Row label="Téléphone">{c.phone ? <a href={`tel:${c.phone.replace(/\s/g, "")}`} className="row g4"><Phone className="i i-sm" />{c.phone}</a> : "—"}</Row>
              <Row label="Depuis le">{dateCourte(c.createdAt)}</Row>
            </dl>
          </Card>

          <Card>
            <CardHeader title="Maîtres d'apprentissage" icon={Users} actions={
              <Dialog title="Nouveau tuteur" description={`Maître d'apprentissage ou tuteur chez ${c.name}.`} triggerClassName="btn btn-sm" trigger={<><UserPlus className="i i-sm" />Ajouter</>}>
                <ActionForm action={saveTutor} className="col g12" resetOnSuccess>
                  <TutorFields companyId={c.id} prefix="new-tutor" />
                  <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…"><Save className="i i-sm" />Ajouter le tuteur</SubmitButton></div>
                </ActionForm>
              </Dialog>
            } />
            {tutors.length === 0 ? <span className="small muted">Aucun tuteur enregistré.</span> : (
              <div className="list">
                {tutors.map((t) => {
                  const name = fullName(t);
                  const n = apprentices.filter((a) => a.tutorId === t.id).length;
                  return (
                    <div key={t.id} className="list-item">
                      <Avatar name={name} />
                      <div className="col g2 grow" style={{ minWidth: 0 }}>
                        <span className="small strong truncate">{name}</span>
                        <span className="xs muted truncate">{[t.jobTitle, t.email, t.phone].filter(Boolean).join(" · ") || "—"}</span>
                        <span className="xs faint">{n ? `${n} apprenti${n > 1 ? "s" : ""} suivi${n > 1 ? "s" : ""}` : "Aucun apprenti suivi"}{t.userId ? " · accès au portail entreprise" : ""}</span>
                      </div>
                      <Dialog title={`Modifier ${name}`} triggerClassName="btn btn-ghost btn-icon btn-sm" triggerLabel={`Modifier ${name}`} trigger={<Pencil className="i i-sm" />}>
                        <ActionForm action={saveTutor} className="col g12">
                          <TutorFields companyId={c.id} t={t} prefix={`tutor-${t.id.slice(0, 8)}`} />
                          <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…"><Save className="i i-sm" />Enregistrer</SubmitButton></div>
                        </ActionForm>
                      </Dialog>
                    </div>
                  );
                })}
              </div>
            )}
          </Card>

          {matching.candidates.length > 0 && openCount === 0 ? (
            <Card>
              <CardHeader title="Rapprochement" icon={Handshake} subtitle="Candidats admis sans entreprise, les plus proches d'abord" />
              <div className="col g8">
                {nearby.slice(0, 5).map(({ cd, reasons }) => (
                  <div key={cd.id} className="row g10">
                    <Avatar name={cd.name} />
                    <div className="col g2 grow" style={{ minWidth: 0 }}>
                      <Link href={`/app/apprenants/${cd.id}`} className="small strong truncate" style={{ color: "var(--text)" }}>{cd.name}</Link>
                      <span className="xs muted truncate">{cd.formationTitle ?? "—"}{reasons[0] ? ` · ${reasons[0].label}` : cd.city ? ` · ${cd.city}` : ""}</span>
                    </div>
                    <PlaceDialog candidate={cd} company={{ id: c.id, name: c.name }} tutors={tutorOpts} triggerClassName="btn btn-sm" />
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="row g12" style={{ alignItems: "flex-start" }}>
      <dt className="muted" style={{ width: 88, flex: "none" }}>{label}</dt>
      <dd style={{ margin: 0, minWidth: 0, overflowWrap: "anywhere" }}>{children}</dd>
    </div>
  );
}
