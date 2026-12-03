import "server-only";
import { homePathForRole, isStaff, type Role } from "@trame/core";
import { and, db, eq, member, organization, tenant } from "@trame/db";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";

/** Session courante (ou null). Mise en cache pour la durée de la requête. */
export const getSession = cache(async () => {
  return auth.api.getSession({ headers: await headers() });
});

export type OrgContext = {
  user: { id: string; name: string; email: string; image?: string | null; role?: string | null };
  sessionId: string;
  org: { id: string; name: string; slug: string; logo: string | null };
  tenant: typeof tenant.$inferSelect;
  role: Role;
};

/**
 * Espace actif de l'utilisateur : celui de la session, sinon sa première adhésion.
 * Toutes les requêtes métier DOIVENT filtrer par `ctx.org.id` (isolation multi-espace).
 */
export const getOrgContext = cache(async (): Promise<OrgContext | null> => {
  const s = await getSession();
  if (!s) return null;
  const activeId = (s.session as { activeOrganizationId?: string | null }).activeOrganizationId ?? null;
  const rows = await db
    .select({ m: member, o: organization, t: tenant })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .innerJoin(tenant, eq(tenant.id, organization.id))
    .where(activeId ? and(eq(member.userId, s.user.id), eq(member.organizationId, activeId)) : eq(member.userId, s.user.id))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    user: { id: s.user.id, name: s.user.name, email: s.user.email, image: s.user.image, role: (s.user as { role?: string | null }).role },
    sessionId: s.session.id,
    org: { id: row.o.id, name: row.o.name, slug: row.o.slug, logo: row.o.logo },
    tenant: row.t,
    role: row.m.role as Role,
  };
});

/** Exige une session ; sinon renvoie vers /connexion. */
export async function requireSession() {
  const s = await getSession();
  if (!s) redirect("/connexion");
  return s;
}

/** Exige un espace ; les rôles autorisés sont optionnels. */
export async function requireOrg(allowed?: Role[] | "staff"): Promise<OrgContext> {
  const ctx = await getOrgContext();
  if (!ctx) {
    const s = await getSession();
    redirect(s ? "/espaces" : "/connexion");
  }
  if (allowed === "staff" && !isStaff(ctx.role)) redirect(homePathForRole(ctx.role));
  if (Array.isArray(allowed) && !allowed.includes(ctx.role)) redirect(homePathForRole(ctx.role));
  if (ctx.tenant.status === "suspendu") redirect("/espace-suspendu");
  return ctx;
}

/** Variante pour les routes API : renvoie null au lieu de rediriger. */
export async function orgForApi(allowed?: Role[] | "staff"): Promise<OrgContext | null> {
  const ctx = await getOrgContext();
  if (!ctx) return null;
  if (allowed === "staff" && !isStaff(ctx.role)) return null;
  if (Array.isArray(allowed) && !allowed.includes(ctx.role)) return null;
  return ctx;
}
