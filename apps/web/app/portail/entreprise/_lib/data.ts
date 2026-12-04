import "server-only";
import {
  and, attendance, contract, course, db, desc, document, eq, gte, inArray, invoice, isNull, learner, livretEntry, lt, ne, or,
} from "@trame/db";
import type { OrgContext } from "@/lib/session";
import { getMyApprentices, getMyTutors } from "@/lib/public/portal-data";
import { dayBounds } from "@/lib/public/time";

/** Préfixe des entrées de livret créées par l'évaluation en entreprise. */
export const EVAL_PREFIX = "Évaluation en entreprise";

/** Tuteurs du compte, apprentis suivis et identifiants utiles. */
export async function loadTutorSpace(ctx: OrgContext) {
  const [tutors, apprentices] = await Promise.all([getMyTutors(ctx), getMyApprentices(ctx)]);
  return {
    tutors,
    apprentices,
    learnerIds: apprentices.map((a) => a.l.id),
    companyNames: [...new Set(tutors.map((t) => t.c.name))],
  };
}

export type AttendanceStat = { total: number; present: number; retard: number; absent: number; excuse: number; unjustified: number; rate: number | null };

/** Statistiques d'assiduité par apprenant (cours émargés). */
export async function attendanceStats(orgId: string, learnerIds: string[]): Promise<Map<string, AttendanceStat>> {
  const out = new Map<string, AttendanceStat>();
  if (!learnerIds.length) return out;
  const rows = await db.select({ learnerId: attendance.learnerId, status: attendance.status, js: attendance.justificationStatus })
    .from(attendance)
    .where(and(eq(attendance.organizationId, orgId), inArray(attendance.learnerId, learnerIds)));
  for (const id of learnerIds) out.set(id, { total: 0, present: 0, retard: 0, absent: 0, excuse: 0, unjustified: 0, rate: null });
  for (const r of rows) {
    const s = out.get(r.learnerId)!;
    s.total++;
    if (r.status === "present") s.present++;
    else if (r.status === "retard") s.retard++;
    else if (r.status === "absent") { s.absent++; if (r.js !== "acceptee") s.unjustified++; }
    else if (r.status === "excuse") s.excuse++;
  }
  for (const s of out.values()) s.rate = s.total ? (s.total - s.absent) / s.total : null;
  return out;
}

/** Sessions ayant cours aujourd'hui (l'apprenti est alors au CFA). */
export async function sessionsWithCourseToday(orgId: string, sessionIds: string[]): Promise<Set<string>> {
  if (!sessionIds.length) return new Set();
  const { start, end } = dayBounds();
  const rows = await db.select({ sessionId: course.sessionId }).from(course).where(and(
    eq(course.organizationId, orgId), inArray(course.sessionId, sessionIds), gte(course.startsAt, start), lt(course.startsAt, end), ne(course.status, "annulee"),
  ));
  return new Set(rows.map((r) => r.sessionId));
}

/** Entrées de livret à signer par le tuteur (hors évaluations). */
export async function pendingLivrets(orgId: string, learnerIds: string[]) {
  if (!learnerIds.length) return [];
  const rows = await db.select({ e: livretEntry, firstName: learner.firstName, lastName: learner.lastName })
    .from(livretEntry)
    .innerJoin(learner, eq(learner.id, livretEntry.learnerId))
    .where(and(eq(livretEntry.organizationId, orgId), inArray(livretEntry.learnerId, learnerIds), isNull(livretEntry.tutorSignedAt)))
    .orderBy(livretEntry.createdAt);
  return rows.filter((r) => !r.e.period.startsWith(EVAL_PREFIX));
}

/** Entrées de livret déjà signées (ou évaluations), les plus récentes d'abord. */
export async function signedLivrets(orgId: string, learnerIds: string[]) {
  if (!learnerIds.length) return [];
  return db.select({ e: livretEntry, firstName: learner.firstName, lastName: learner.lastName })
    .from(livretEntry)
    .innerJoin(learner, eq(learner.id, livretEntry.learnerId))
    .where(and(eq(livretEntry.organizationId, orgId), inArray(livretEntry.learnerId, learnerIds)))
    .orderBy(desc(livretEntry.createdAt));
}

/** Contrats des apprentis suivis. */
export async function contractsFor(orgId: string, learnerIds: string[]) {
  if (!learnerIds.length) return [];
  return db.select().from(contract)
    .where(and(eq(contract.organizationId, orgId), inArray(contract.learnerId, learnerIds)))
    .orderBy(desc(contract.createdAt));
}

/** CERFA et conventions des apprentis suivis (téléchargeables). */
export async function contractDocsFor(orgId: string, learnerIds: string[]) {
  if (!learnerIds.length) return [];
  return db.select().from(document).where(and(
    eq(document.organizationId, orgId), inArray(document.learnerId, learnerIds), inArray(document.kind, ["cerfa", "convention"]),
  ));
}

/** Factures liées aux contrats suivis ou adressées à l'entreprise (hors brouillons). */
export async function invoicesFor(orgId: string, contractIds: string[], companyNames: string[]) {
  const conds = [];
  if (contractIds.length) conds.push(inArray(invoice.contractId, contractIds));
  if (companyNames.length) conds.push(and(eq(invoice.payerType, "entreprise"), inArray(invoice.payerName, companyNames)));
  if (!conds.length) return [];
  return db.select().from(invoice)
    .where(and(eq(invoice.organizationId, orgId), ne(invoice.status, "brouillon"), or(...conds)))
    .orderBy(desc(invoice.issuedAt));
}

export const INVOICE_LABEL: Record<string, string> = { emise: "À régler", payee: "Payée", en_retard: "En retard", annulee: "Annulée", brouillon: "Brouillon" };
