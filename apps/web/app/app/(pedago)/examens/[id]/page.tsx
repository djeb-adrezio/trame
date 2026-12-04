import { PageHeader } from "@/app/app/_components/page-header";
import { learnersOfSession } from "@/lib/pedago/data";
import { DECISION_LABEL, EXAM_STATUS_LABEL, EXAM_STATUSES, examBlocks, pvNumber } from "@/lib/pedago/exams";
import { noteFr } from "@/lib/pedago/grades";
import { fmtYmd, todayYmd } from "@/lib/pedago/time";
import { requireOrg } from "@/lib/session";
import { dateHeure, fullName, pourcent } from "@trame/core";
import { and, asc, db, document, eq, examResult, examSession, formation, inArray, learner, site, trainingSession } from "@trame/db";
import { Badge, buttonClass, Card, CardHeader, Empty, Kpi, StatusBadge } from "@trame/ui";
import { Award, Check, Download, FileSignature, FileText, Gavel, Landmark, Lock, RotateCcw, Send, Trash2, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionButton } from "../../_ui/forms";
import { deleteExamSession, depositPv, openDeliberation, publishResults, reopenDeliberation, signPv, unregisterCandidate } from "../actions";
import { CandidatesButton, ConvocationButton, ExamSessionButton, ResultRow } from "../examens-client";

export const metadata: Metadata = { title: "Session d'examen" };

const DEFAULT_CONVOCATION = `Bonjour {{prenom}},

Vous êtes convoqué·e aux épreuves de certification « {{formation}} » le {{date}} à {{heure}}.

Lieu : {{site}}.

Merci de vous présenter 15 minutes avant le début de l'épreuve, muni·e d'une pièce d'identité en cours de validité et de cette convocation. En cas d'empêchement, prévenez-nous au plus vite : une absence non justifiée entraîne l'ajournement.

L'équipe {{centre}}`;

const DECISION_TONE: Record<string, "emeraude" | "rouge" | "roi" | "outline"> = { admis: "emeraude", ajourne: "rouge", admis_partiel: "roi", absent: "outline" };

