import { homePathForRole } from "@trame/core";
import { asc, db, eq, member, organization, tenant } from "@trame/db";
import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { PREFERRED_SPACE_COOKIE } from "@/lib/public/spaces";
import { destinationForRole, safeRetour } from "@/lib/public/redirect";

export const dynamic = "force-dynamic";

/**
 * Étape qui suit toute connexion (code, mot de passe, lien magique, Google, Microsoft) :
 * choisit l'espace actif puis envoie l'utilisateur vers son accueil ou vers `retour`.
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const retour = safeRetour(url.searchParams.get("retour"));
  const wantedSlug = url.searchParams.get("espace");
  const to = (path: string) => new URL(path, req.url);

  const s = await auth.api.getSession({ headers: req.headers });
  if (!s) {
    const back = new URL("/connexion", req.url);
    back.searchParams.set("erreur", "session");
    if (retour) back.searchParams.set("retour", retour);
    return NextResponse.redirect(back, 303);
  }

  // Invitation en cours d'acceptation : on y retourne directement.
  if (retour?.startsWith("/invitation/")) return NextResponse.redirect(to(retour), 303);

  const rows = await db
    .select({ orgId: organization.id, slug: organization.slug, role: member.role, status: tenant.status })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .innerJoin(tenant, eq(tenant.id, organization.id))
    .where(eq(member.userId, s.user.id))
    .orderBy(asc(member.createdAt));

  const espaces = (extra?: Record<string, string>) => {
    const u = to("/espaces");
    if (retour) u.searchParams.set("retour", retour);
    for (const [k, v] of Object.entries(extra ?? {})) u.searchParams.set(k, v);
    return NextResponse.redirect(u, 303);
  };
  if (!rows.length) return espaces();

  const activeId = (s.session as { activeOrganizationId?: string | null }).activeOrganizationId ?? null;
  const preferred = req.cookies.get(PREFERRED_SPACE_COOKIE)?.value ?? null;
  const chosen =
    (wantedSlug ? rows.find((r) => r.slug === wantedSlug) : undefined)
    ?? (rows.length === 1 ? rows[0] : undefined)
    ?? (preferred ? rows.find((r) => r.orgId === preferred) : undefined)
    ?? (activeId ? rows.find((r) => r.orgId === activeId) : undefined);
  if (!chosen) return espaces();

  // Rôles multiples (« direction,formateur ») : le premier détermine l'accueil.
  const role = chosen.role.split(",")[0]!.trim();
  const target = chosen.status === "suspendu" ? "/espace-suspendu" : destinationForRole(homePathForRole(role), retour);
  const res = NextResponse.redirect(to(target), 303);

  if (activeId !== chosen.orgId) {
    try {
      const out = await auth.api.setActiveOrganization({ headers: req.headers, body: { organizationId: chosen.orgId }, returnHeaders: true });
      for (const c of out.headers.getSetCookie()) res.headers.append("set-cookie", c);
    } catch (e) {
      console.error("[trame:connexion] espace actif non défini", e);
      return espaces({ erreur: "espace" });
    }
  }
  return res;
}
