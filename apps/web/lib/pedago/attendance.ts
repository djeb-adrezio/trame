import "server-only";
import { and, attendance, count, course, db, eq, gte, inArray, sql } from "@trame/db";

export const ATT_LABEL: Record<string, string> = { present: "Présent", retard: "En retard", absent: "Absent", excuse: "Excusé" };
export const METHOD_LABEL: Record<string, string> = { qr: "QR code", signature: "Signature", manuel: "Saisie manuelle" };
export const JUSTIF_LABEL: Record<string, string> = { en_attente: "Justificatif à valider", acceptee: "Justificatif accepté", refusee: "Justificatif refusé" };

export type AttendanceTotals = { present: number; retard: number; absent: number; excuse: number; total: number; rate: number | null };

export function totals(rows: Array<{ status: string; n?: number }>): AttendanceTotals {
  const t = { present: 0, retard: 0, absent: 0, excuse: 0 } as Record<string, number>;
  for (const r of rows) t[r.status] = (t[r.status] ?? 0) + (r.n ?? 1);
  const total = (t.present ?? 0) + (t.retard ?? 0) + (t.absent ?? 0) + (t.excuse ?? 0);
  return {
    present: t.present ?? 0, retard: t.retard ?? 0, absent: t.absent ?? 0, excuse: t.excuse ?? 0, total,
    // Assiduité : part des demi-journées où la personne était présente (retards compris).
    rate: total ? ((t.present ?? 0) + (t.retard ?? 0)) / total : null,
  };
}

/** Taux d'assiduité de l'espace sur les `days` derniers jours (et par session si demandé). */
export async function attendanceSince(orgId: string, since: Date, sessionIds?: string[]) {
  const rows = await db
    .select({ sessionId: course.sessionId, status: attendance.status, n: count() })
    .from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.organizationId, orgId), gte(course.startsAt, since), sessionIds?.length ? inArray(course.sessionId, sessionIds) : undefined))
    .groupBy(course.sessionId, attendance.status);
  const bySession = new Map<string, Array<{ status: string; n: number }>>();
  const all: Array<{ status: string; n: number }> = [];
  for (const r of rows) {
    const item = { status: r.status, n: Number(r.n) };
    bySession.set(r.sessionId, [...(bySession.get(r.sessionId) ?? []), item]);
    all.push(item);
  }
  return { all: totals(all), bySession: new Map([...bySession].map(([k, v]) => [k, totals(v)])) };
}

/** Assiduité par apprenant (pour repérer les risques de décrochage). */
export async function learnerAttendance(orgId: string, since: Date, learnerIds: string[]) {
  if (!learnerIds.length) return new Map<string, AttendanceTotals>();
  const rows = await db
    .select({ learnerId: attendance.learnerId, status: attendance.status, n: sql<number>`count(*)::int` })
    .from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.organizationId, orgId), gte(course.startsAt, since), inArray(attendance.learnerId, learnerIds)))
    .groupBy(attendance.learnerId, attendance.status);
  const map = new Map<string, Array<{ status: string; n: number }>>();
  for (const r of rows) map.set(r.learnerId, [...(map.get(r.learnerId) ?? []), { status: r.status, n: Number(r.n) }]);
  return new Map([...map].map(([k, v]) => [k, totals(v)]));
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Message par défaut à l'employeur pour des absences non justifiées. */
export function defaultEmployerMessage(p: { contact?: string | null; learner: string; slots: string[]; center: string; sender: string }): string {
  const hello = p.contact ? `Bonjour ${p.contact},` : "Bonjour,";
  const list = p.slots.map((s) => `• ${s}`).join("\n");
  return `${hello}\n\nNous vous informons que ${p.learner} a été absent(e) au centre de formation sans justificatif :\n${list}\n\nPourriez-vous nous indiquer si ${p.learner} était présent(e) dans votre entreprise ces jours-là ? Nous restons disponibles pour faire un point à trois.\n\nBien cordialement,\n${p.sender}\n${p.center}`;
}
