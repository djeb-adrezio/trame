import "server-only";
import { isStaff } from "@trame/core";
import { aiUsage, and, count, db, eq, gte } from "@trame/db";
import { navFor, type NavIcon } from "@/lib/app/nav";
import { dayStart, reunionYmd } from "@/lib/api/time";
import type { OrgContext } from "@/lib/session";

/**
 * Droits de Boost : exactement ceux de l'interface.
 * Un outil n'est proposé au modèle que si l'écran correspondant figure dans le menu
 * de l'utilisateur (rôle, modules actifs, type d'espace) — mêmes règles que `navFor`.
 */
export function navKeys(ctx: OrgContext): Set<NavIcon> {
  if (!isStaff(ctx.role)) return new Set();
  const nav = navFor({ modules: ctx.tenant.modules ?? [], role: ctx.role, tenantType: ctx.tenant.type });
  return new Set(nav.flatMap((s) => s.items.map((i) => i.key)));
}

export function navItems(ctx: OrgContext) {
  if (!isStaff(ctx.role)) return [];
  return navFor({ modules: ctx.tenant.modules ?? [], role: ctx.role, tenantType: ctx.tenant.type }).flatMap((s) => s.items);
}

/** L'utilisateur peut-il modifier les données (rôle équipe, espace ni suspendu ni en lecture seule) ? */
export function canWrite(ctx: OrgContext): boolean {
  return isStaff(ctx.role) && ctx.tenant.status !== "lecture_seule" && ctx.tenant.status !== "suspendu";
}

/** Nombre de demandes Boost du mois en cours (fuseau de La Réunion) pour l'espace. */
export async function boostUsageThisMonth(orgId: string): Promise<number> {
  const ymd = reunionYmd();
  const monthStart = dayStart(`${ymd.slice(0, 8)}01`);
  const [used] = await db.select({ n: count() }).from(aiUsage).where(and(eq(aiUsage.organizationId, orgId), gte(aiUsage.createdAt, monthStart)));
  return Number(used?.n ?? 0);
}

export const QUOTA_MESSAGE = "Le quota mensuel de Boost de votre centre est atteint. Il sera renouvelé le mois prochain.";

export async function quotaReached(ctx: OrgContext): Promise<boolean> {
  return (await boostUsageThisMonth(ctx.org.id)) >= ctx.tenant.boostQuota;
}
