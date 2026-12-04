import { CONTRACT_STATUSES, CONTRACT_TYPES, dateCourte, euros, FIL_KEYS, fullName, nombre } from "@trame/core";
import { and, asc, company, contract, count, db, desc, eq, formation, ilike, inArray, learner, or, sql, trainingSession, tutor } from "@trame/db";
type SQL = NonNullable<ReturnType<typeof and>>;
import { Alert, Avatar, Card, Empty, Kpi, StatusBadge } from "@trame/ui";
import { AlertTriangle, Briefcase, Clock, FileSignature, Hourglass, Send, ShieldCheck, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { modulePage } from "@/lib/app/ctx";
import { isDepositLate, trialEndingSoon } from "@/lib/app/contrats";
import { todayYmd } from "@/lib/app/facturation";
import { PageHeader } from "../../_components/page-header";
import { Pagination, pageOf } from "../../_components/pagination";
import { SearchParamInput, SegParam, SelectParam } from "../../_components/url-filters";
import { NewContractButton } from "./_components/new-contract";

export const metadata: Metadata = { title: "Contrats & financements" };

const PAGE_SIZE = 25;
type SP = { q?: string; type?: string; statut?: string; financeur?: string; page?: string; nouveau?: string };

export default async function ContratsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await modulePage("contrats");
  const sp = await searchParams;
  const org = ctx.org.id;
  const page = pageOf(sp);
  const today = todayYmd();

  const where: SQL[] = [eq(contract.organizationId, org)];
  if (sp.type && sp.type in CONTRACT_TYPES) where.push(eq(contract.type, sp.type));
  if (sp.statut && sp.statut in CONTRACT_STATUSES) where.push(eq(contract.status, sp.statut));
  if (sp.financeur) where.push(eq(contract.funder, sp.financeur));
  const q = sp.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    where.push(or(ilike(learner.firstName, like), ilike(learner.lastName, like), ilike(company.name, like), ilike(contract.funder, like), ilike(contract.depositRef, like))!);
  }
  const cond = and(...where);

  const [rows, [{ n: total } = { n: 0 }], all, funders, learnerOpts, companyOpts, tutorOpts] = await Promise.all([
    db.select({ c: contract, l: { id: learner.id, firstName: learner.firstName, lastName: learner.lastName }, co: { id: company.id, name: company.name }, f: { title: formation.title } })
      .from(contract)
      .innerJoin(learner, eq(learner.id, contract.learnerId))
      .leftJoin(company, eq(company.id, contract.companyId))
      .leftJoin(formation, eq(formation.id, learner.formationId))
      .where(cond)
      .orderBy(sql`case ${contract.status} when 'brouillon' then 0 when 'a_signer' then 1 when 'signe' then 2 when 'depose' then 3 when 'refuse' then 4 else 5 end`, desc(contract.updatedAt))
      .limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(contract).innerJoin(learner, eq(learner.id, contract.learnerId)).leftJoin(company, eq(company.id, contract.companyId)).where(cond),
    db.select({ id: contract.id, status: contract.status, type: contract.type, startDate: contract.startDate, trialEndDate: contract.trialEndDate, npecCents: contract.npecCents, boostFilled: contract.boostFilled, depositedAt: contract.depositedAt, learnerFirst: learner.firstName, learnerLast: learner.lastName, companyName: company.name })
      .from(contract).innerJoin(learner, eq(learner.id, contract.learnerId)).leftJoin(company, eq(company.id, contract.companyId))
      .where(eq(contract.organizationId, org)),
    db.selectDistinct({ funder: contract.funder }).from(contract).where(eq(contract.organizationId, org)).orderBy(asc(contract.funder)),
    db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, companyId: learner.companyId, tutorId: learner.tutorId, step: learner.filStep, formation: formation.title, startDate: trainingSession.startDate, endDate: trainingSession.endDate })
      .from(learner).leftJoin(formation, eq(formation.id, learner.formationId)).leftJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
      .where(and(eq(learner.organizationId, org), inArray(learner.filStep, FIL_KEYS.slice(2) as string[])))
      .orderBy(asc(learner.lastName)),
    db.select({ id: company.id, name: company.name, opco: company.opco }).from(company).where(eq(company.organizationId, org)).orderBy(asc(company.name)),
    db.select({ id: tutor.id, firstName: tutor.firstName, lastName: tutor.lastName, companyId: tutor.companyId }).from(tutor).where(eq(tutor.organizationId, org)).orderBy(asc(tutor.lastName)),
  ]);

  const year = today.slice(0, 4);
  const kpi = {
    brouillons: all.filter((c) => c.status === "brouillon").length,
    aSigner: all.filter((c) => c.status === "a_signer").length,
    aVerifier: all.filter((c) => c.boostFilled && ["brouillon", "a_signer"].includes(c.status)).length,
    aDeposer: all.filter((c) => c.status === "signe").length,
    deposes: all.filter((c) => c.status === "depose").length,
    late: all.filter((c) => isDepositLate(c, today)),
    acceptes: all.filter((c) => c.status === "accepte" && (c.depositedAt ? c.depositedAt.toISOString().slice(0, 4) === year : true)).length,
    npecEnAttente: all.filter((c) => c.status === "depose").reduce((a, c) => a + (c.npecCents ?? 0), 0),
    npecAcquis: all.filter((c) => c.status === "accepte").reduce((a, c) => a + (c.npecCents ?? 0), 0),
  };
  const trials = all.filter((c) => trialEndingSoon(c)).sort((a, b) => (a.trialEndDate ?? "").localeCompare(b.trialEndDate ?? ""));

  // Apprenants à contractualiser en premier dans la liste de création
  const priority = new Set(["admission", "entreprise", "contrat"]);
  const learners = [...learnerOpts].sort((a, b) => Number(priority.has(b.step)) - Number(priority.has(a.step)))
    .map((l) => ({ id: l.id, name: fullName(l), companyId: l.companyId, tutorId: l.tutorId, formation: l.formation, step: l.step, startDate: l.startDate, endDate: l.endDate }));
  const initialLearnerId = sp.nouveau && learners.some((l) => l.id === sp.nouveau) ? sp.nouveau : null;

  const params = { q: sp.q, type: sp.type, statut: sp.statut, financeur: sp.financeur };
  const filtered = !!(sp.q || sp.type || sp.statut || sp.financeur);

  return (
    <>
      <PageHeader
        title="Contrats & financements"
        subtitle="Étape 6 du Fil : CERFA, dépôt auprès des financeurs et prise en charge."
        breadcrumb={[{ label: "Parcours" }, { label: "Contrats" }]}
        actions={<NewContractButton learners={learners} companies={companyOpts} tutors={tutorOpts.map((t) => ({ id: t.id, name: fullName(t), companyId: t.companyId }))} initialLearnerId={initialLearnerId} />}
      />

      <div className="grid cols-auto-s">
        <Kpi label="Brouillons" value={nombre(kpi.brouillons)} icon={FileSignature} foot={`${nombre(kpi.aSigner)} à signer`} />
        <Kpi label="À vérifier (Boost)" value={<span className="c-mauve">{nombre(kpi.aVerifier)}</span>} icon={Zap} foot="CERFA pré-remplis" />
        <Kpi label="Signés, à déposer" value={nombre(kpi.aDeposer)} icon={Send} foot="dépôt sous 5 jours" />
        <Kpi label="Déposés, en instruction" value={<span className="c-roi">{nombre(kpi.deposes)}</span>} icon={Hourglass} foot={`${euros(kpi.npecEnAttente)} de NPEC attendus`} />
        <Kpi label="Hors délai de dépôt" value={nombre(kpi.late.length)} tone={kpi.late.length ? "rouge" : undefined} icon={AlertTriangle} foot="non déposés 5 j après le début" />
        <Kpi label="Pris en charge" value={nombre(kpi.acceptes)} icon={ShieldCheck} foot={`${euros(kpi.npecAcquis)} de NPEC accordés`} />
      </div>

      {trials.length > 0 || kpi.late.length > 0 ? (
        <div className="split">
          {trials.length > 0 ? (
            <Card>
              <div className="card-h">
                <div className="row g10"><span className="ic-box ic-soft-rouge"><Clock className="i" /></span><div className="col g2"><h2 className="h3">Fins de période d'essai</h2><span className="small muted">Dans les 15 prochains jours : planifiez l'entretien de suivi.</span></div></div>
                <span className="badge badge-rouge">{trials.length}</span>
              </div>
              <div className="list">
                {trials.slice(0, 6).map((c) => {
                  const days = Math.round((new Date(`${c.trialEndDate}T00:00:00Z`).getTime() - new Date(`${today}T00:00:00Z`).getTime()) / 86_400_000);
                  return (
                    <Link key={c.id} href={`/app/contrats/${c.id}`} className="list-item" style={{ color: "var(--text)" }}>
                      <Avatar name={`${c.learnerFirst} ${c.learnerLast}`} />
                      <div className="col grow" style={{ minWidth: 0 }}><span className="small strong truncate">{c.learnerFirst} {c.learnerLast}</span><span className="xs faint truncate">{c.companyName ?? "Sans entreprise"}</span></div>
                      <span className="badge badge-rouge">{days === 0 ? "aujourd'hui" : `J-${days}`} · {dateCourte(c.trialEndDate)}</span>
                    </Link>
                  );
                })}
              </div>
            </Card>
          ) : null}
          {kpi.late.length > 0 ? (
            <Card>
              <div className="card-h">
                <div className="row g10"><span className="ic-box ic-soft-rouge"><AlertTriangle className="i" /></span><div className="col g2"><h2 className="h3">Dépôts en retard</h2><span className="small muted">Contrats commencés il y a plus de 5 jours et non déposés.</span></div></div>
                <span className="badge badge-rouge">{kpi.late.length}</span>
              </div>
              <div className="list">
                {kpi.late.slice(0, 6).map((c) => (
                  <Link key={c.id} href={`/app/contrats/${c.id}`} className="list-item" style={{ color: "var(--text)" }}>
                    <Avatar name={`${c.learnerFirst} ${c.learnerLast}`} />
                    <div className="col grow" style={{ minWidth: 0 }}><span className="small strong truncate">{c.learnerFirst} {c.learnerLast}</span><span className="xs faint truncate">{c.companyName ?? "Sans entreprise"} · début le {dateCourte(c.startDate)}</span></div>
                    <StatusBadge status={c.status} label={CONTRACT_STATUSES[c.status as keyof typeof CONTRACT_STATUSES] ?? c.status} />
                  </Link>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}

      <section className="card card-flush">
        <div className="row g8 wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
          <SegParam param="type" label="Type de contrat" options={[{ value: "", label: "Tous" }, ...Object.entries(CONTRACT_TYPES).map(([k, v]) => ({ value: k, label: v.replace(/^Contrat d'|^Contrat de |^Convention de |^Dossier /, "").replace(/^./, (s) => s.toUpperCase()) }))]} />
          <div className="row g8 wrap" style={{ marginLeft: "auto" }}>
            <SelectParam param="statut" label="Statut" allLabel="Tous les statuts" options={Object.entries(CONTRACT_STATUSES).map(([k, v]) => ({ value: k, label: v }))} />
            <SelectParam param="financeur" label="Financeur" allLabel="Tous les financeurs" options={funders.filter((f) => f.funder).map((f) => ({ value: f.funder!, label: f.funder! }))} />
            <SearchParamInput placeholder="Apprenant, entreprise, réf. de dépôt" label="Rechercher un contrat" />
          </div>
        </div>
        {rows.length === 0 ? (
          <Empty icon={Briefcase} title={filtered ? "Aucun contrat ne correspond à ces filtres" : "Aucun contrat pour le moment"}>
            {filtered ? "Modifiez ou effacez les filtres pour élargir la recherche." : "Créez le premier contrat depuis le bouton « Nouveau contrat »."}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Apprenant</th><th>Type</th><th>Entreprise · financeur</th><th>Période</th><th className="r">NPEC</th><th>Statut</th><th>Suivi</th></tr>
              </thead>
              <tbody>
                {rows.map(({ c, l, co, f }) => {
                  const late = isDepositLate(c, today);
                  const trial = trialEndingSoon(c);
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link href={`/app/contrats/${c.id}`} className="row g10" style={{ color: "var(--text)" }}>
                          <Avatar name={fullName(l)} />
                          <span className="col" style={{ lineHeight: 1.3 }}><span className="strong">{fullName(l)}</span><span className="xs faint truncate" style={{ maxWidth: 240 }}>{f?.title ?? "Formation non renseignée"}</span></span>
                        </Link>
                      </td>
                      <td className="muted">{CONTRACT_TYPES[c.type as keyof typeof CONTRACT_TYPES]?.replace(/^Contrat d'|^Contrat de /, "") ?? c.type}</td>
                      <td><span className="col" style={{ lineHeight: 1.3 }}><span>{co?.name ?? "—"}</span><span className="xs faint">{c.funder ?? "Financeur à préciser"}</span></span></td>
                      <td className="muted num small">{dateCourte(c.startDate)} → {dateCourte(c.endDate)}</td>
                      <td className="r num">{c.npecCents ? euros(c.npecCents) : "—"}</td>
                      <td><StatusBadge status={c.status} label={CONTRACT_STATUSES[c.status as keyof typeof CONTRACT_STATUSES] ?? c.status} /></td>
                      <td>
                        <div className="row g4">
                          {c.boostFilled && ["brouillon", "a_signer"].includes(c.status) ? <span className="badge badge-mauve"><Zap className="i" style={{ width: 11, height: 11 }} />À vérifier</span> : null}
                          {late ? <span className="badge badge-rouge">Hors délai</span> : null}
                          {trial ? <span className="badge badge-rouge">Fin d'essai {dateCourte(c.trialEndDate)}</span> : null}
                          {c.depositRef ? <span className="xs faint mono">{c.depositRef}</span> : null}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/app/contrats" params={params} />
      </section>
      {kpi.aVerifier > 0 ? (
        <Alert tone="mauve" icon={Zap} title={`${nombre(kpi.aVerifier)} CERFA pré-remplis par Boost attendent votre vérification`}>
          Les champs proposés par Boost sont surlignés en mauve sur chaque fiche contrat : relisez-les avant signature et dépôt.
        </Alert>
      ) : null}
    </>
  );
}
