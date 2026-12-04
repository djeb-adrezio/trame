import { CONTRACT_STATUSES, dateCourte, dateHeure, filStep, fullName, nombre, pourcent, type FilStepKey } from "@trame/core";
import {
  and, asc, attendance, company, contract, course, db, desc, eq, evaluation, examSession, formation, grade, gte, inArray, learner, room, site, trainingSession, user,
} from "@trame/db";
import { Avatar, Badge, Card, CardHeader, Empty, Progress, StatusBadge } from "@trame/ui";
import { Archive, ArchiveRestore, Award, CalendarDays, ClipboardCheck, GraduationCap, Info, PenLine, Pencil, School } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EXAM_STATUS_LABEL } from "@/lib/pedago/exams";
import { hasModule, staffPage } from "@/lib/app/ctx";
import { ActionButton } from "../../../_components/action-button";
import { Dialog } from "../../../_components/dialog";
import { InfoRow } from "../../../_components/info-row";
import { PageHeader } from "../../../_components/page-header";
import { SESSION_STATUS_LABEL, SESSION_STATUS_TONE } from "../../catalogue/_ui";
import { setPromotionArchived } from "../actions";
import { PromotionForm, promotionOptions } from "../_ui";
import { KpiValue } from "@trame/ui/app-motion";

type Params = Promise<{ id: string }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function load(orgId: string, id: string) {
  if (!UUID.test(id)) return null;
  const [row] = await db.select({ s: trainingSession, formationTitle: formation.title, siteName: site.name, siteCity: site.city, referent: user.name })
    .from(trainingSession)
    .innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .leftJoin(site, eq(site.id, trainingSession.siteId))
    .leftJoin(user, eq(user.id, trainingSession.referentUserId))
    .where(and(eq(trainingSession.id, id), eq(trainingSession.organizationId, orgId)))
    .limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const ctx = await staffPage();
  const { id } = await params;
  const row = await load(ctx.org.id, id);
  return { title: row ? row.s.name : "Promotion introuvable" };
}

