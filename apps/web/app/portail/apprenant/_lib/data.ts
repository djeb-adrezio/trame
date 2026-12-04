import "server-only";
import {
  and, asc, attendance, course, db, desc, document, eq, evaluation, examResult, examSession, grade, gte, isNotNull, isNull, livretEntry, lt, or, reportCard, room,
} from "@trame/db";
import type { OrgContext } from "@/lib/session";
import type { MyLearner } from "@/lib/public/portal-data";

/** Données du portail apprenant — toujours filtrées par espace ET par la fiche de l'apprenant connecté. */

export async function coursesBetween(ctx: OrgContext, me: MyLearner, start: Date, end: Date) {
  if (!me.learner.sessionId) return [];
  return db
    .select({ c: course, roomName: room.name })
    .from(course)
    .leftJoin(room, eq(room.id, course.roomId))
    .where(and(
      eq(course.organizationId, ctx.org.id), eq(course.sessionId, me.learner.sessionId),
      gte(course.startsAt, start), lt(course.startsAt, end),
    ))
    .orderBy(asc(course.startsAt));
}

export async function nextCourses(ctx: OrgContext, me: MyLearner, limit = 5) {
  if (!me.learner.sessionId) return [];
  return db
    .select({ c: course, roomName: room.name })
    .from(course)
    .leftJoin(room, eq(room.id, course.roomId))
    .where(and(eq(course.organizationId, ctx.org.id), eq(course.sessionId, me.learner.sessionId), gte(course.endsAt, new Date())))
    .orderBy(asc(course.startsAt))
    .limit(limit)
    .then((rows) => rows.filter((r) => r.c.status !== "annulee"));
}

export async function myGrades(ctx: OrgContext, me: MyLearner) {
  return db
    .select({ g: grade, e: evaluation })
    .from(grade)
    .innerJoin(evaluation, eq(evaluation.id, grade.evaluationId))
    .where(and(eq(grade.organizationId, ctx.org.id), eq(grade.learnerId, me.learner.id)))
    .orderBy(desc(evaluation.date));
}
export type GradeRow = Awaited<ReturnType<typeof myGrades>>[number];

/** Note ramenée sur 20. */
export function sur20(r: GradeRow): number | null {
  if (r.g.score == null || r.g.absent) return null;
  return (Number(r.g.score) / (r.e.outOf || 20)) * 20;
}

/** Moyenne pondérée par les coefficients (sur 20). */
export function moyenne(rows: GradeRow[]): number | null {
  let sum = 0, coef = 0;
  for (const r of rows) {
    const v = sur20(r);
    if (v == null) continue;
    const c = Number(r.e.coefficient) || 1;
    sum += v * c; coef += c;
  }
  return coef ? sum / coef : null;
}

export function note(v: number | null | undefined, decimals = 1): string {
  if (v == null || Number.isNaN(v)) return "—";
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: decimals, minimumFractionDigits: 0 }).format(v);
}

export async function myReportCards(ctx: OrgContext, me: MyLearner) {
  return db.select().from(reportCard)
    .where(and(eq(reportCard.organizationId, ctx.org.id), eq(reportCard.learnerId, me.learner.id), isNotNull(reportCard.publishedAt)))
    .orderBy(desc(reportCard.publishedAt));
}

export async function myExamResults(ctx: OrgContext, me: MyLearner) {
  return db.select({ r: examResult, x: examSession }).from(examResult)
    .innerJoin(examSession, eq(examSession.id, examResult.examSessionId))
    .where(and(eq(examResult.organizationId, ctx.org.id), eq(examResult.learnerId, me.learner.id)))
    .orderBy(desc(examSession.date));
}

export async function myAttendance(ctx: OrgContext, me: MyLearner) {
  return db
    .select({ a: attendance, c: course })
    .from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.learnerId, me.learner.id)))
    .orderBy(desc(course.startsAt));
}
export type AttendanceRow = Awaited<ReturnType<typeof myAttendance>>[number];

export function heures(c: { startsAt: Date; endsAt: Date }): number {
  return Math.max(0, (new Date(c.endsAt).getTime() - new Date(c.startsAt).getTime()) / 3_600_000);
}

/** Absence à justifier : absent, sans justificatif en cours ou refusé. */
export function aJustifier(r: AttendanceRow): boolean {
  return r.a.status === "absent" && (r.a.justificationStatus == null || r.a.justificationStatus === "refusee");
}

export function attendanceStats(rows: AttendanceRow[]) {
  let present = 0, retard = 0, absent = 0, excuse = 0, hSuivies = 0, hJustifiees = 0, hAbsence = 0;
  for (const r of rows) {
    const h = heures(r.c);
    if (r.a.status === "present") { present++; hSuivies += h; }
    else if (r.a.status === "retard") { retard++; hSuivies += h; }
    else if (r.a.status === "excuse") { excuse++; hJustifiees += h; }
    else if (r.a.status === "absent") {
      absent++; hAbsence += h;
      if (r.a.justificationStatus === "acceptee") hJustifiees += h;
    }
  }
  const total = present + retard + absent + excuse;
  const taux = total ? (present + retard) / total : null;
  return { present, retard, absent, excuse, total, taux, hSuivies, hJustifiees, hAbsence, aJustifier: rows.filter(aJustifier).length };
}

export async function myLivret(ctx: OrgContext, me: MyLearner) {
  return db.select().from(livretEntry)
    .where(and(eq(livretEntry.organizationId, ctx.org.id), eq(livretEntry.learnerId, me.learner.id)))
    .orderBy(desc(livretEntry.createdAt));
}

export async function myDocuments(ctx: OrgContext, me: MyLearner) {
  return db.select({
    id: document.id, kind: document.kind, title: document.title, status: document.status, signedAt: document.signedAt,
    createdAt: document.createdAt, learnerId: document.learnerId,
  }).from(document)
    .where(and(eq(document.organizationId, ctx.org.id), or(eq(document.learnerId, me.learner.id), isNull(document.learnerId))))
    .orderBy(desc(document.createdAt));
}

export const DOC_KIND: Record<string, string> = {
  convention: "Convention", convocation: "Convocation", attestation: "Attestation", certificat_realisation: "Certificat de réalisation",
  cerfa: "Contrat", livret: "Livret", justificatif: "Justificatif", pv: "Procès-verbal", releve: "Relevé de notes", reglement: "Règlement", programme: "Programme",
};

export const EVAL_KIND: Record<string, string> = { controle: "Contrôle", ccf: "CCF", examen_blanc: "Examen blanc", entreprise: "En entreprise" };

export const ATT_LABEL: Record<string, { label: string; tone: "emeraude" | "mauve" | "rouge" | "neutral" }> = {
  present: { label: "Présent", tone: "emeraude" }, retard: { label: "En retard", tone: "mauve" },
  absent: { label: "Absent", tone: "rouge" }, excuse: { label: "Excusé", tone: "neutral" },
};

export const JUSTIF_LABEL: Record<string, { label: string; tone: "roi" | "emeraude" | "rouge" }> = {
  en_attente: { label: "Justificatif en cours d'examen", tone: "roi" },
  acceptee: { label: "Justificatif accepté", tone: "emeraude" },
  refusee: { label: "Justificatif refusé", tone: "rouge" },
};
