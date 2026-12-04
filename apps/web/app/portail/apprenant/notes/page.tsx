import { dateCourte, dateLongue, FIL_STEPS } from "@trame/core";
import { Badge, Empty } from "@trame/ui";
import { Award, Check, Download, Scale } from "lucide-react";
import type { Metadata } from "next";
import { getMyLearner } from "@/lib/public/portal-data";
import { requireOrg } from "@/lib/session";
import { NoLearner } from "../_lib/blocks";
import { EVAL_KIND, moyenne, myDocuments, myExamResults, myGrades, myReportCards, note, sur20 } from "../_lib/data";

export const metadata: Metadata = { title: "Notes & résultats" };

const DECISION: Record<string, { label: string; tone: "emeraude" | "rouge" | "mauve" | "neutral" }> = {
  admis: { label: "Admis·e", tone: "emeraude" }, ajourne: { label: "Ajourné·e", tone: "rouge" },
  admis_partiel: { label: "Admis·e partiellement", tone: "mauve" }, absent: { label: "Absent·e", tone: "neutral" },
};

export default async function NotesPage() {
  const ctx = await requireOrg(["apprenant"]);
  const me = await getMyLearner(ctx);
  if (!me) return <><h1 className="h1">Notes & résultats</h1><NoLearner /></>;
  const [grades, cards, exams, docs] = await Promise.all([myGrades(ctx, me), myReportCards(ctx, me), myExamResults(ctx, me), myDocuments(ctx, me)]);
  const avg = moyenne(grades);
  const scored = grades.map(sur20).filter((v): v is number => v != null);
  const best = scored.length ? Math.max(...scored) : null;
  const published = exams.find((x) => x.x.status === "publie" && x.r.decision);
  const pendingExam = exams.find((x) => x.x.status !== "publie");
  const releve = docs.find((d) => d.kind === "releve" && d.learnerId);
  const totalCoef = grades.filter((r) => sur20(r) != null).reduce((s, r) => s + (Number(r.e.coefficient) || 1), 0);

  return (
    <>
      <div className="page-h">
        <div className="col g4"><span className="eyebrow">{me.formation?.title ?? "Votre formation"}</span><h1 className="h1">Notes & résultats</h1></div>
        {published?.x.publishedAt ? <span className="small muted">Résultats publiés le {dateCourte(published.x.publishedAt)} après délibération du jury</span> : null}
      </div>

      {published ? (
        <section className="card card-ink" style={{ padding: 28, gap: 20 }} aria-label="Résultat de l'examen">
          <div className="row between wrap g16">
            <div className="col g8">
              <span className="badge" style={{ background: "#fff", color: "#0A0A0B", alignSelf: "flex-start" }}>
                {published.r.decision === "admis" ? <Check className="i i-sm" aria-hidden="true" /> : null}{DECISION[published.r.decision!]?.label ?? published.r.decision}
              </span>
              <h2 className="display" style={{ fontSize: "clamp(26px, 3.4vw, 40px)", lineHeight: 1.08, fontWeight: 600 }}>
                {published.r.decision === "admis" ? `Félicitations ${me.learner.firstName}, vous êtes diplômé·e.` : `${me.learner.firstName}, voici vos résultats.`}
              </h2>
              <p style={{ opacity: 0.75 }}>{published.x.title} · jury du {dateLongue(published.x.date)}{published.r.mention ? ` · mention ${published.r.mention}` : ""}</p>
            </div>
            <div className="col g4" style={{ textAlign: "right" }}>
              <span className="xs" style={{ opacity: 0.6 }}>Moyenne</span>
              <span className="display num" style={{ fontSize: 64, lineHeight: 1, fontWeight: 600 }}>{note(Number(published.r.average), 2)}</span>
            </div>
          </div>
          {published.r.decision === "admis" ? (
            <div className="fil" style={{ ["--line" as string]: "#3F3F46", ["--bg" as string]: "#0A0A0B", ["--ink" as string]: "#FFFFFF", ["--on-ink" as string]: "#0A0A0B", ["--text-2" as string]: "#E4E4E7" }}>
              {FIL_STEPS.map((s) => (
                <div key={s.key} className="fil-step done" style={{ minWidth: 60 }}><span className="fil-node"><Check className="i" aria-hidden="true" /></span><span className="fil-label" style={{ fontSize: 11 }}>{s.short}</span></div>
              ))}
            </div>
          ) : null}
        </section>
      ) : pendingExam ? (
        <div className="alert alert-mauve" role="status">
          <Scale className="i" aria-hidden="true" />
          <div className="col g2"><span className="alert-t">{pendingExam.x.title}</span><span className="small">Jury prévu le {dateLongue(pendingExam.x.date)}. Vos résultats seront publiés ici après délibération.</span></div>
        </div>
      ) : null}

      <div className="grid cols-auto-s">
        <div className="card kpi"><span className="kpi-label"><Award className="i i-sm" aria-hidden="true" />Moyenne générale</span><span className={avg != null && avg < 10 ? "kpi-value c-rouge" : "kpi-value"}>{note(avg, 2)}</span><span className="kpi-foot">pondérée par les coefficients · sur 20</span></div>
        <div className="card kpi"><span className="kpi-label">Évaluations notées</span><span className="kpi-value">{scored.length}</span><span className="kpi-foot">sur {grades.length} évaluation{grades.length > 1 ? "s" : ""}</span></div>
        <div className="card kpi"><span className="kpi-label">Meilleure note</span><span className="kpi-value">{note(best)}</span><span className="kpi-foot">sur 20</span></div>
      </div>

      <div className="split-2-1">
        <section className="card card-flush" aria-labelledby="releve">
          <div className="card-h" style={{ padding: "18px 20px" }}>
            <h2 className="h3" id="releve">Relevé de notes</h2>
            {releve ? <a className="btn btn-sm" href={`/portail/documents/${releve.id}`}><Download className="i i-sm" aria-hidden="true" />Relevé officiel (PDF)</a> : null}
          </div>
          {grades.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Évaluation</th><th>Type</th><th className="r">Coef.</th><th className="r">Note / 20</th><th>Date</th></tr></thead>
                <tbody>
                  {grades.map((r) => {
                    const v = sur20(r);
                    return (
                      <tr key={r.g.id}>
                        <td style={{ whiteSpace: "normal", minWidth: 220 }}>
                          <div className="col"><span className="strong">{r.e.block ? `${r.e.block} · ` : ""}{r.e.title}</span>{r.g.comment ? <span className="xs muted">{r.g.comment}</span> : null}</div>
                        </td>
                        <td><span className="badge badge-outline">{EVAL_KIND[r.e.kind] ?? r.e.kind}</span></td>
                        <td className="r num">{note(Number(r.e.coefficient), 2)}</td>
                        <td className={v != null && v < 10 ? "r num strong c-rouge" : "r num strong"}>{r.g.absent ? "Abs." : note(v, 2)}</td>
                        <td className="small muted">{dateCourte(r.e.date)}</td>
                      </tr>
                    );
                  })}
                  <tr><td className="strong">Moyenne</td><td /><td className="r num strong">{note(totalCoef, 2)}</td><td className="r num strong">{note(avg, 2)}</td><td /></tr>
                </tbody>
              </table>
            </div>
          ) : <div style={{ padding: 20 }}><Empty icon={Award} title="Pas encore de note">Vos notes apparaîtront ici dès que vos formateurs les auront saisies.</Empty></div>}
          <div className="row between wrap g8" style={{ padding: "14px 20px", borderTop: "1px solid var(--line)", background: "var(--bg-2)" }}>
            <span className="xs muted">Une note vous semble erronée ? Signalez-le à votre formateur via la messagerie.</span>
            <a className="xs" href="/portail/apprenant/messages">Écrire à l'équipe pédagogique</a>
          </div>
        </section>

        <div className="col g16">
          <section className="card" aria-labelledby="bulletins">
            <h2 className="h3" id="bulletins">Mes bulletins</h2>
            {cards.length ? (
              <div className="list">
                {cards.map((c) => (
                  <div key={c.id} className="list-item" style={{ alignItems: "flex-start" }}>
                    <div className="col g4 grow">
                      <div className="row between g8"><span className="small strong">{c.period}</span><span className="small num strong">{note(c.average == null ? null : Number(c.average), 2)} / 20</span></div>
                      {c.appreciation ? <span className="small muted">« {c.appreciation} »</span> : null}
                      <span className="xs faint">Publié le {dateCourte(c.publishedAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="small muted">Aucun bulletin publié pour l'instant. Il apparaîtra ici après le conseil de fin de semestre.</p>}
          </section>

          {published?.r.blocks?.length ? (
            <section className="card" aria-labelledby="blocs">
              <h2 className="h3" id="blocs">Blocs de compétences</h2>
              <div className="list">
                {published.r.blocks.map((b) => (
                  <div key={b.block} className="list-item">
                    <span className="small grow">{b.block}</span>
                    <span className="small num strong">{note(b.score)} / 20</span>
                    <Badge tone={b.validated ? "emeraude" : "rouge"}>{b.validated ? "Validé" : "Non validé"}</Badge>
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