export default async function PromotionPage({ params }: { params: Params }) {
  const ctx = await staffPage();
  const { id } = await params;
  const org = ctx.org.id;
  const row = await load(org, id);
  if (!row) notFound();
  const { s } = row;
  const of = ctx.tenant.type === "of";
  const listLabel = of ? "Sessions" : "Promotions";
  const on = (m: string) => hasModule(ctx, m);

  const [options, learners, upcoming, evals, exams, att, grades] = await Promise.all([
    promotionOptions(org),
    db.select({
      id: learner.id, firstName: learner.firstName, lastName: learner.lastName, email: learner.email, step: learner.filStep, alert: learner.filAlert,
      companyId: company.id, companyName: company.name,
    })
      .from(learner)
      .leftJoin(company, eq(company.id, learner.companyId))
      .where(and(eq(learner.organizationId, org), eq(learner.sessionId, s.id)))
      .orderBy(asc(learner.lastName), asc(learner.firstName)),
    db.select({ c: course, roomName: room.name, trainer: user.name })
      .from(course)
      .leftJoin(room, eq(room.id, course.roomId))
      .leftJoin(user, eq(user.id, course.trainerUserId))
      .where(and(eq(course.organizationId, org), eq(course.sessionId, s.id), gte(course.endsAt, new Date())))
      .orderBy(asc(course.startsAt)).limit(8),
    db.select().from(evaluation).where(and(eq(evaluation.organizationId, org), eq(evaluation.sessionId, s.id))).orderBy(desc(evaluation.date)),
    db.select().from(examSession).where(and(eq(examSession.organizationId, org), eq(examSession.trainingSessionId, s.id))).orderBy(desc(examSession.date)),
    db.select({ learnerId: attendance.learnerId, status: attendance.status })
      .from(attendance).innerJoin(course, eq(course.id, attendance.courseId))
      .where(and(eq(attendance.organizationId, org), eq(course.sessionId, s.id))),
    db.select({ learnerId: grade.learnerId, score: grade.score, absent: grade.absent, outOf: evaluation.outOf, coef: evaluation.coefficient })
      .from(grade).innerJoin(evaluation, eq(evaluation.id, grade.evaluationId))
      .where(and(eq(grade.organizationId, org), eq(evaluation.sessionId, s.id))),
  ]);
  const ids = learners.map((l) => l.id);
  const contracts = ids.length && on("contrats")
    ? await db.select({ id: contract.id, learnerId: contract.learnerId, status: contract.status, createdAt: contract.createdAt })
      .from(contract).where(and(eq(contract.organizationId, org), inArray(contract.learnerId, ids))).orderBy(desc(contract.createdAt))
    : [];
  const lastContract = new Map<string, { id: string; status: string }>();
  for (const k of contracts) if (!lastContract.has(k.learnerId)) lastContract.set(k.learnerId, k);

  // Assiduité et moyenne (sur 20, pondérée) par apprenant, sur les cours et évaluations de la promotion.
  const attBy = new Map<string, { ok: number; n: number }>();
  for (const a of att) {
    const v = attBy.get(a.learnerId) ?? { ok: 0, n: 0 };
    v.n++;
    if (a.status === "present" || a.status === "retard") v.ok++;
    attBy.set(a.learnerId, v);
  }
  const avgBy = new Map<string, { sum: number; coef: number }>();
  for (const g of grades) {
    if (g.score == null || g.absent) continue;
    const c = Number(g.coef || 1);
    const v = avgBy.get(g.learnerId) ?? { sum: 0, coef: 0 };
    v.sum += (Number(g.score) / (g.outOf || 20)) * 20 * c;
    v.coef += c;
    avgBy.set(g.learnerId, v);
  }
  const attAll = att.length ? att.filter((a) => a.status === "present" || a.status === "retard").length / att.length : null;
  const ratio = s.capacity ? learners.length / s.capacity : 0;
  const archived = s.status === "terminee";

  return (
    <>
      <PageHeader
        title={s.name}
        subtitle={<span className="row g8 wrap">{row.formationTitle}<span className={SESSION_STATUS_TONE[s.status] ?? "badge"}>{SESSION_STATUS_LABEL[s.status] ?? s.status}</span></span>}
        breadcrumb={[{ label: listLabel, href: "/app/promotions" }, { label: s.name }]}
        actions={
          <>
            <Dialog title={of ? "Modifier la session" : "Modifier la promotion"} triggerClassName="btn" trigger={<><Pencil className="i i-sm" />Modifier</>} width={620}>
              <PromotionForm id={s.id} options={options}
                defaults={{ formationId: s.formationId, name: s.name, siteId: s.siteId, startDate: s.startDate, endDate: s.endDate, capacity: s.capacity, status: s.status, referentUserId: s.referentUserId }} />
            </Dialog>
            {archived ? (
              <ActionButton action={setPromotionArchived.bind(null, s.id, false)} className="btn"><ArchiveRestore className="i i-sm" />Réactiver</ActionButton>
            ) : (
              <ActionButton action={setPromotionArchived.bind(null, s.id, true)} className="btn" confirm={`Archiver « ${s.name} » ? Elle passe au statut « Terminée » ; rien n'est supprimé.`}><Archive className="i i-sm" />Archiver</ActionButton>
            )}
            {on("planning") ? <Link href={`/app/planning?session=${s.id}`} className="btn btn-primary"><CalendarDays className="i i-sm" />Planning</Link> : null}
          </>
        }
      />

      <div className="grid cols-auto-s">
        <div className="card card-tight kpi">
          <span className="kpi-label"><GraduationCap className="i i-sm" />Apprenants</span>
          <span className="kpi-value">{nombre(learners.length)} <span className="small muted">/ {s.capacity}</span></span>
          <Progress value={Math.min(100, ratio * 100)} tone={ratio > 1 ? "rouge" : ratio >= 0.9 ? "emeraude" : undefined} />
        </div>
        <div className="card card-tight kpi"><span className="kpi-label"><ClipboardCheck className="i i-sm" />Assiduité</span><span className={`kpi-value${attAll != null && attAll < 0.9 ? " c-rouge" : ""}`}><KpiValue value={attAll == null ? "—" : pourcent(attAll, 1)} /></span><span className="kpi-foot">{nombre(att.length)} émargement{att.length > 1 ? "s" : ""}</span></div>
        <div className="card card-tight kpi"><span className="kpi-label"><PenLine className="i i-sm" />Évaluations</span><span className="kpi-value"><KpiValue value={nombre(evals.length)} /></span></div>
        <div className="card card-tight kpi"><span className="kpi-label"><Award className="i i-sm" />Examens</span><span className="kpi-value"><KpiValue value={nombre(exams.length)} /></span></div>
      </div>

      <div className="split-2-1">
        <div className="col g16">
          <section className="card card-flush">
            <div style={{ padding: "16px 20px 12px" }}>
              <CardHeader title="Apprenants inscrits" icon={GraduationCap} subtitle="Inscription depuis la fiche de l'apprenant (« Formation & entreprise »)."
                actions={<Link href={`/app/apprenants?session=${s.id}`} className="small">Voir dans la liste</Link>} />
            </div>
            {learners.length === 0 ? <div style={{ padding: "0 20px 20px" }}><Empty icon={GraduationCap} title="Aucun apprenant inscrit">Ouvrez la fiche d'un apprenant pour l'inscrire dans cette promotion.</Empty></div> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Apprenant</th><th>Étape du Fil</th><th>Entreprise</th>{on("contrats") ? <th>Contrat</th> : null}<th className="r">Assiduité</th><th className="r">Moyenne</th></tr></thead>
                  <tbody>
                    {learners.map((l) => {
                      const name = fullName(l);
                      const a = attBy.get(l.id);
                      const g = avgBy.get(l.id);
                      const k = lastContract.get(l.id);
                      const rate = a?.n ? a.ok / a.n : null;
                      return (
                        <tr key={l.id}>
                          <td><Link href={`/app/apprenants/${l.id}`} className="row g10" style={{ color: "var(--text)" }}><Avatar name={name} /><span className="col" style={{ lineHeight: 1.3 }}><span className="strong">{name}</span><span className="xs faint">{l.email}</span></span></Link></td>
                          <td><Badge tone={l.alert ? "rouge" : l.step === "certification" ? "emeraude" : "mauve"} dot>{filStep(l.step as FilStepKey).label}</Badge></td>
                          <td>{l.companyId ? <Link href={`/app/entreprises/${l.companyId}`}>{l.companyName}</Link> : <span className="faint">—</span>}</td>
                          {on("contrats") ? <td>{k ? <Link href={`/app/contrats/${k.id}`}><StatusBadge status={k.status} label={CONTRACT_STATUSES[k.status as keyof typeof CONTRACT_STATUSES] ?? k.status} /></Link> : <span className="faint">—</span>}</td> : null}
                          <td className={`r num${rate != null && rate < 0.9 ? " c-rouge" : ""}`}>{rate == null ? "—" : pourcent(rate)}</td>
                          <td className="r num">{g?.coef ? <Link href={`/app/apprenants/${l.id}?onglet=notes`}>{nombre(g.sum / g.coef, 1)}</Link> : <span className="faint">—</span>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {on("planning") ? (
            <section className="card card-flush">
              <div style={{ padding: "16px 20px 12px" }}><CardHeader title="Prochains cours" icon={CalendarDays} actions={<Link href={`/app/planning?session=${s.id}`} className="small">Tout le planning</Link>} /></div>
              {upcoming.length === 0 ? <div style={{ padding: "0 20px 20px" }}><Empty icon={CalendarDays} title="Aucun cours à venir">Planifiez les cours de la promotion depuis le planning.</Empty></div> : (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Cours</th><th>Date</th><th>Formateur</th><th>Salle</th></tr></thead>
                    <tbody>
                      {upcoming.map(({ c, roomName, trainer }) => (
                        <tr key={c.id}>
                          <td><span className="col" style={{ lineHeight: 1.3 }}><span className="strong">{c.title}</span>{c.module ? <span className="xs faint">{c.module}</span> : null}</span></td>
                          <td className="muted num">{dateHeure(c.startsAt)}</td>
                          <td>{c.trainerUserId ? <Link href={`/app/formateurs/${c.trainerUserId}`}>{trainer ?? c.trainerName}</Link> : <span className="muted">{c.trainerName ?? "—"}</span>}</td>
                          <td>{c.roomId && roomName ? <Link href={`/app/salles/${c.roomId}`}>{roomName}</Link> : <span className="muted">{c.mode === "distanciel" ? "Distanciel" : c.mode === "entreprise" ? "En entreprise" : "—"}</span>}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          ) : null}
        </div>

        <div className="col g16">
          <Card>
            <CardHeader title="Informations" icon={Info} />
            <dl className="col g8 small" style={{ margin: 0 }}>
              <InfoRow k="Formation">{on("catalogue") ? <Link href={`/app/catalogue/${s.formationId}`}>{row.formationTitle}</Link> : row.formationTitle}</InfoRow>
              <InfoRow k="Dates">{`${dateCourte(s.startDate)} → ${dateCourte(s.endDate)}`}</InfoRow>
              <InfoRow k="Site">{row.siteName ? (on("planning") ? <Link href={`/app/salles?site=${s.siteId}`}>{row.siteName}{row.siteCity ? ` (${row.siteCity})` : ""}</Link> : row.siteName) : "Distanciel / non défini"}</InfoRow>
              <InfoRow k="Capacité">{`${s.capacity} places`}</InfoRow>
              <InfoRow k="Référent">{row.referent}</InfoRow>
            </dl>
          </Card>

          {on("evaluations") ? (
            <Card>
              <CardHeader title="Évaluations" icon={PenLine} actions={<Link href={`/app/evaluations?session=${s.id}`} className="small">Saisir les notes</Link>} />
              {evals.length === 0 ? <p className="small muted">Aucune évaluation pour l'instant.</p> : (
                <div className="list">
                  {evals.slice(0, 6).map((e) => (
                    <div key={e.id} className="list-item" style={{ padding: "8px 0" }}>
                      <span className="col grow" style={{ lineHeight: 1.3, minWidth: 0 }}><span className="small strong truncate">{e.title}</span><span className="xs faint">{[e.block, dateCourte(e.date)].filter(Boolean).join(" · ")}</span></span>
                      <span className="xs muted num">coef. {nombre(Number(e.coefficient), 1)}</span>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          ) : null}

          {on("examens") ? (
            <Card>
              <CardHeader title="Examens & PV" icon={Award} actions={<Link href="/app/examens" className="small">Tous les examens</Link>} />
              {exams.length === 0 ? <p className="small muted">Aucune session d'examen pour cette promotion.</p> : (
                <div className="list">
                  {exams.map((x) => (
                    <Link key={x.id} href={`/app/examens/${x.id}`} className="list-item" style={{ padding: "8px 0", color: "var(--text)" }}>
                      <span className="col grow" style={{ lineHeight: 1.3, minWidth: 0 }}><span className="small strong truncate">{x.title}</span><span className="xs faint">{dateCourte(x.date)}</span></span>
                      <StatusBadge status={x.status} label={EXAM_STATUS_LABEL[x.status] ?? x.status} />
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          ) : null}

          {on("emargement") ? (
            <Link href="/app/emargement?vue=absences" className="card card-tight row g10" style={{ color: "var(--text)" }}>
              <span className="ic-box ic-soft"><School className="i" /></span>
              <span className="col grow" style={{ lineHeight: 1.3 }}><span className="small strong">Émargement et absences</span><span className="xs faint">Feuilles de présence, justificatifs, relevés</span></span>
            </Link>
          ) : null}
        </div>
      </div>
    </>
  );
}
