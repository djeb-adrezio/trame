import { fullName, isStaff, nombre } from "@trame/core";
import { and, asc, count, course, db, desc, document, eq, evaluation, examResult, examSession, grade, inArray, isNotNull, learner, reportCard, trainingSession } from "@trame/db";
import { z } from "zod";
import { apiContext, requireLearner } from "@/lib/api/context";
import { ACTIVE_STEPS } from "@/lib/api/courses";
import { ApiError, forbidden, handle, notFound, ok, readJson, readQuery } from "@/lib/api/http";
import { notify } from "@/lib/api/notify";
import { num, round1 } from "@/lib/api/people";
import type { LearnerGradesResponse, TrainerEvaluation, TrainerGradesResponse } from "@/lib/api/types";
import type { OrgContext } from "@/lib/session";

const Query = z.object({ evaluationId: z.string().min(1).max(64).optional() });

/**
 * GET /api/v1/grades — apprenant : moyennes, notes récentes, examens et relevés.
 * GET /api/v1/grades?evaluationId=… — formateur / équipe : évaluations et saisie.
 */
export const GET = handle(async (req) => {
  const ctx = await apiContext();
  const { evaluationId } = readQuery(req, Query);
  if (ctx.role === "apprenant") return ok(await learnerGrades(ctx));
  if (ctx.role === "formateur" || isStaff(ctx.role)) return ok(await trainerGrades(ctx, evaluationId));
  throw forbidden("Les notes ne sont pas accessibles avec votre rôle.");
});

async function learnerGrades(ctx: OrgContext): Promise<LearnerGradesResponse> {
  const l = await requireLearner(ctx);
  const rows = await db
    .select({ g: grade, e: evaluation })
    .from(grade)
    .innerJoin(evaluation, eq(evaluation.id, grade.evaluationId))
    .where(and(eq(grade.organizationId, ctx.org.id), eq(grade.learnerId, l.id)))
    .orderBy(desc(evaluation.date));

  // Moyenne pondérée (notes ramenées sur 20).
  let sum = 0;
  let coefs = 0;
  const byBlock = new Map<string, { sum: number; coefs: number }>();
  for (const r of rows) {
    const s = num(r.g.score);
    if (s == null || r.g.absent) continue;
    const coef = num(r.e.coefficient) ?? 1;
    const on20 = (s / (r.e.outOf || 20)) * 20;
    sum += on20 * coef;
    coefs += coef;
    const key = r.e.block ?? "Autres évaluations";
    const b = byBlock.get(key) ?? { sum: 0, coefs: 0 };
    b.sum += on20 * coef;
    b.coefs += coef;
    byBlock.set(key, b);
  }

  const cards = await db
    .select()
    .from(reportCard)
    .where(and(eq(reportCard.organizationId, ctx.org.id), eq(reportCard.learnerId, l.id)))
    .orderBy(desc(reportCard.createdAt))
    .limit(2);

  const exams = await db
    .select({ r: examResult, s: examSession })
    .from(examResult)
    .innerJoin(examSession, eq(examSession.id, examResult.examSessionId))
    .where(and(eq(examResult.organizationId, ctx.org.id), eq(examResult.learnerId, l.id)))
    .orderBy(desc(examSession.date));

  const docs = await db
    .select({ id: document.id, title: document.title, kind: document.kind, createdAt: document.createdAt })
    .from(document)
    .where(and(eq(document.organizationId, ctx.org.id), eq(document.learnerId, l.id), inArray(document.kind, ["releve", "attestation", "certificat_realisation", "pv"])))
    .orderBy(desc(document.createdAt));

  return {
    kind: "apprenant",
    average: coefs ? round1(sum / coefs) : null,
    previousAverage: round1(num(cards[1]?.average)),
    period: cards[0]?.period ?? null,
    appreciation: cards[0]?.publishedAt ? cards[0].appreciation : null,
    blocks: [...byBlock.entries()].sort(([a], [b]) => a.localeCompare(b, "fr")).map(([block, v]) => ({ block, average: round1(v.sum / v.coefs) })),
    recent: rows.map((r) => ({
      id: r.g.id,
      title: r.e.title,
      block: r.e.block,
      date: r.e.date,
      score: num(r.g.score),
      absent: r.g.absent,
      outOf: r.e.outOf,
      coefficient: num(r.e.coefficient) ?? 1,
      comment: r.g.comment,
    })),
    // Seuls les résultats délibérés sont communiqués à l'apprenant.
    exams: exams
      .filter((x) => x.s.status !== "preparation")
      .map((x) => ({
        id: x.r.id,
        title: x.s.title,
        date: x.s.date,
        status: x.s.status,
        average: x.s.status === "publie" ? num(x.r.average) : null,
        decision: x.s.status === "publie" ? x.r.decision : null,
        mention: x.s.status === "publie" ? x.r.mention : null,
        blocks: x.s.status === "publie" ? (x.r.blocks ?? []) : [],
      })),
    documents: docs.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() })),
  };
}

