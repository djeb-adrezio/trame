import "server-only";
import { isStaff, type Role } from "@trame/core";
import { and, asc, db, eq, inArray, learner, tutor } from "@trame/db";
import { getOrgContext, getSession, orgForApi, type OrgContext } from "@/lib/session";
import { ApiError } from "./http";

/**
 * Contexte d'un appel authentifié : session Better Auth (cookie envoyé par le
 * client Expo) + espace actif. Toutes les requêtes métier filtrent ensuite par
 * `ctx.org.id` (isolation multi-espace).
 */
export async function apiContext(allowed?: Role[] | "staff"): Promise<OrgContext> {
  const ctx = await orgForApi(allowed);
  if (ctx) {
    if (ctx.tenant.status === "suspendu") throw new ApiError(403, "Cet espace est suspendu. Contactez votre centre de formation.");
    return ctx;
  }
  const session = await getSession();
  if (!session) throw new ApiError(401, "Connexion requise.");
  const any = await getOrgContext();
  if (!any) throw new ApiError(403, "Aucun espace actif : choisissez un espace de formation.");
  throw new ApiError(403, "Votre rôle dans cet espace ne permet pas cette action.");
}

export const STAFF = "staff" as const;
export const DIRECTION_ROLES: Role[] = ["owner", "direction"];

export function staff(ctx: OrgContext) {
  return isStaff(ctx.role);
}

/** Fiche apprenant liée au compte dans l'espace actif. */
export async function learnerOf(ctx: OrgContext) {
  const rows = await db
    .select()
    .from(learner)
    .where(and(eq(learner.organizationId, ctx.org.id), eq(learner.userId, ctx.user.id)))
    .orderBy(asc(learner.createdAt))
    .limit(5);
  // Préférer la fiche en formation si plusieurs parcours existent.
  return rows.find((l) => l.filStep === "formation") ?? rows[0] ?? null;
}

export async function requireLearner(ctx: OrgContext) {
  const l = await learnerOf(ctx);
  if (!l) throw new ApiError(404, "Aucune fiche apprenant n'est associée à votre compte dans cet espace.");
  return l;
}

/** Fiches tuteur liées au compte dans l'espace actif. */
export async function tutorsOf(ctx: OrgContext) {
  return db.select().from(tutor).where(and(eq(tutor.organizationId, ctx.org.id), eq(tutor.userId, ctx.user.id)));
}

/** Apprentis suivis par le tuteur connecté. */
export async function apprenticesOf(ctx: OrgContext) {
  const tutors = await tutorsOf(ctx);
  if (!tutors.length) return { tutors, apprentices: [] as (typeof learner.$inferSelect)[] };
  const apprentices = await db
    .select()
    .from(learner)
    .where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.tutorId, tutors.map((t) => t.id))))
    .orderBy(asc(learner.lastName));
  // En tête : les apprentis en formation qui utilisent l'app, puis les autres.
  const rank = (l: (typeof apprentices)[number]) => (l.filStep === "formation" ? 0 : 2) + (l.userId ? 0 : 1);
  apprentices.sort((a, b) => rank(a) - rank(b));
  return { tutors, apprentices };
}
