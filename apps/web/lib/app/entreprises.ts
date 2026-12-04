import "server-only";
import { COMMUNES_REUNION, FIL_STEPS, fullName } from "@trame/core";
import { and, asc, company, db, eq, formation, inArray, isNull, jobOffer, learner, tutor } from "@trame/db";

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z]/g, "");

/** Micro-région (Nord, Est, Ouest, Sud) d'une commune de La Réunion. */
export function regionOf(city: string | null | undefined): string | null {
  if (!city) return null;
  const n = norm(city);
  return COMMUNES_REUNION.find((c) => norm(c.name) === n)?.region ?? null;
}

export type MatchReason = { label: string; points: number };

/** Compatibilité simple candidat ↔ offre (0-100) avec les raisons affichées. */
export function matchScore(
  cand: { formationId: string | null; city: string | null },
  offer: { formationId: string | null; city: string | null },
): { score: number; reasons: MatchReason[] } {
  const reasons: MatchReason[] = [];
  if (offer.formationId && cand.formationId === offer.formationId) reasons.push({ label: "Même formation", points: 60 });
  else if (!offer.formationId) reasons.push({ label: "Offre ouverte à toutes les formations", points: 25 });
  if (cand.city && offer.city && norm(cand.city) === norm(offer.city)) reasons.push({ label: `Même commune (${offer.city})`, points: 40 });
  else {
    const r = regionOf(cand.city);
    if (r && r === regionOf(offer.city)) reasons.push({ label: `Même micro-région (${r})`, points: 25 });
  }
  return { score: Math.min(100, reasons.reduce((a, r) => a + r.points, 0)), reasons };
}

export const OFFER_STATUSES = {
  ouverte: "Ouverte",
  pourvue: "Pourvue",
  fermee: "Fermée",
} as const;
export type OfferStatus = keyof typeof OFFER_STATUSES;
export function isOfferStatus(v: string): v is OfferStatus {
  return v in OFFER_STATUSES;
}


export type MatchCandidate = { id: string; name: string; city: string | null; formationId: string | null; formationTitle: string | null; step: string; stepLabel: string; alert: boolean; alertReason: string | null };
export type MatchOffer = { id: string; title: string; city: string | null; startDate: string | null; formationId: string | null; formationTitle: string | null; companyId: string; companyName: string };
export type MatchTutor = { id: string; name: string; jobTitle: string | null; companyId: string };
export type MatchPair = { offer: MatchOffer; score: number; reasons: MatchReason[] };

/**
 * Données du rapprochement : candidats admis sans entreprise (étapes Admission / Entreprise)
 * et offres d'alternance ouvertes de l'espace (éventuellement limitées à une entreprise).
 */
export async function matchingData(orgId: string, companyId?: string) {
  const [cands, offers, tutors] = await Promise.all([
    db.select({
      id: learner.id, firstName: learner.firstName, lastName: learner.lastName, city: learner.city, formationId: learner.formationId,
      formationTitle: formation.title, step: learner.filStep, alert: learner.filAlert, alertReason: learner.filAlertReason,
    })
      .from(learner)
      .leftJoin(formation, eq(formation.id, learner.formationId))
      .where(and(eq(learner.organizationId, orgId), inArray(learner.filStep, ["admission", "entreprise"]), isNull(learner.companyId)))
      .orderBy(asc(learner.lastName)),
    db.select({
      id: jobOffer.id, title: jobOffer.title, city: jobOffer.city, startDate: jobOffer.startDate, formationId: jobOffer.formationId,
      formationTitle: formation.title, companyId: jobOffer.companyId, companyName: company.name,
    })
      .from(jobOffer)
      .innerJoin(company, eq(company.id, jobOffer.companyId))
      .leftJoin(formation, eq(formation.id, jobOffer.formationId))
      .where(and(eq(jobOffer.organizationId, orgId), eq(jobOffer.status, "ouverte"), companyId ? eq(jobOffer.companyId, companyId) : undefined))
      .orderBy(asc(jobOffer.startDate)),
    db.select({ id: tutor.id, firstName: tutor.firstName, lastName: tutor.lastName, jobTitle: tutor.jobTitle, companyId: tutor.companyId })
      .from(tutor).where(and(eq(tutor.organizationId, orgId), companyId ? eq(tutor.companyId, companyId) : undefined)).orderBy(asc(tutor.lastName)),
  ]);
  const candidates: MatchCandidate[] = cands.map((c) => ({
    id: c.id, name: fullName(c), city: c.city, formationId: c.formationId, formationTitle: c.formationTitle, step: c.step,
    stepLabel: FIL_STEPS.find((s) => s.key === c.step)?.label ?? c.step, alert: c.alert, alertReason: c.alertReason,
  }));
  return {
    candidates,
    offers: offers as MatchOffer[],
    tutors: tutors.map((t) => ({ id: t.id, name: fullName(t), jobTitle: t.jobTitle, companyId: t.companyId })) as MatchTutor[],
  };
}

/** Offres classées pour un candidat (meilleures d'abord, score > 0). */
export function rankOffers(c: MatchCandidate, offers: MatchOffer[]): MatchPair[] {
  return offers
    .map((o) => ({ offer: o, ...matchScore(c, o) }))
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score || (a.offer.startDate ?? "").localeCompare(b.offer.startDate ?? ""));
}
