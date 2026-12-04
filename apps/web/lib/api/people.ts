import "server-only";
import { filIndex, fullName, initiales, isStaff, type FilStepKey } from "@trame/core";
import { and, company, contract, db, desc, eq, formation, learner, trainingSession, tutor } from "@trame/db";
import type { LearnerProfile, MobileArea } from "./types";

/** Interface mobile ouverte selon le rôle d'espace. */
export function areaForRole(role: string): MobileArea {
  if (isStaff(role)) return "direction";
  if (role === "formateur") return "formateur";
  if (role === "tuteur") return "tuteur";
  if (role === "candidat") return "candidat";
  return "apprenant";
}

export function nameOf(l: { firstName: string; lastName: string }) {
  return fullName(l);
}

export function initialsOf(l: { firstName: string; lastName: string }) {
  return initiales(fullName(l));
}

export function num(v: string | number | null | undefined): number | null {
  if (v == null) return null;
  const n = typeof v === "number" ? v : Number.parseFloat(v);
  return Number.isFinite(n) ? n : null;
}

export function round1(n: number | null): number | null {
  return n == null ? null : Math.round(n * 10) / 10;
}

/** Profil complet d'une fiche apprenant (formation, session, entreprise, tuteur, contrat). */
export async function learnerProfile(orgId: string, l: typeof learner.$inferSelect): Promise<LearnerProfile> {
  const [f] = l.formationId
    ? await db.select({ id: formation.id, title: formation.title, slug: formation.slug }).from(formation).where(and(eq(formation.id, l.formationId), eq(formation.organizationId, orgId))).limit(1)
    : [];
  const [s] = l.sessionId
    ? await db.select({ id: trainingSession.id, name: trainingSession.name, endDate: trainingSession.endDate }).from(trainingSession).where(and(eq(trainingSession.id, l.sessionId), eq(trainingSession.organizationId, orgId))).limit(1)
    : [];
  const [c] = l.companyId
    ? await db.select({ id: company.id, name: company.name, city: company.city }).from(company).where(and(eq(company.id, l.companyId), eq(company.organizationId, orgId))).limit(1)
    : [];
  const [t] = l.tutorId
    ? await db.select({ firstName: tutor.firstName, lastName: tutor.lastName }).from(tutor).where(and(eq(tutor.id, l.tutorId), eq(tutor.organizationId, orgId))).limit(1)
    : [];
  const [k] = await db
    .select({ endDate: contract.endDate })
    .from(contract)
    .where(and(eq(contract.organizationId, orgId), eq(contract.learnerId, l.id)))
    .orderBy(desc(contract.createdAt))
    .limit(1);
  return {
    id: l.id,
    firstName: l.firstName,
    lastName: l.lastName,
    filStep: l.filStep,
    filStepIndex: Math.max(0, filIndex(l.filStep as FilStepKey)),
    filAlert: l.filAlert,
    filAlertReason: l.filAlertReason,
    formation: f ?? null,
    session: s ?? null,
    company: c ?? null,
    tutorName: t ? fullName(t) : null,
    contractEnd: k?.endDate ?? null,
  };
}
