import "server-only";
import { and, company, eq, formation, ilike, learner, or } from "@trame/db";
type SQL = NonNullable<ReturnType<typeof and>>;
import { isFilStep } from "@/lib/app/fil";

export type LearnerFilters = { q?: string; etape?: string; formation?: string; session?: string; alerte?: string; handicap?: string; page?: string };

/** Conditions SQL de la liste des apprenants (toujours limitée à l'espace). */
export function learnerWhere(orgId: string, sp: LearnerFilters): SQL {
  const conds: SQL[] = [eq(learner.organizationId, orgId)];
  if (sp.etape && isFilStep(sp.etape)) conds.push(eq(learner.filStep, sp.etape));
  if (sp.formation) conds.push(eq(learner.formationId, sp.formation));
  if (sp.session) conds.push(eq(learner.sessionId, sp.session));
  if (sp.alerte === "1") conds.push(eq(learner.filAlert, true));
  if (sp.handicap === "1") conds.push(eq(learner.disability, true));
  const q = sp.q?.trim().slice(0, 80);
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    conds.push(or(ilike(learner.firstName, like), ilike(learner.lastName, like), ilike(learner.email, like), ilike(learner.city, like), ilike(formation.title, like), ilike(company.name, like))!);
  }
  return and(...conds)!;
}
