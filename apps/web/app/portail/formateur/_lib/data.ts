import "server-only";
import {
  and, asc, attendance, course, db, desc, eq, evaluation, formation, grade, gte, inArray, learner, lt, room, trainingSession,
} from "@trame/db";
import type { Tone } from "@trame/ui";
import { cache } from "react";
import type { OrgContext } from "@/lib/session";
import { dayBounds } from "@/lib/public/time";

/** Étapes du Fil pendant lesquelles un apprenant suit les cours. */
export const IN_TRAINING = ["formation", "examen"];

/** Sessions où le formateur intervient (cours planifiés ou référent). */
export const trainerSessionIds = cache(async (ctx: OrgContext): Promise<string[]> => {
  const [a, b] = await Promise.all([
    db.selectDistinct({ id: course.sessionId }).from(course).where(and(eq(course.organizationId, ctx.org.id), eq(course.trainerUserId, ctx.user.id))),
    db.select({ id: trainingSession.id }).from(trainingSession).where(and(eq(trainingSession.organizationId, ctx.org.id), eq(trainingSession.referentUserId, ctx.user.id))),
  ]);
  return [...new Set([...a, ...b].map((r) => r.id))];
});

/** Cours du formateur entre deux dates. */
export async function trainerCourses(ctx: OrgContext, start: Date, end: Date) {
  return db
    .select({ c: course, s: trainingSession, f: formation, room })
    .from(course)
    .innerJoin(trainingSession, eq(trainingSession.id, course.sessionId))
    .leftJoin(formation, eq(formation.id, trainingSession.formationId))
    .leftJoin(room, eq(room.id, course.roomId))
    .where(and(eq(course.organizationId, ctx.org.id), eq(course.trainerUserId, ctx.user.id), gte(course.startsAt, start), lt(course.startsAt, end)))
    .orderBy(asc(course.startsAt));
}
export type TrainerCourse = Awaited<ReturnType<typeof trainerCourses>>[number];

/** Un cours du formateur connecté (ou null s'il ne lui appartient pas). */
export async function ownCourse(ctx: OrgContext, courseId: string) {
  const rows = await db
    .select({ c: course, s: trainingSession, f: formation, room })
    .from(course)
    .innerJoin(trainingSession, eq(trainingSession.id, course.sessionId))
    .leftJoin(formation, eq(formation.id, trainingSession.formationId))
    .leftJoin(room, eq(room.id, course.roomId))
    .where(and(eq(course.id, courseId), eq(course.organizationId, ctx.org.id), eq(course.trainerUserId, ctx.user.id)))
    .limit(1);
  return rows[0] ?? null;
}

/** Apprenants d'une session qui suivent les cours. */
export async function rosterFor(orgId: string, sessionId: string) {
  return db.select().from(learner)
    .where(and(eq(learner.organizationId, orgId), eq(learner.sessionId, sessionId), inArray(learner.filStep, IN_TRAINING)))
    .orderBy(asc(learner.lastName), asc(learner.firstName));
}

/** Nombre de lignes d'émargement par cours. */
export async function attendanceCounts(orgId: string, courseIds: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (!courseIds.length) return m;
  const rows = await db.select({ courseId: attendance.courseId }).from(attendance)
    .where(and(eq(attendance.organizationId, orgId), inArray(attendance.courseId, courseIds)));
  for (const r of rows) m.set(r.courseId, (m.get(r.courseId) ?? 0) + 1);
  return m;
}

/** Effectif (en formation) par session. */
export async function rosterSizes(orgId: string, sessionIds: string[]): Promise<Map<string, number>> {
  const m = new Map<string, number>();
  if (!sessionIds.length) return m;
  const rows = await db.select({ sessionId: learner.sessionId }).from(learner)
    .where(and(eq(learner.organizationId, orgId), inArray(learner.sessionId, sessionIds), inArray(learner.filStep, IN_TRAINING)));
  for (const r of rows) if (r.sessionId) m.set(r.sessionId, (m.get(r.sessionId) ?? 0) + 1);
  return m;
}

/** État d'un cours selon l'heure. */
export function courseState(c: { startsAt: Date; endsAt: Date; status: string }, now = new Date()): { key: "annule" | "en_cours" | "a_venir" | "termine"; label: string; tone: Tone } {
  if (c.status === "annulee") return { key: "annule", label: "Annulé", tone: "outline" };
  const s = new Date(c.startsAt).getTime(), e = new Date(c.endsAt).getTime(), n = now.getTime();
  if (n >= s && n < e) return { key: "en_cours", label: "En cours", tone: "mauve" };
  if (n < s) return { key: "a_venir", label: "À venir", tone: "neutral" };
  return { key: "termine", label: "Terminé", tone: "outline" };
}

/** Cours commencés ces 14 derniers jours (ou aujourd'hui) dont l'appel est incomplet. */
export async function coursesToSign(ctx: OrgContext, now = new Date()) {
  const from = new Date(now.getTime() - 14 * 86_400_000);
  const until = dayBounds(now).end;
  const list = (await trainerCourses(ctx, from, until)).filter((r) => r.c.status !== "annulee");
  const [counts, sizes] = await Promise.all([attendanceCounts(ctx.org.id, list.map((r) => r.c.id)), rosterSizes(ctx.org.id, [...new Set(list.map((r) => r.c.sessionId))])]);
  return list.map((r) => ({ ...r, signed: counts.get(r.c.id) ?? 0, size: sizes.get(r.c.sessionId) ?? 0 }));
}

/** Évaluations de ses groupes avec le nombre de notes saisies. */
export async function trainerEvaluations(ctx: OrgContext) {
  const ids = await trainerSessionIds(ctx);
  if (!ids.length) return [];
  const evs = await db.select({ e: evaluation, s: trainingSession, f: formation })
    .from(evaluation)
    .innerJoin(trainingSession, eq(trainingSession.id, evaluation.sessionId))
    .leftJoin(formation, eq(formation.id, trainingSession.formationId))
    .where(and(eq(evaluation.organizationId, ctx.org.id), inArray(evaluation.sessionId, ids)))
    .orderBy(desc(evaluation.date));
  const [grades, sizes] = await Promise.all([
    evs.length ? db.select({ evaluationId: grade.evaluationId, score: grade.score, absent: grade.absent }).from(grade)
      .where(and(eq(grade.organizationId, ctx.org.id), inArray(grade.evaluationId, evs.map((r) => r.e.id)))) : Promise.resolve([]),
    rosterSizes(ctx.org.id, ids),
  ]);
  return evs.map((r) => {
    const g = grades.filter((x) => x.evaluationId === r.e.id);
    const scores = g.filter((x) => x.score != null).map((x) => Number(x.score));
    return {
      ...r, graded: g.length, size: sizes.get(r.e.sessionId) ?? 0,
      average: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
    };
  });
}

/** L'appel est ouvert pour les cours passés et ceux du jour (heure de La Réunion). */
export function rollOpen(c: { startsAt: Date; status: string }, now = new Date()): boolean {
  return c.status !== "annulee" && new Date(c.startsAt).getTime() < dayBounds(now).end.getTime();
}

export const MODE_LABEL: Record<string, string> = { presentiel: "Présentiel", distanciel: "Distanciel", entreprise: "En entreprise" };
export const EVAL_KINDS: Record<string, string> = { controle: "Contrôle", ccf: "CCF", examen_blanc: "Examen blanc", entreprise: "Évaluation en entreprise" };
