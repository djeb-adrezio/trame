import "server-only";
import { createHmac } from "node:crypto";
import { and, db, eq, member, organization, session, user } from "@trame/db";
import { env } from "@trame/env";
import { cookies, headers } from "next/headers";
import { auth } from "./auth";

export type ImpersonationResult =
  | { ok: true; url: string; ownerName: string; ownerEmail: string; expiresAt: Date; sessionId: string }
  | { ok: false; error: string };

/** Signature d'un cookie Better Auth (better-call) : `${valeur}.${base64(HMAC-SHA256)}`. */
const signed = (value: string) => `${value}.${createHmac("sha256", env.BETTER_AUTH_SECRET).update(value).digest("base64")}`;

/** Domaine commun aux hôtes de la console et de l'app web (ex. « trame.re »), sinon null. */
function sharedCookieDomain(a: string, b: string): string | null {
  if (a === b) return null;
  const pa = a.split(".").reverse();
  const pb = b.split(".").reverse();
  const common: string[] = [];
  for (let i = 0; i < Math.min(pa.length, pb.length) && pa[i] === pb[i]; i++) common.push(pa[i]!);
  return common.length >= 2 ? common.reverse().join(".") : null;
}

/**
 * Ouvre une session de l'app web au nom du propriétaire d'un espace
 * (plugin admin `impersonateUser`, 30 minutes, `impersonatedBy` renseigné).
 *
 * L'appel passe par le routeur Better Auth (et non `auth.api`) : le plugin
 * nextCookies ne touche donc pas aux cookies de la console. La session créée
 * est ensuite posée dans le cookie de l'app web, signé avec le secret commun.
 */
export async function impersonateOwner(orgId: string): Promise<ImpersonationResult> {
  const [owner] = await db.select({ id: user.id, name: user.name, email: user.email, role: user.role, banned: user.banned, org: organization.name })
    .from(member).innerJoin(user, eq(user.id, member.userId)).innerJoin(organization, eq(organization.id, member.organizationId))
    .where(and(eq(member.organizationId, orgId), eq(member.role, "owner"))).limit(1);
  if (!owner) return { ok: false, error: "Cet espace n’a pas de propriétaire : impossible d’ouvrir une session à sa place." };
  if (owner.role === "superadmin" || owner.role === "support") return { ok: false, error: "Le propriétaire est un compte de la console : l’usurpation est refusée." };
  if (owner.banned) return { ok: false, error: "Le compte du propriétaire est bloqué." };

  const h = await headers();
  const res = await auth.handler(new Request(`${env.ADMIN_URL}/api/auth/admin/impersonate-user`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      cookie: h.get("cookie") ?? "",
      origin: env.ADMIN_URL,
      "user-agent": h.get("user-agent") ?? "trame-console",
      ...(h.get("x-forwarded-for") ? { "x-forwarded-for": h.get("x-forwarded-for")! } : {}),
    },
    body: JSON.stringify({ userId: owner.id }),
  }));
  const body = (await res.json().catch(() => null)) as { session?: { id: string; token: string; expiresAt: string }; message?: string } | null;
  if (!res.ok || !body?.session?.token) {
    return { ok: false, error: body?.message ? `Usurpation refusée : ${body.message}` : "La session n’a pas pu être ouverte." };
  }
  const s = body.session;
  // L'app web ouvre directement l'espace concerné.
  await db.update(session).set({ activeOrganizationId: orgId }).where(eq(session.id, s.id));

  const web = new URL(env.WEB_URL);
  const admin = new URL(env.ADMIN_URL);
  const secure = web.protocol === "https:";
  const name = `${secure ? "__Secure-" : ""}trame.session_token`;
  const domain = web.hostname === admin.hostname ? undefined : sharedCookieDomain(web.hostname, admin.hostname) ?? undefined;
  if (web.hostname !== admin.hostname && !domain) {
    return { ok: false, error: "La console et l’app web ne partagent pas de domaine : le cookie de session ne peut pas être posé." };
  }
  const jar = await cookies();
  const expiresAt = new Date(s.expiresAt);
  // Next encode lui-même la valeur (encodeURIComponent) : on passe la valeur signée brute.
  jar.set(name, signed(s.token), { path: "/", httpOnly: true, sameSite: "lax", secure, expires: expiresAt, ...(domain ? { domain } : {}) });
  // Le cache de session éventuel de l'app web (ancien compte) est invalidé.
  jar.set(`${secure ? "__Secure-" : ""}trame.session_data`, "", { path: "/", maxAge: 0, ...(domain ? { domain } : {}) });

  return { ok: true, url: `${env.WEB_URL}/app`, ownerName: owner.name, ownerEmail: owner.email, expiresAt, sessionId: s.id };
}
