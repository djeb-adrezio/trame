import "server-only";
import type { OrgContext } from "@/lib/session";
import { fullName } from "@trame/core";
import { and, attendance, company, course, db, eq, formation, inArray, learner, site, sql, trainingSession } from "@trame/db";
import { fmtYmd } from "./time";

const LONG: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" };

export function dateLongueFr(ymd: string | null | undefined): string {
  return ymd ? fmtYmd(ymd, LONG) : "";
}

/** Heures de formation réalisées (présences et retards) par apprenant. */
export async function hoursDone(orgId: string, learnerIds: string[]): Promise<Map<string, number>> {
  if (!learnerIds.length) return new Map();
  const rows = await db
    .select({ id: attendance.learnerId, h: sql<string>`coalesce(sum(extract(epoch from (${course.endsAt} - ${course.startsAt})) / 3600), 0)` })
    .from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.organizationId, orgId), inArray(attendance.learnerId, learnerIds), inArray(attendance.status, ["present", "retard"])))
    .groupBy(attendance.learnerId);
  return new Map(rows.map((r) => [r.id, Math.round(Number(r.h) * 10) / 10]));
}

export type LearnerVars = { learnerId: string; name: string; email: string; userId: string | null; vars: Record<string, string> };

/**
 * Variables de modèle pour une liste d'apprenants de l'espace.
 * `extra` complète ou remplace les variables (date et heure d'une convocation, par exemple).
 */
export async function learnerVars(ctx: OrgContext, learnerIds: string[], extra: Record<string, string> = {}): Promise<LearnerVars[]> {
  if (!learnerIds.length) return [];
  const rows = await db
    .select({
      l: learner,
      companyName: company.name,
      sessionName: trainingSession.name, startDate: trainingSession.startDate, endDate: trainingSession.endDate,
      formationTitle: formation.title, rncp: formation.rncpCode, certifier: formation.certifier,
      siteName: site.name, siteCity: site.city,
    })
    .from(learner)
    .leftJoin(company, eq(company.id, learner.companyId))
    .leftJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
    .leftJoin(formation, eq(formation.id, learner.formationId))
    .leftJoin(site, eq(site.id, trainingSession.siteId))
    .where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.id, learnerIds)));
  const hours = await hoursDone(ctx.org.id, learnerIds);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Indian/Reunion" }).format(new Date());
  return rows.map((r) => {
    const name = fullName(r.l);
    const vars: Record<string, string> = {
      prenom: r.l.firstName,
      nom: r.l.lastName,
      nom_complet: name,
      email: r.l.email,
      formation: r.formationTitle ?? "",
      rncp: r.rncp ?? "",
      certificateur: r.certifier ?? "",
      session: r.sessionName ?? "",
      date_debut: dateLongueFr(r.startDate),
      date_fin: dateLongueFr(r.endDate),
      heures: new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(hours.get(r.l.id) ?? 0),
      entreprise: r.companyName ?? "",
      centre: ctx.org.name,
      site: r.siteName ?? "",
      ville: r.siteCity ?? ctx.tenant.city ?? "",
      adresse: ctx.tenant.address ?? "",
      siret: ctx.tenant.siret ?? "",
      nda: ctx.tenant.nda ?? "",
      signataire: ctx.user.name,
      date: dateLongueFr(today),
      heure: "",
      aujourdhui: dateLongueFr(today),
      ...extra,
    };
    return { learnerId: r.l.id, name, email: r.l.email, userId: r.l.userId, vars };
  });
}
