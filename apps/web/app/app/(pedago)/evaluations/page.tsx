import { PageHeader } from "@/app/app/_components/page-header";
import { learnersOfSession, param, sessionOptions } from "@/lib/pedago/data";
import { currentPeriod, inPeriod, noteFr, periodOptions } from "@/lib/pedago/grades";
import { todayYmd } from "@/lib/pedago/time";
import { requireOrg } from "@/lib/session";
import { and, asc, db, eq, evaluation, grade, inArray, reportCard } from "@trame/db";
import { Badge, BoostMark, buttonClass, Card, cn, Empty, Progress } from "@trame/ui";
import { Check, Download, EyeOff, FileText, GraduationCap, Send, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton, FormModal } from "../_ui/forms";
import { generateReportCards, publishAll, setPublished } from "./actions";
import { AppreciationEditor, EvaluationButton, GradeGrid, type GridEval } from "./evaluations-client";

export const metadata: Metadata = { title: "Évaluations & notes" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function EvaluationsPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireOrg("staff");
  const sp = await searchParams;
  const today = todayYmd();
  const sessions = (await sessionOptions(ctx.org.id)).filter((s) => s.status !== "planifiee");
  const withEvals = new Set((await db.selectDistinct({ id: evaluation.sessionId }).from(evaluation).where(eq(evaluation.organizationId, ctx.org.id))).map((r) => r.id));
  const sessionId = sessions.find((s) => s.id === param(sp, "session"))?.id
    ?? sessions.find((s) => s.status === "en_cours" && withEvals.has(s.id))?.id
    ?? sessions[0]?.id;

  if (!sessionId) {
    return (
      <div className="col g20">
        <PageHeader title="Évaluations & notes" breadcrumb={[{ label: "Pédagogie" }, { label: "Évaluations" }]} />
        <Empty icon={GraduationCap} title="Aucune session de formation">Créez une session depuis le catalogue pour saisir des évaluations.</Empty>
      </div>
    );
  }
  const session = sessions.find((s) => s.id === sessionId)!;

  const [evals, learners, existingPeriods] = await Promise.all([
    db.select().from(evaluation).where(and(eq(evaluation.organizationId, ctx.org.id), eq(evaluation.sessionId, sessionId))).orderBy(asc(evaluation.date), asc(evaluation.title)),
    learnersOfSession(ctx.org.id, sessionId),
    db.selectDistinct({ p: reportCard.period }).from(reportCard).where(and(eq(reportCard.organizationId, ctx.org.id), eq(reportCard.sessionId, sessionId))),
  ]);
  const periods = periodOptions(today, existingPeriods.map((r) => r.p));
  const period = periods.includes(param(sp, "periode") ?? "") ? param(sp, "periode")! : existingPeriods.length ? periods.find((p) => existingPeriods.some((e) => e.p === p))! : currentPeriod(today);
  const blocks = [...new Set(evals.map((e) => e.block).filter((b): b is string => !!b))].sort((a, b) => a.localeCompare(b, "fr", { numeric: true }));
  const bloc = blocks.includes(param(sp, "bloc") ?? "") ? param(sp, "bloc")! : undefined;

  const periodEvals = evals.filter((e) => inPeriod(e.date, period));
  const shown = periodEvals.filter((e) => !bloc || e.block === bloc);
  const grades = shown.length ? await db.select().from(grade).where(and(eq(grade.organizationId, ctx.org.id), inArray(grade.evaluationId, shown.map((e) => e.id)))) : [];
  const cards = await db.select().from(reportCard).where(and(eq(reportCard.organizationId, ctx.org.id), eq(reportCard.sessionId, sessionId), eq(reportCard.period, period)));

  const gridEvals: GridEval[] = shown.map((e) => ({ id: e.id, title: e.title, block: e.block, kind: e.kind, coefficient: Number(e.coefficient), outOf: e.outOf, date: e.date }));
  const initial = Object.fromEntries(grades.map((g) => [`${g.evaluationId}:${g.learnerId}`, { score: g.score === null ? null : Number(g.score), absent: g.absent }]));
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ session: sessionId, periode: period, bloc, ...patch })) if (v) p.set(k, v);
    return `/app/evaluations?${p.toString()}`;
  };

  // Bulletins : un par apprenant inscrit.
  const learnerName = new Map(learners.map((l) => [l.id, l.name]));
  const cardRows = cards.filter((c) => learnerName.has(c.learnerId)).sort((a, b) => learnerName.get(a.learnerId)!.localeCompare(learnerName.get(b.learnerId)!, "fr"));
  const written = cardRows.filter((c) => c.appreciation).length;
  const toValidate = cardRows.filter((c) => c.appreciation && c.boostGenerated && !c.publishedAt);
  const unpublished = cardRows.filter((c) => !c.publishedAt).length;
  const avgs = cardRows.map((c) => (c.average === null ? null : Number(c.average))).filter((x): x is number => x !== null);
  const bins = [0, 6, 8, 10, 12, 14, 16, 18].map((lo, i, arr) => ({ lo, hi: arr[i + 1] ?? 20.01, n: avgs.filter((a) => a >= lo && a < (arr[i + 1] ?? 20.01)).length }));
  const maxBin = Math.max(1, ...bins.map((b) => b.n));

  return (
    <div className="col g20">
      <PageHeader
        title="Évaluations & notes"
        breadcrumb={[{ label: "Pédagogie" }, { label: "Évaluations" }]}
        subtitle={`${session.formationTitle} · ${period}`}
        actions={
          <>
            <form method="get" action="/app/evaluations" className="row g8 wrap">
              <select name="session" className="select" aria-label="Session" defaultValue={sessionId} style={{ width: 260 }}>
                {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <select name="periode" className="select" aria-label="Période" defaultValue={period} style={{ width: 210 }}>
                {periods.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
              <button type="submit" className="btn">Afficher</button>
            </form>
            <FormModal
              label="Générer les bulletins"
              icon={<FileText className="i i-sm" />}
              variant="primary"
              title="Générer les bulletins"
              description={`${session.name} · ${period}. Les moyennes sont calculées depuis la grille ; Boost rédige les appréciations manquantes.`}
              action={generateReportCards}
              submitLabel="Générer"
            >
              <input type="hidden" name="sessionId" value={sessionId} />
              <input type="hidden" name="period" value={period} />
              <div className="card-sunk col g6 small">
                <span><span className="strong num">{learners.length}</span> apprenants · <span className="strong num">{periodEvals.length}</span> évaluations sur la période</span>
                <span className="muted">{written} appréciation{written > 1 ? "s" : ""} déjà rédigée{written > 1 ? "s" : ""} · les bulletins publiés ne sont pas modifiés.</span>
              </div>
              <label className="check small"><input type="checkbox" name="rewrite" /> Réécrire aussi les appréciations existantes (non publiées)</label>
            </FormModal>
          </>
        }
      />

      <nav className="tabs" aria-label="Blocs de compétences">
        <Link href={href({ bloc: undefined })} className={cn("tab", !bloc && "on")} aria-current={!bloc ? "page" : undefined}>Toutes les évaluations</Link>
        {blocks.map((b) => <Link key={b} href={href({ bloc: b })} className={cn("tab", bloc === b && "on")} aria-current={bloc === b ? "page" : undefined}>{b}</Link>)}
      </nav>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        {learners.length === 0 ? (
          <Card style={{ flex: "999 1 640px" }}><Empty icon={GraduationCap} title="Aucun apprenant dans cette session">Les apprenants à l&apos;étape « Formation » apparaissent ici.</Empty></Card>
        ) : shown.length === 0 ? (
          <Card style={{ flex: "999 1 640px" }}>
            <Empty icon={GraduationCap} title="Aucune évaluation sur cette période" action={<EvaluationButton sessionId={sessionId} blocks={blocks} defaultDate={today} />}>
              Créez une première évaluation : elle apparaîtra comme une colonne de la grille de saisie.
            </Empty>
          </Card>
        ) : (
          <GradeGrid key={`${sessionId}-${period}-${bloc ?? ""}`} evals={gridEvals} learners={learners.map((l) => ({ id: l.id, name: l.name }))} initial={initial} sessionId={sessionId} blocks={blocks} today={today} />
        )}

        <aside className="col g16" style={{ flex: "1 1 340px", minWidth: 0 }}>
          <section className="boost" aria-labelledby="boost-app-t">
            <div className="row between"><div id="boost-app-t" className="boost-h"><BoostMark />Appréciations · {period.split(" — ")[0]}</div><span className="xs c-mauve strong">{written} / {learners.length} rédigées</span></div>
            <Progress value={learners.length ? (written / learners.length) * 100 : 0} tone="mauve" />
            {toValidate.slice(0, 3).map((c) => (
              <div key={c.id} className="card card-tight" style={{ gap: 6, borderColor: "var(--mauve-line)" }}>
                <div className="row between"><span className="small strong">{learnerName.get(c.learnerId)}</span><Badge tone="outline">{noteFr(c.average === null ? null : Number(c.average), 2)}</Badge></div>
                <span className="small" style={{ color: "var(--text-2)" }}>{c.appreciation}</span>
                <div className="row g6">
                  <ActionButton action={setPublished.bind(null, c.id, true)} variant="mauve" icon={<Check className="i i-sm" />}>Valider</ActionButton>
                  <AppreciationEditor id={c.id} name={learnerName.get(c.learnerId)!} average={noteFr(c.average === null ? null : Number(c.average), 2)} text={c.appreciation ?? ""} />
                </div>
              </div>
            ))}
            {toValidate.length === 0 ? <span className="small" style={{ color: "var(--text-2)" }}>{written ? "Toutes les appréciations rédigées par Boost ont été validées." : "Générez les bulletins : Boost rédige une appréciation par apprenant à partir des notes et de l'assiduité."}</span> : null}
            <span className="xs faint">Valider publie le bulletin sur le portail de l&apos;apprenant. Le formateur relit chaque appréciation.</span>
          </section>

          <Card style={{ gap: 10 }}>
            <h2 className="h3">Répartition des moyennes</h2>
            {avgs.length ? (
              <>
                <div className="bars" style={{ height: 90 }} role="img" aria-label={`Répartition des moyennes : ${bins.map((b) => `${b.n} entre ${b.lo} et ${Math.min(20, Math.floor(b.hi))}`).join(", ")}`}>
                  {bins.map((b) => <i key={b.lo} title={`${b.n} apprenant${b.n > 1 ? "s" : ""}`} style={{ height: `${Math.max(4, (b.n / maxBin) * 100)}%`, background: b.lo < 10 ? "var(--rouge)" : b.n ? "var(--ink)" : "var(--bg-4)" }} />)}
                </div>
                <div className="axis">{bins.map((b) => <span key={b.lo}>{b.lo}</span>)}</div>
              </>
            ) : <p className="small muted">Les moyennes apparaissent après la génération des bulletins.</p>}
          </Card>
        </aside>
      </div>

      <Card flush>
        <div className="row between wrap g10" style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
          <div className="col g2"><h2 className="h3">Bulletins · {period}</h2><span className="xs faint">{cardRows.length} bulletin{cardRows.length > 1 ? "s" : ""} · {cardRows.length - unpublished} publié{cardRows.length - unpublished > 1 ? "s" : ""}</span></div>
          {unpublished ? (
            <ActionButton action={publishAll.bind(null, sessionId, period)} variant="primary" size="md" icon={<Send className="i i-sm" />}
              confirm={{ title: "Publier les bulletins ?", body: "Les bulletins dotés d'une appréciation deviennent visibles sur le portail des apprenants ; ils sont prévenus, ainsi que leur maître d'apprentissage.", label: "Publier" }}>
              Publier les bulletins
            </ActionButton>
          ) : null}
        </div>
        {cardRows.length === 0 ? (
          <div style={{ padding: 16 }}><Empty icon={FileText} title="Aucun bulletin pour cette période">Utilisez « Générer les bulletins » pour calculer les moyennes et rédiger les appréciations.</Empty></div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Apprenant</th><th className="r">Moyenne</th><th>Appréciation</th><th>Statut</th><th className="r">Actions</th></tr></thead>
              <tbody>
                {cardRows.map((c) => {
                  const avg = c.average === null ? null : Number(c.average);
                  return (
                    <tr key={c.id}>
                      <td><span className="strong">{learnerName.get(c.learnerId)}</span></td>
                      <td className="r"><span className="strong num" style={{ color: avg !== null && avg < 10 ? "var(--rouge-ink)" : undefined }}>{noteFr(avg, 2)}</span></td>
                      <td style={{ whiteSpace: "normal", minWidth: 280, maxWidth: 520 }} className="small">
                        {c.appreciation ? <>{c.boostGenerated ? <span className="row g4 xs c-mauve strong" style={{ marginBottom: 2 }}><Zap className="i" style={{ width: 12, height: 12 }} />Boost</span> : null}{c.appreciation}</> : <span className="faint">À rédiger</span>}
                      </td>
                      <td>{c.publishedAt ? <Badge tone="emeraude" dot>Publié</Badge> : <Badge tone="outline">Brouillon</Badge>}</td>
                      <td className="r">
                        <div className="row g6" style={{ justifyContent: "flex-end" }}>
                          {!c.publishedAt ? <AppreciationEditor id={c.id} name={learnerName.get(c.learnerId)!} average={noteFr(avg, 2)} text={c.appreciation ?? ""} label={c.appreciation ? "Modifier" : "Rédiger"} /> : null}
                          <a className={buttonClass("ghost", "sm", "btn-icon")} href={`/app/evaluations/bulletin/${c.id}`} target="_blank" rel="noreferrer" aria-label={`Bulletin PDF de ${learnerName.get(c.learnerId)}`} title="Bulletin PDF"><Download className="i i-sm" /></a>
                          {c.publishedAt
                            ? <ActionButton action={setPublished.bind(null, c.id, false)} variant="ghost" iconOnly title="Retirer du portail" icon={<EyeOff className="i i-sm" />} />
                            : <ActionButton action={setPublished.bind(null, c.id, true)} iconOnly title="Valider et publier" icon={<Send className="i i-sm" />} disabled={!c.appreciation} />}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