export default async function ExamPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireOrg("staff");
  const { id } = await params;
  const [row] = await db
    .select({ exam: examSession, sessionName: trainingSession.name, formationTitle: formation.title, programme: formation.programme, rncp: formation.rncpCode, certifier: formation.certifier, siteName: site.name, siteCity: site.city })
    .from(examSession)
    .innerJoin(trainingSession, eq(trainingSession.id, examSession.trainingSessionId))
    .innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .leftJoin(site, eq(site.id, trainingSession.siteId))
    .where(and(eq(examSession.id, id), eq(examSession.organizationId, ctx.org.id)));
  if (!row) notFound();
  const { exam } = row;

  const [results, sessionLearners, docs] = await Promise.all([
    db.select({ r: examResult, firstName: learner.firstName, lastName: learner.lastName, step: learner.filStep })
      .from(examResult).innerJoin(learner, eq(learner.id, examResult.learnerId))
      .where(and(eq(examResult.examSessionId, id), eq(examResult.organizationId, ctx.org.id)))
      .orderBy(asc(learner.lastName), asc(learner.firstName)),
    learnersOfSession(ctx.org.id, exam.trainingSessionId, ["formation", "examen"]),
    db.select({ id: document.id, kind: document.kind, status: document.status, learnerId: document.learnerId, url: document.url, title: document.title })
      .from(document)
      .where(and(eq(document.organizationId, ctx.org.id), inArray(document.kind, ["convocation", "pv"]))),
  ]);
  const candidateIds = new Set(results.map((r) => r.r.learnerId));
  // Convocations émises pour CETTE session (le titre reprend l'intitulé du jury).
  const examLabel = exam.title.replace(/^Jury de certification — /, "");
  const convocations = docs.filter((d) => d.kind === "convocation" && d.learnerId && candidateIds.has(d.learnerId) && d.title.includes(examLabel));
  const convoked = new Set(convocations.map((d) => d.learnerId));
  const pvDoc = docs.find((d) => d.kind === "pv" && d.url === `/app/examens/${id}/pv` && d.status !== "archive");

  const blocks = examBlocks(row.programme, results.map((r) => r.r));
  const decided = results.filter((r) => r.r.decision);
  const present = results.filter((r) => r.r.decision !== "absent");
  const admis = results.filter((r) => r.r.decision === "admis");
  const avgs = results.map((r) => (r.r.average === null ? null : Number(r.r.average))).filter((x): x is number => x !== null);
  const groupAvg = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null;
  const editable = exam.status === "deliberation";
  const canRegister = exam.status === "preparation" || exam.status === "deliberation";
  const pvRef = pvNumber(exam, row.formationTitle);
  const today = todayYmd();
  const place = [row.siteName, row.siteCity].filter(Boolean).join(", ") || ctx.tenant.address || ctx.org.name;
  const stepIndex = EXAM_STATUSES.indexOf(exam.status as (typeof EXAM_STATUSES)[number]);
  const stepDates: Record<string, string | null> = {
    preparation: `Créée le ${dateHeure(exam.createdAt).slice(0, 10)}`,
    deliberation: stepIndex >= 1 ? `Jury du ${fmtYmd(exam.date, { day: "numeric", month: "short" })}` : null,
    pv_signe: exam.pvSignedAt ? `Signé le ${dateHeure(exam.pvSignedAt).slice(0, 10)}` : null,
    publie: exam.publishedAt ? `Publié le ${dateHeure(exam.publishedAt).slice(0, 10)}` : null,
  };

  const headerActions = (
    <>
      {exam.status === "preparation" || exam.status === "deliberation" ? (
        <ExamSessionButton sessions={[]} exam={{ id, title: exam.title, date: exam.date, trainingSessionId: exam.trainingSessionId, jury: exam.jury }} label="Jury et date" variant="default" defaultDate={exam.date} />
      ) : null}
      {canRegister ? <CandidatesButton examId={id} options={sessionLearners.map((l) => ({ id: l.id, name: l.name, step: l.filStep, registered: candidateIds.has(l.id) }))} /> : null}
      {exam.status === "preparation" && results.length ? <ConvocationButton examId={id} defaultBody={DEFAULT_CONVOCATION} count={results.length} place={place} /> : null}
      {exam.status !== "preparation" ? (
        <a className={buttonClass("default")} href={`/app/examens/${id}/pv`} target="_blank" rel="noreferrer"><Download className="i i-sm" />{exam.status === "deliberation" ? "Projet de PV" : "PV (PDF)"}</a>
      ) : null}
      {exam.status === "preparation" ? (
        <ActionButton action={openDeliberation.bind(null, id)} variant="primary" size="md" icon={<Gavel className="i i-sm" />} disabled={!results.length}
          confirm={{ title: "Ouvrir la délibération ?", body: "La saisie des notes par bloc et des décisions du jury devient possible. Les convocations restent consultables.", label: "Ouvrir" }}>
          Ouvrir la délibération
        </ActionButton>
      ) : null}
      {exam.status === "deliberation" ? (
        <ActionButton action={signPv.bind(null, id)} variant="primary" size="md" icon={<FileSignature className="i i-sm" />} disabled={!results.length || decided.length < results.length}
          title={decided.length < results.length ? "Toutes les décisions doivent être saisies" : undefined}
          confirm={{ title: "Signer le PV de délibération ?", body: <>Le PV n° {pvRef} est signé au nom des {exam.jury.length} membres du jury. Les résultats ne seront plus modifiables, sauf réouverture de la délibération avant publication.</>, label: "Signer le PV" }}>
          Signer le PV
        </ActionButton>
      ) : null}
      {exam.status === "pv_signe" ? (
        <>
          <ActionButton action={reopenDeliberation.bind(null, id)} size="md" icon={<RotateCcw className="i i-sm" />}
            confirm={{ title: "Rouvrir la délibération ?", body: "La signature est annulée et le PV actuel archivé. Il faudra signer un nouveau PV.", label: "Rouvrir", danger: true }}>
            Rouvrir
          </ActionButton>
          <ActionButton action={publishResults.bind(null, id)} variant="primary" size="md" icon={<Send className="i i-sm" />}
            confirm={{ title: "Publier les résultats ?", body: <>Chaque candidat reçoit son relevé de notes et un e-mail. Les {admis.length} admis passent à l&apos;étape « Certification » de leur parcours. Cette action est définitive.</>, label: "Publier" }}>
            Publier les résultats
          </ActionButton>
        </>
      ) : null}
      {(exam.status === "pv_signe" || exam.status === "publie") && !exam.pvDepositedAt ? (
        <ActionButton action={depositPv.bind(null, id)} size="md" icon={<Landmark className="i i-sm" />}>Déposé au certificateur</ActionButton>
      ) : null}
    </>
  );

  return (
    <div className="col g20">
      <PageHeader
        title={row.formationTitle}
        breadcrumb={[{ label: "Examens", href: "/app/examens" }, { label: row.sessionName, href: `/app/promotions/${exam.trainingSessionId}` }, { label: exam.title.replace(/ — .*$/, "") }]}
        subtitle={<>{exam.title.replace(/ — .*$/, "")} · {fmtYmd(exam.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}{row.certifier ? ` · ${row.certifier}` : ""}{row.rncp ? ` · ${row.rncp}` : ""}</>}
        actions={headerActions}
      />

      <Card>
        <div className="fil" aria-label="Étapes de la session d'examen">
          {EXAM_STATUSES.map((s, i) => {
            const state = i < stepIndex || exam.status === "publie" ? "done" : i === stepIndex ? "now" : "todo";
            return (
              <div key={s} className={`fil-step ${state}`} aria-current={state === "now" ? "step" : undefined}>
                <span className="fil-node">{state === "done" ? <Check className="i" /> : null}</span>
                <span className="fil-label">{EXAM_STATUS_LABEL[s]}</span>
                {stepDates[s] ? <span className="fil-sub">{stepDates[s]}</span> : null}
              </div>
            );
          })}
        </div>
      </Card>

      {exam.status === "preparation" && exam.date < today ? (
        <div className="alert alert-roi small">La date du jury est passée : ouvrez la délibération pour saisir les résultats.</div>
      ) : null}

      <div className="grid cols-auto">
        <Card><Kpi icon={Users} label="Candidats" value={results.length} foot={exam.status === "preparation" ? `${convoked.size} convoqué${convoked.size > 1 ? "s" : ""}` : `${present.length} présent${present.length > 1 ? "s" : ""}`} /></Card>
        <Card><Kpi icon={Gavel} label="Décisions" value={`${decided.length} / ${results.length}`} foot={decided.length < results.length ? "Délibération en cours" : "Toutes saisies"} tone={decided.length < results.length && editable ? "mauve" : undefined} /></Card>
        <Card><Kpi icon={Award} label="Admis" value={present.length && decided.length ? pourcent(admis.length / present.length) : "—"} foot={`${admis.length} admis · ${results.filter((r) => r.r.decision === "admis_partiel").length} validation partielle`} tone="emeraude" /></Card>
        <Card><Kpi icon={FileText} label="Moyenne du groupe" value={groupAvg === null ? "—" : `${noteFr(groupAvg, 2)}`} foot={`sur 20 · ${blocks.length} bloc${blocks.length > 1 ? "s" : ""} de compétences`} /></Card>
      </div>

      <div className="split-2-1" style={{ alignItems: "start" }}>
        <Card flush>
          <div style={{ padding: "16px 16px 0" }}>
            <CardHeader
              title={editable ? "Délibération" : "Candidats et résultats"}
              subtitle={editable ? "Notes sur 20 par bloc · bloc validé à partir de 10 · la décision est proposée automatiquement (compensation entre blocs) et peut être ajustée par le jury." : exam.status === "preparation" ? "Inscrivez les candidats puis envoyez les convocations." : `PV n° ${pvRef}`}
              icon={Gavel}
            />
          </div>
          {results.length === 0 ? (
            <Empty icon={Users} title="Aucun candidat inscrit" action={canRegister ? <CandidatesButton examId={id} options={sessionLearners.map((l) => ({ id: l.id, name: l.name, step: l.filStep, registered: false }))} /> : undefined}>
              Inscrivez les apprenants de la session « {row.sessionName} ».
            </Empty>
          ) : (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th>Candidat</th>
                    {blocks.map((b, i) => <th key={b} className="r" title={b} style={{ maxWidth: 110, overflow: "hidden", textOverflow: "ellipsis" }}>Bloc {i + 1}</th>)}
                    <th className="r">Moyenne</th>
                    <th>{editable ? "Décision du jury" : "Décision"}</th>
                    <th>{editable ? "Résultat" : "Mention"}</th>
                    <th className="r" aria-label="Actions" />
                  </tr>
                </thead>
                <tbody>
                  {results.map(({ r, firstName, lastName }) => {
                    const name = fullName({ firstName, lastName });
                    const scores = blocks.map((b) => (r.blocks ?? []).find((x) => x.block === b)?.score ?? null);
                    if (editable) {
                      return <ResultRow key={r.id} examId={id} learnerId={r.learnerId} name={name} blocks={blocks} initial={{ scores, absent: r.decision === "absent", decision: r.decision }} />;
                    }
                    return (
                      <tr key={r.id}>
                        <td>
                          <span className="strong">{name}</span>
                          {exam.status === "preparation" ? <div className="xs faint">{convoked.has(r.learnerId) ? "Convocation envoyée" : "Non convoqué"}</div> : null}
                        </td>
                        {scores.map((s, i) => (
                          <td key={blocks[i]} className="r num" style={{ color: s !== null && s < 10 ? "var(--rouge)" : undefined }}>{s === null ? <span className="faint">—</span> : noteFr(s, 2)}</td>
                        ))}
                        <td className="r strong num">{r.average === null ? <span className="faint">—</span> : noteFr(Number(r.average), 2)}</td>
                        <td>{r.decision ? <Badge tone={DECISION_TONE[r.decision] ?? "outline"} dot>{DECISION_LABEL[r.decision] ?? r.decision}</Badge> : <span className="xs faint">À délibérer</span>}</td>
                        <td className="small">{r.mention ?? <span className="faint">—</span>}</td>
                        <td className="r">
                          <div className="row g4" style={{ justifyContent: "flex-end" }}>
                            {exam.status === "pv_signe" || exam.status === "publie" ? (
                              <a className="btn btn-ghost btn-sm btn-icon" href={`/app/examens/${id}/releve/${r.learnerId}`} target="_blank" rel="noreferrer" title="Relevé de notes (PDF)" aria-label={`Relevé de notes de ${name}`}><Download className="i i-sm" /></a>
                            ) : null}
                            {exam.status === "preparation" ? (
                              <ActionButton action={unregisterCandidate.bind(null, id, r.learnerId)} variant="ghost" iconOnly title={`Retirer ${name}`} icon={<Trash2 className="i i-sm" />}
                                confirm={{ title: `Retirer ${name} ?`, body: "Le candidat revient à l'étape « Formation » de son parcours.", label: "Retirer", danger: true }} />
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="xs faint" style={{ padding: "10px 16px 14px", borderTop: "1px solid var(--line-2)" }}>
            {blocks.map((b, i) => <span key={b} style={{ marginRight: 14 }}><span className="strong">Bloc {i + 1}</span> · {b}</span>)}
          </div>
        </Card>

        <aside className="col g16">
          <Card>
            <CardHeader title="Jury" subtitle={`${exam.jury.length} membre${exam.jury.length > 1 ? "s" : ""}`} icon={Users} />
            {exam.jury.length === 0 ? <p className="small muted">Composition à renseigner.</p> : (
              <div className="list">
                {exam.jury.map((j, i) => (
                  <div key={`${j.name}-${i}`} className="list-item">
                    <div className="col grow" style={{ minWidth: 0 }}>
                      <span className="small strong">{j.name}</span>
                      <span className="xs faint">{j.role}</span>
                    </div>
                    {exam.pvSignedAt ? <Badge tone="emeraude"><Check className="i" style={{ width: 11, height: 11 }} />Signé</Badge> : <Badge tone="outline">À signer</Badge>}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="Pièces de la session" icon={FileText} />
            <div className="list">
              <div className="list-item">
                <span className="ic-box ic-soft"><FileSignature className="i i-sm" /></span>
                <div className="col grow" style={{ minWidth: 0 }}>
                  <span className="small strong">PV de délibération</span>
                  <span className="xs faint">{exam.pvSignedAt ? `n° ${pvRef} · signé le ${dateHeure(exam.pvSignedAt)}` : "Généré à la signature du jury"}</span>
                </div>
                {exam.status !== "preparation" ? <a className="btn btn-ghost btn-sm btn-icon" href={`/app/examens/${id}/pv`} target="_blank" rel="noreferrer" aria-label="Ouvrir le PV"><Download className="i i-sm" /></a> : <Lock className="i i-sm faint" />}
              </div>
              <div className="list-item">
                <span className="ic-box ic-soft"><Landmark className="i i-sm" /></span>
                <div className="col grow">
                  <span className="small strong">Dépôt au certificateur</span>
                  <span className="xs faint">{exam.pvDepositedAt ? `Déposé le ${dateHeure(exam.pvDepositedAt)}` : row.certifier ? `À déposer auprès de : ${row.certifier}` : "À déposer après signature"}</span>
                </div>
                {exam.pvDepositedAt ? <Badge tone="emeraude">Fait</Badge> : null}
              </div>
              <div className="list-item">
                <span className="ic-box ic-soft"><Send className="i i-sm" /></span>
                <div className="col grow">
                  <span className="small strong">Convocations</span>
                  <span className="xs faint">{convoked.size} / {results.length} candidat{results.length > 1 ? "s" : ""} convoqué{convoked.size > 1 ? "s" : ""}</span>
                </div>
                {convocations.length ? <Link className="btn btn-ghost btn-sm" href="/app/documents?type=convocation">Voir</Link> : null}
              </div>
              <div className="list-item">
                <span className="ic-box ic-soft"><FileText className="i i-sm" /></span>
                <div className="col grow">
                  <span className="small strong">Relevés de notes</span>
                  <span className="xs faint">{exam.status === "publie" ? `${results.length} relevé${results.length > 1 ? "s" : ""} transmis aux candidats` : "Transmis à la publication des résultats"}</span>
                </div>
              </div>
            </div>
            {pvDoc ? <span className="xs faint">Le PV signé est archivé dans les documents de l&apos;espace.</span> : null}
          </Card>

          <div className="card-sunk xs muted">
            Qualiopi : le PV et les relevés alimentent les indicateurs 3 (taux d&apos;obtention des certifications) et 16 (conditions de présentation aux certifications).
          </div>

          {exam.status === "preparation" && !results.some((r) => (r.r.blocks ?? []).length) ? (
            <ActionButton action={deleteExamSession.bind(null, id)} variant="ghost" icon={<Trash2 className="i i-sm" />}
              confirm={{ title: "Supprimer cette session d'examen ?", body: "Les inscriptions sont supprimées. Les convocations déjà générées restent dans les documents.", label: "Supprimer", danger: true }}>
              Supprimer la session
            </ActionButton>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
