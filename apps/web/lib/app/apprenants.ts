import "server-only";
import { asc, company, db, eq, formation, trainingSession, tutor } from "@trame/db";

/** Listes de choix de l'espace (formations, sessions, entreprises, tuteurs) pour les formulaires apprenants. */
export async function learnerOptions(orgId: string) {
  const [formations, sessions, companies, tutors] = await Promise.all([
    db.select({ id: formation.id, title: formation.title }).from(formation).where(eq(formation.organizationId, orgId)).orderBy(asc(formation.title)),
    db.select({ id: trainingSession.id, name: trainingSession.name, formationId: trainingSession.formationId, status: trainingSession.status })
      .from(trainingSession).where(eq(trainingSession.organizationId, orgId)).orderBy(asc(trainingSession.startDate)),
    db.select({ id: company.id, name: company.name, city: company.city }).from(company).where(eq(company.organizationId, orgId)).orderBy(asc(company.name)),
    db.select({ id: tutor.id, firstName: tutor.firstName, lastName: tutor.lastName, companyId: tutor.companyId })
      .from(tutor).where(eq(tutor.organizationId, orgId)).orderBy(asc(tutor.lastName)),
  ]);
  return { formations, sessions, companies, tutors };
}
export type LearnerOptions = Awaited<ReturnType<typeof learnerOptions>>;

export const SITUATIONS = ["Lycéen", "Étudiant", "Demandeur d'emploi", "Salarié", "En reconversion"] as const;
export const SOURCES: Record<string, string> = {
  catalogue: "Catalogue public", salon: "Salon", recommandation: "Recommandation", france_travail: "France Travail", mobile: "Application mobile",
};

/** Préfixe des lignes de notes qui décrivent un aménagement (handicap). */
export const AMENAGEMENT_PREFIX = "[Aménagement]";

/** Découpe le champ learner.notes en notes internes et aménagements. */
export function splitNotes(notes: string | null | undefined) {
  const lines = (notes ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
  return {
    internal: lines.filter((l) => !l.includes(AMENAGEMENT_PREFIX)),
    amenagements: lines.filter((l) => l.includes(AMENAGEMENT_PREFIX)).map((l) => l.replace(AMENAGEMENT_PREFIX, "").replace(/\s+—\s+$/, "").trim()),
  };
}
