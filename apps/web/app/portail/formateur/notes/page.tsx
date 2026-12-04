import { dateCourte, nombre } from "@trame/core";
import { and, db, eq, formation, inArray, trainingSession } from "@trame/db";
import { Badge, Card, Empty } from "@trame/ui";
import { Award } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireOrg } from "@/lib/session";
import { fromYmd, reunionYmd } from "@/lib/public/time";
import { EVAL_KINDS, trainerEvaluations, trainerSessionIds } from "../_lib/data";
import { NewEvaluationForm } from "../_lib/forms";

export const metadata: Metadata = { title: "Saisie des notes" };

export default async function NotesPage() {
  const ctx = await requireOrg(["formateur"]);
  const [evs, ids] = await Promise.all([trainerEvaluations(ctx), trainerSessionIds(ctx)]);
  const sessions = ids.length
    ? await db.select({ id: trainingSession.id, name: trainingSession.name, f: formation.title }).from(trainingSession)
      .leftJoin(formation, eq(formation.id, trainingSession.formationId))
      .where(and(eq(trainingSession.organizationId, ctx.org.id), inArray(trainingSession.id, ids)))
    : [];

  return (
    <>
      <div className="page-h">
        <div className="col g4"><span className="eyebrow">Évaluations de vos groupes</span><h1 className="h1">Saisie des notes</h1></div>
      </div>
      <div className="split-2-1">
        <Card flush>
          <div className="card-h" style={{ padding: "18px 20px" }}><h2 className="h3">Évaluations</h2><span className="xs muted">{evs.length}</span></div>
          {evs.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Évaluation</th><th>Groupe</th><th>Date</th><th className="r">Coef.</th><th className="r">Moyenne</th><th>Saisie</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {evs.map((e) => {
                    const complete = e.size > 0 && e.graded >= e.size;
                    return (
                      <tr key={e.e.id}>
                        <td style={{ whiteSpace: "normal", minWidth: 220 }}><span className="strong">{e.e.title}</span><div className="xs muted">{EVAL_KINDS[e.e.kind] ?? e.e.kind}{e.e.block ? ` · ${e.e.block}` : ""}</div></td>
                        <td className="small">{e.s.name}</td>
                        <td className="small">{dateCourte(fromYmd(e.e.date))}</td>
                        <td className="r num">{nombre(Number(e.e.coefficient), 2).replace(/,00$/, "")}</td>
                        <td className="r num">{e.average != null ? `${nombre(e.average, 1)} / ${e.e.outOf}` : "—"}</td>
                        <td>{complete ? <Badge tone="emeraude" dot>Complète</Badge> : <Badge tone={e.graded ? "roi" : "rouge"} dot>{e.graded}/{e.size}</Badge>}</td>
                        <td className="r"><Link className={complete ? "btn btn-sm" : "btn btn-sm btn-primary"} href={`/portail/formateur/notes/${e.e.id}`}>{complete ? "Modifier" : "Saisir"}</Link></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <div className="p20"><Empty icon={Award} title="Aucune évaluation">Créez une évaluation pour l'un de vos groupes pour saisir les notes.</Empty></div>}
        </Card>
        <Card>
          <h2 className="h3">Nouvelle évaluation</h2>
          {sessions.length ? (
            <NewEvaluationForm sessions={sessions.map((s) => ({ id: s.id, label: s.f ? `${s.name} — ${s.f}` : s.name }))} today={reunionYmd()} />
          ) : <p className="small muted">Vous n'intervenez encore dans aucun groupe.</p>}
        </Card>
      </div>
    </>
  );
}
