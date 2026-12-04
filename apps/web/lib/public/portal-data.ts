import "server-only";
import {
  and, company, db, desc, eq, formation, inArray, learner, site, trainingSession, tutor,
} from "@trame/db";
import { cache } from "react";
import type { OrgContext } from "@/lib/session";

/**
 * Données « personnelles » des portails. Toutes les requêtes sont filtrées
 * par l'espace actif (ctx.org.id) ET par l'utilisateur connecté.
 */

/** Fiche apprenant / candidat liée au compte connecté (la plus récente). */
export const getMyLearner = cache(async (ctx: OrgContext) => {
  const rows = await db
    .select({ l: learner, f: formation, s: trainingSession, c: company, t: tutor, site })
    .from(learner)
    .leftJoin(formation, and(eq(formation.id, learner.formationId), eq(formation.organizationId, ctx.org.id)))
    .leftJoin(trainingSession, and(eq(trainingSession.id, learner.sessionId), eq(trainingSession.organizationId, ctx.org.id)))
    .leftJoin(site, eq(site.id, trainingSession.siteId))
    .leftJoin(company, and(eq(company.id, learner.companyId), eq(company.organizationId, ctx.org.id)))
    .leftJoin(tutor, and(eq(tutor.id, learner.tutorId), eq(tutor.organizationId, ctx.org.id)))
    .where(and(eq(learner.organizationId, ctx.org.id), eq(learner.userId, ctx.user.id)))
    .orderBy(desc(learner.updatedAt))
    .limit(1);
  const r = rows[0];
  if (!r) return null;
  return { learner: r.l, formation: r.f, session: r.s, company: r.c, tutor: r.t, site: r.site };
});
export type MyLearner = NonNullable<Awaited<ReturnType<typeof getMyLearner>>>;

/** Fiches tuteur (maître d'apprentissage) liées au compte connecté. */
export const getMyTutors = cache(async (ctx: OrgContext) => {
  return db
    .select({ t: tutor, c: company })
    .from(tutor)
    .innerJoin(company, eq(company.id, tutor.companyId))
    .where(and(eq(tutor.organizationId, ctx.org.id), eq(tutor.userId, ctx.user.id)));
});

/** Apprentis suivis par le tuteur connecté. */
export const getMyApprentices = cache(async (ctx: OrgContext) => {
  const tutors = await getMyTutors(ctx);
  if (!tutors.length) return [];
  return db
    .select({ l: learner, f: formation, s: trainingSession, c: company })
    .from(learner)
    .leftJoin(formation, eq(formation.id, learner.formationId))
    .leftJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
    .leftJoin(company, eq(company.id, learner.companyId))
    .where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.tutorId, tutors.map((t) => t.t.id))))
    .orderBy(learner.lastName);
});

/** Fils de messages autorisés pour le compte connecté (portails). */
export async function allowedThreadKeys(ctx: OrgContext): Promise<string[]> {
  const keys: string[] = [];
  if (ctx.role === "apprenant" || ctx.role === "candidat") {
    const rows = await db.select({ id: learner.id }).from(learner)
      .where(and(eq(learner.organizationId, ctx.org.id), eq(learner.userId, ctx.user.id)));
    keys.push(...rows.map((r) => `learner:${r.id}`));
  }
  if (ctx.role === "tuteur") {
    const rows = await getMyTutors(ctx);
    keys.push(...rows.map((r) => `tutor:${r.t.id}`));
  }
  if (ctx.role === "formateur") keys.push(`trainer:${ctx.user.id}`);
  return keys;
}