/** Promotions où le formateur intervient (l'équipe voit toutes les promotions de l'espace). */
async function sessionsFor(ctx: OrgContext): Promise<string[] | null> {
  if (isStaff(ctx.role)) return null;
  const rows = await db
    .selectDistinct({ sessionId: course.sessionId })
    .from(course)
    .where(and(eq(course.organizationId, ctx.org.id), eq(course.trainerUserId, ctx.user.id)));
  return rows.map((r) => r.sessionId);
}

async function trainerGrades(ctx: OrgContext, evaluationId?: string): Promise<TrainerGradesResponse> {
  const sessionIds = await sessionsFor(ctx);
  if (sessionIds && !sessionIds.length) return { kind: "formateur", evaluations: [], evaluation: null, rows: [] };

  const evs = await db
    .select({ e: evaluation, sessionName: trainingSession.name })
    .from(evaluation)
    .innerJoin(trainingSession, eq(trainingSession.id, evaluation.sessionId))
    .where(and(eq(evaluation.organizationId, ctx.org.id), sessionIds ? inArray(evaluation.sessionId, sessionIds) : undefined))
    .orderBy(desc(evaluation.date))
    .limit(60);

  const ids = evs.map((x) => x.e.id);
  const sIds = [...new Set(evs.map((x) => x.e.sessionId))];
  const graded = ids.length
    ? await db.select({ evaluationId: grade.evaluationId, n: count() }).from(grade).where(and(eq(grade.organizationId, ctx.org.id), inArray(grade.evaluationId, ids), isNotNull(grade.score))).groupBy(grade.evaluationId)
    : [];
  const totals = sIds.length
    ? await db.select({ sessionId: learner.sessionId, n: count() }).from(learner).where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.sessionId, sIds), inArray(learner.filStep, ACTIVE_STEPS))).groupBy(learner.sessionId)
    : [];

  const evaluations: TrainerEvaluation[] = evs.map((x) => ({
    id: x.e.id,
    title: x.e.title,
    block: x.e.block,
    kind: x.e.kind,
    coefficient: num(x.e.coefficient) ?? 1,
    outOf: x.e.outOf,
    date: x.e.date,
    sessionName: x.sessionName,
    graded: graded.find((g) => g.evaluationId === x.e.id)?.n ?? 0,
    total: totals.find((t) => t.sessionId === x.e.sessionId)?.n ?? 0,
  }));

  const current = evaluationId ? evaluations.find((e) => e.id === evaluationId) : evaluations[0];
  if (evaluationId && !current) throw notFound("Évaluation");
  if (!current) return { kind: "formateur", evaluations, evaluation: null, rows: [] };

  const ev = evs.find((x) => x.e.id === current.id)!.e;
  const people = await db
    .select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName })
    .from(learner)
    .where(and(eq(learner.organizationId, ctx.org.id), eq(learner.sessionId, ev.sessionId), inArray(learner.filStep, ACTIVE_STEPS)))
    .orderBy(asc(learner.lastName), asc(learner.firstName));
  const gs = await db.select().from(grade).where(and(eq(grade.organizationId, ctx.org.id), eq(grade.evaluationId, ev.id)));

  return {
    kind: "formateur",
    evaluations,
    evaluation: current,
    rows: people.map((p) => {
      const g = gs.find((x) => x.learnerId === p.id);
      return { learnerId: p.id, name: fullName(p), score: num(g?.score), absent: g?.absent ?? false, comment: g?.comment ?? null };
    }),
  };
}

