import "server-only";
import { fullName } from "@trame/core";
import { and, asc, company, db, eq, formation, inArray, learner, member, room, site, trainingSession, user } from "@trame/db";
import { cache } from "react";

/**
 * Requêtes communes du module pédagogie. Toutes filtrent par espace (`orgId`).
 */

export type SessionOption = { id: string; name: string; formationId: string; formationTitle: string; status: string; startDate: string; endDate: string; siteName: string | null };

export const sessionOptions = cache(async (orgId: string): Promise<SessionOption[]> => {
  const rows = await db
    .select({
      id: trainingSession.id, name: trainingSession.name, formationId: formation.id, formationTitle: formation.title,
      status: trainingSession.status, startDate: trainingSession.startDate, endDate: trainingSession.endDate, siteName: site.name,
    })
    .from(trainingSession)
    .innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .leftJoin(site, eq(site.id, trainingSession.siteId))
    .where(eq(trainingSession.organizationId, orgId))
    .orderBy(asc(formation.title), asc(trainingSession.startDate));
  const order: Record<string, number> = { en_cours: 0, ouverte: 1, planifiee: 2, terminee: 3 };
  return rows.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.formationTitle.localeCompare(b.formationTitle, "fr") || a.startDate.localeCompare(b.startDate));
});


export type TrainerOption = { userId: string | null; name: string };

export const trainerOptions = cache(async (orgId: string): Promise<TrainerOption[]> => {
  const rows = await db
    .select({ userId: user.id, name: user.name })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, orgId), inArray(member.role, ["formateur", "pedagogie"])))
    .orderBy(asc(user.name));
  return rows;
});

export type RoomOption = { id: string; name: string; capacity: number; siteId: string | null; siteName: string | null; city: string | null };

export const roomOptions = cache(async (orgId: string): Promise<RoomOption[]> => {
  return db
    .select({ id: room.id, name: room.name, capacity: room.capacity, siteId: room.siteId, siteName: site.name, city: site.city })
    .from(room)
    .leftJoin(site, eq(site.id, room.siteId))
    .where(eq(room.organizationId, orgId))
    .orderBy(asc(site.name), asc(room.name));
});

/** Étapes du Fil où une personne suit (ou a suivi) les cours d'une session. */
export const ACTIVE_STEPS = ["formation", "examen", "certification"];

export type SessionLearner = {
  id: string; firstName: string; lastName: string; name: string; email: string; userId: string | null; filStep: string;
  filAlert: boolean; companyId: string | null; companyName: string | null; companyEmail: string | null; companyContact: string | null;
};

export async function learnersOfSessions(orgId: string, sessionIds: string[], steps: string[] = ACTIVE_STEPS): Promise<Array<SessionLearner & { sessionId: string }>> {
  if (!sessionIds.length) return [];
  const rows = await db
    .select({
      id: learner.id, firstName: learner.firstName, lastName: learner.lastName, email: learner.email, userId: learner.userId,
      filStep: learner.filStep, filAlert: learner.filAlert, sessionId: learner.sessionId, companyId: learner.companyId,
      companyName: company.name, companyEmail: company.email, companyContact: company.contactName,
    })
    .from(learner)
    .leftJoin(company, eq(company.id, learner.companyId))
    .where(and(eq(learner.organizationId, orgId), inArray(learner.sessionId, sessionIds), inArray(learner.filStep, steps)))
    .orderBy(asc(learner.lastName), asc(learner.firstName));
  return rows.map((r) => ({ ...r, sessionId: r.sessionId!, name: fullName(r) }));
}

export async function learnersOfSession(orgId: string, sessionId: string, steps: string[] = ACTIVE_STEPS) {
  return learnersOfSessions(orgId, [sessionId], steps);
}

/** Valeur de paramètre d'URL (chaîne unique). */
export function param(sp: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v || undefined;
}
