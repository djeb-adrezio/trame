import "server-only";
import {
  and, application, asc, company, db, desc, document, eq, filEvent, formation, jobOffer, message, site, trainingSession,
} from "@trame/db";
import type { MyLearner } from "@/lib/public/portal-data";
import type { OrgContext } from "@/lib/session";

/** Candidatures de la fiche connectée (la plus récente d'abord). */
export async function myApplications(ctx: OrgContext, me: MyLearner) {
  return db
    .select({ a: application, f: formation, s: trainingSession, site })
    .from(application)
    .innerJoin(formation, and(eq(formation.id, application.formationId), eq(formation.organizationId, ctx.org.id)))
    .leftJoin(trainingSession, and(eq(trainingSession.id, application.sessionId), eq(trainingSession.organizationId, ctx.org.id)))
    .leftJoin(site, eq(site.id, trainingSession.siteId))
    .where(and(eq(application.organizationId, ctx.org.id), eq(application.learnerId, me.learner.id)))
    .orderBy(desc(application.createdAt));
}
export type ApplicationRow = Awaited<ReturnType<typeof myApplications>>[number];

export async function myFilEvents(ctx: OrgContext, me: MyLearner) {
  return db.select().from(filEvent)
    .where(and(eq(filEvent.organizationId, ctx.org.id), eq(filEvent.learnerId, me.learner.id)))
    .orderBy(asc(filEvent.createdAt));
}

export async function myDeposits(ctx: OrgContext, me: MyLearner) {
  return db.select({ id: document.id, title: document.title, createdAt: document.createdAt, status: document.status })
    .from(document)
    .where(and(eq(document.organizationId, ctx.org.id), eq(document.learnerId, me.learner.id), eq(document.kind, "justificatif")))
    .orderBy(desc(document.createdAt));
}

export async function openOffers(ctx: OrgContext) {
  return db
    .select({ o: jobOffer, c: company, f: formation })
    .from(jobOffer)
    .innerJoin(company, and(eq(company.id, jobOffer.companyId), eq(company.organizationId, ctx.org.id)))
    .leftJoin(formation, and(eq(formation.id, jobOffer.formationId), eq(formation.organizationId, ctx.org.id)))
    .where(and(eq(jobOffer.organizationId, ctx.org.id), eq(jobOffer.status, "ouverte")))
    .orderBy(asc(jobOffer.startDate));
}

/** Sujets des messages « intérêt pour une offre » déjà envoyés (pour l'état des boutons). */
export async function interestSubjects(ctx: OrgContext, me: MyLearner): Promise<Set<string>> {
  const rows = await db.select({ subject: message.subject }).from(message)
    .where(and(eq(message.organizationId, ctx.org.id), eq(message.threadKey, `learner:${me.learner.id}`), eq(message.fromUserId, ctx.user.id)));
  return new Set(rows.map((r) => r.subject ?? "").filter((s) => s.startsWith("Intérêt pour une offre")));
}
export const offerSubject = (offerId: string) => `Intérêt pour une offre · réf. ${offerId.slice(0, 8).toUpperCase()}`;

export const APP_STATUS: Record<string, { label: string; tone: "roi" | "rouge" | "mauve" | "emeraude" | "outline" | "neutral" }> = {
  nouvelle: { label: "Dossier reçu, en cours d'étude", tone: "roi" },
  a_completer: { label: "Pièces à compléter", tone: "rouge" },
  test: { label: "Test de positionnement", tone: "mauve" },
  entretien: { label: "Entretien de motivation", tone: "mauve" },
  admise: { label: "Admission prononcée", tone: "emeraude" },
  refusee: { label: "Candidature non retenue", tone: "outline" },
  liste_attente: { label: "Liste d'attente", tone: "neutral" },
  desistement: { label: "Désistement", tone: "outline" },
};

export const STEP_DONE_LABEL: Record<string, string> = {
  decouverte: "Découverte du catalogue", preinscription: "Pré-inscription envoyée", candidature: "Dossier de candidature ouvert",
  admission: "Admission prononcée", entreprise: "Recherche d'entreprise", contrat: "Contrat en préparation",
  formation: "Entrée en formation", examen: "Inscription à l'examen", certification: "Certification obtenue",
};

/** Numéro de dossier lisible (identique à celui de l'e-mail de confirmation). */
export function dossierNumber(id: string, createdAt: Date): string {
  return `CAND-${new Date(createdAt).getFullYear()}-${id.slice(0, 6).toUpperCase()}`;
}
