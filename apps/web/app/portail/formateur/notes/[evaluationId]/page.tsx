import { dateCourte, fullName, nombre } from "@trame/core";
import { and, db, eq, evaluation, formation, grade, trainingSession } from "@trame/db";
import { Badge, Card, Empty } from "@trame/ui";
import { ChevronLeft, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrg } from "@/lib/session";
import { fromYmd } from "@/lib/public/time";
import { EVAL_KINDS, rosterFor, trainerSessionIds } from "../../_lib/data";
import { GradesForm } from "../../_lib/forms";

export const metadata: Metadata = { title: "Notes de l'évaluation" };

export default async function GradeEntryPage({ params }: { params: Promise<{ evaluationId: string }> }) {
  const ctx = await requireOrg(["formateur"]);
  const { evaluationId } = await params;
  const [row] = await db.select({ e: evaluation, s: trainingSession, f: formation }).from(evaluation)
    .innerJoin(trainingSession, eq(trainingSession.id, evaluation.sessionId))
    .leftJoin(formation, eq(formation.id, trainingSession.formationId))
    .where(and(eq(evaluation.id, evaluationId), eq(evaluation.organizationId, ctx.org.id))).limit(1);
  const ids = await trainerSessionIds(ctx);
  if (!row || !ids.includes(row.e.sessionId)) notFound();
  const [roster, grades] = await Promise.all([
    rosterFor(ctx.org.id, row.e.sessionId),
    db.select().from(grade).where(and(eq(grade.organizationId, ctx.org.id), eq(grade.evaluationId, row.e.id))),
  ]);
  const g = new Map(grades.map((x) => [x.learnerId, x]));
  const scores = grades.filter((x) => x.score != null).map((x) => Number(x.score));
  const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;

  return (
    <>
      <Link className="small row g4" href="/portail/formateur/notes" style={{ alignSelf: "flex-start" }}><ChevronLeft className="i i-sm" aria-hidden="true" />Toutes les évaluations</Link>
      <div className="page-h">
        <div className="col g4">
          <span className="eyebrow">{row.s.name}{row.f ? ` · ${row.f.title}` : ""}</span>
          <h1 className="h1">{row.e.title}</h1>
        </div>
        <div className="row g8 wrap">
          <Badge tone="outline">{EVAL_KINDS[row.e.kind] ?? row.e.kind}</Badge>
          <Badge tone="outline">Coef. {nombre(Number(row.e.coefficient), 2).replace(/,00$/, "")}</Badge>
          <Badge tone="outline">{dateCourte(fromYmd(row.e.date))}</Badge>
          {avg != null ? <Badge tone="ink">Moyenne {nombre(avg, 2)} / {row.e.outOf}</Badge> : null}
        </div>
      </div>
      <Card flush>
        <div className="card-h" style={{ padding: "18px 20px" }}>
          <h2 className="h3">Notes du groupe</h2>
          <span className="xs muted">{scores.length} note{scores.length > 1 ? "s" : ""} saisie{scores.length > 1 ? "s" : ""} sur {roster.length}</span>
        </div>
        {roster.length ? (
          <GradesForm evaluationId={row.e.id} outOf={row.e.outOf} rows={roster.map((l) => {
            const x = g.get(l.id);
            return { id: l.id, name: fullName(l), score: x?.score != null ? String(Number(x.score)).replace(".", ",") : "", absent: x?.absent ?? false, comment: x?.comment ?? "" };
          })} />
        ) : <div className="p20"><Empty icon={Users} title="Aucun apprenant en formation dans ce groupe" /></div>}
      </Card>
    </>
  );
}