const Body = z.object({
  evaluationId: z.string().min(1, "Évaluation non précisée").max(64),
  grades: z
    .array(z.object({
      learnerId: z.string().min(1).max(64),
      score: z.number({ message: "Note invalide" }).min(0, "Une note ne peut pas être négative").nullable(),
      absent: z.boolean().default(false),
      comment: z.string().trim().max(500).nullable().optional(),
    }))
    .min(1, "Aucune note à enregistrer")
    .max(300),
  notify: z.boolean().default(true),
});

/** POST /api/v1/grades — saisie (ou correction) des notes d'une évaluation par le formateur. */
export const POST = handle(async (req) => {
  const ctx = await apiContext(["formateur", "owner", "direction", "pedagogie"]);
  const body = await readJson(req, Body);

  const [ev] = await db.select().from(evaluation).where(and(eq(evaluation.id, body.evaluationId), eq(evaluation.organizationId, ctx.org.id))).limit(1);
  if (!ev) throw notFound("Évaluation");
  const sessionIds = await sessionsFor(ctx);
  if (sessionIds && !sessionIds.includes(ev.sessionId)) throw forbidden("Vous n'intervenez pas dans cette promotion.");

  const people = await db
    .select({ id: learner.id, userId: learner.userId })
    .from(learner)
    .where(and(eq(learner.organizationId, ctx.org.id), eq(learner.sessionId, ev.sessionId)));
  const allowed = new Map(people.map((p) => [p.id, p]));

  const rejected: { learnerId: string; reason: string }[] = [];
  const changed: string[] = [];
  for (const g of body.grades) {
    if (!allowed.has(g.learnerId)) {
      rejected.push({ learnerId: g.learnerId, reason: "Apprenant hors de cette promotion." });
      continue;
    }
    if (g.score != null && (g.score > ev.outOf || Math.round(g.score * 4) !== g.score * 4)) {
      throw new ApiError(422, `Note invalide : elle doit être comprise entre 0 et ${ev.outOf}, au quart de point près.`);
    }
    const set = { score: g.absent || g.score == null ? null : String(g.score), absent: g.absent, ...(g.comment !== undefined ? { comment: g.comment } : {}) };
    await db
      .insert(grade)
      .values({ organizationId: ctx.org.id, evaluationId: ev.id, learnerId: g.learnerId, ...set })
      .onConflictDoUpdate({ target: [grade.evaluationId, grade.learnerId], set });
    if (!g.absent && g.score != null) changed.push(g.learnerId);
  }

  let notified = 0;
  if (body.notify && changed.length) {
    const scores = new Map(body.grades.map((g) => [g.learnerId, g.score]));
    notified = await notify(
      ctx.org.id,
      changed.map((id) => ({
        userId: allowed.get(id)?.userId,
        kind: "info" as const,
        title: "Nouvelle note publiée",
        body: `${ev.title} : ${nombre(scores.get(id) ?? 0, 1).replace(/,0$/, "")} / ${ev.outOf}`,
        href: "/notes",
      })),
    );
  }
  return ok({ ok: true, saved: body.grades.length - rejected.length, rejected, notified });
});
