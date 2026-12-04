import { dateCourte, fullName, heure, nombre, pourcent } from "@trame/core";
import {
  and, asc, attendance, course, db, eq, evaluation, formation, grade, gte, inArray, learner, site, trainingSession,
} from "@trame/db";
import { Avatar, Badge, Card, Empty } from "@trame/ui";
import { Users } from "lucide-react";
import type { Metadata } from "next";
import { requireOrg } from "@/lib/session";
import { fromYmd } from "@/lib/public/time";
import { IN_TRAINING, trainerSessionIds } from "../_lib/data";

export const metadata: Metadata = { title: "Mes groupes" };

export default async function GroupesPage() {
  const ctx = await requireOrg(["formateur"]);
  const ids = await trainerSessionIds(ctx);
  const head = (
    <div className="page-h">
      <div className="col g4"><span className="eyebrow">Sessions où vous intervenez</span><h1 className="h1">Mes groupes</h1></div>
    </div>
  );
  if (!ids.length) return <>{head}<Empty icon={Users} title="Aucun groupe">Vous n'intervenez encore dans aucune session.</Empty></>;

  const now = new Date();
  const [sessions, learners, nextCourses, evs, att] = await Promise.all([
    db.select({ s: trainingSession, f: formation, site }).from(trainingSession)
      .leftJoin(formation, eq(formation.id, trainingSession.formationId))
      .leftJoin(site, eq(site.id, trainingSession.siteId))
      .where(and(eq(trainingSession.organizationId, ctx.org.id), inArray(trainingSession.id, ids)))
      .orderBy(asc(trainingSession.name)),
    db.select().from(learner)
      .where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.sessionId, ids), inArray(learner.filStep, IN_TRAINING)))
      .orderBy(asc(learner.lastName), asc(learner.firstName)),
    db.select({ sessionId: course.sessionId, startsAt: course.startsAt, title: course.title }).from(course)
      .where(and(eq(course.organizationId, ctx.org.id), inArray(course.sessionId, ids), eq(course.trainerUserId, ctx.user.id), gte(course.startsAt, now)))
      .orderBy(asc(course.startsAt)),
    db.select({ id: evaluation.id, sessionId: evaluation.sessionId, coefficient: evaluation.coefficient, outOf: evaluation.outOf }).from(evaluation)
      .where(and(eq(evaluation.organizationId, ctx.org.id), inArray(evaluation.sessionId, ids))),
    db.select({ learnerId: attendance.learnerId, status: attendance.status }).from(attendance)
      .innerJoin(course, eq(course.id, attendance.courseId))
      .where(and(eq(attendance.organizationId, ctx.org.id), inArray(course.sessionId, ids))),
  ]);
  const grades = evs.length
    ? await db.select({ evaluationId: grade.evaluationId, learnerId: grade.learnerId, score: grade.score }).from(grade)
      .where(and(eq(grade.organizationId, ctx.org.id), inArray(grade.evaluationId, evs.map((e) => e.id))))
    : [];
  const evById = new Map(evs.map((e) => [e.id, e]));

  /** Moyenne pondérée sur 20 d'un apprenant. */
  const average = (learnerId: string): number | null => {
    let sum = 0, w = 0;
    for (const g of grades) {
      if (g.learnerId !== learnerId || g.score == null) continue;
      const e = evById.get(g.evaluationId);
      if (!e) continue;
      const c = Number(e.coefficient) || 1;
      sum += (Number(g.score) / e.outOf) * 20 * c; w += c;
    }
    return w ? sum / w : null;
  };
  const rate = (learnerId: string): number | null => {
    const mine = att.filter((a) => a.learnerId === learnerId);
    return mine.length ? mine.filter((a) => a.status !== "absent").length / mine.length : null;
  };

  return (
    <>
      {head}
      <div className="col g16">
        {sessions.map(({ s, f, site: si }) => {
          const ls = learners.filter((l) => l.sessionId === s.id);
          const next = nextCourses.find((c) => c.sessionId === s.id);
          const avgs = ls.map((l) => average(l.id)).filter((x): x is number => x != null);
          const groupAvg = avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null;
          return (
            <Card key={s.id} flush>
              <div className="card-h" style={{ padding: "18px 20px" }}>
                <div className="col g2">
                  <h2 className="h3">{s.name}</h2>
                  <span className="xs muted">{f?.title ?? "Formation"} · {si?.city ?? "Site"} · du {dateCourte(fromYmd(s.startDate))} au {dateCourte(fromYmd(s.endDate))}</span>
                </div>
                <div className="row g8 wrap">
                  <Badge tone="outline">{ls.length} apprenant{ls.length > 1 ? "s" : ""} / {s.capacity}</Badge>
                  {groupAvg != null ? <Badge tone="ink">Moyenne {nombre(groupAvg, 1)} / 20</Badge> : null}
                  {next ? <Badge tone="roi">Prochain cours : {dateCourte(next.startsAt)} {heure(next.startsAt)}</Badge> : <Badge>Pas de cours planifié</Badge>}
                </div>
              </div>
              {ls.length ? (
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>Apprenant</th><th>Étape</th><th className="r">Moyenne / 20</th><th>Assiduité</th></tr></thead>
                    <tbody>
                      {ls.map((l) => {
                        const a = average(l.id), r = rate(l.id);
                        return (
                          <tr key={l.id}>
                            <td><div className="row g10"><Avatar name={fullName(l)} /><div className="col"><span className="strong">{fullName(l)}</span>{l.filAlert ? <span className="xs c-rouge">{l.filAlertReason ?? "Vigilance"}</span> : null}</div></div></td>
                            <td><Badge tone={l.filStep === "examen" ? "mauve" : "outline"}>{l.filStep === "examen" ? "Examen" : "Formation"}</Badge></td>
                            <td className={`r num strong${a != null && a < 10 ? " c-rouge" : ""}`}>{a != null ? nombre(a, 2) : "—"}</td>
                            <td>{r != null ? (
                              <div className="row g8">
                                <span className={`progress${r < 0.9 ? " rouge" : " emeraude"}`} style={{ width: 70 }}><span style={{ width: `${Math.round(r * 100)}%` }} /></span>
                                <span className="small num">{pourcent(r)}</span>
                              </div>
                            ) : <span className="small muted">—</span>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : <div className="p20"><Empty icon={Users} title="Aucun apprenant en formation dans ce groupe" /></div>}
            </Card>
          );
        })}
      </div>
    </>
  );
}
