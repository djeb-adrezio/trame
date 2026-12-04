import "server-only";
import { db, eq, gt, and, user as userTable, verification } from "@trame/db";
import { env } from "@trame/env";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";

export type ConsoleRole = "superadmin" | "support";

export const getSession = cache(async () => auth.api.getSession({ headers: await headers() }));

/** Un compte n'entre dans la console que s'il a le rôle plateforme ET une adresse autorisée. */
export function consoleRoleOf(user: { email: string; role?: string | null } | null | undefined): ConsoleRole | null {
  if (!user) return null;
  const role = user.role === "superadmin" || user.role === "support" ? user.role : null;
  if (!role) return null;
  const allowed = new Set([...env.SUPERADMIN_EMAILS, "admin@trame.re", "support@trame.re"]);
  return allowed.has(user.email.toLowerCase()) ? role : null;
}

/* ---------------------------------------------------------------------
 * Double facteur
 * Better Auth n'impose le TOTP qu'après la connexion par mot de passe.
 * La console l'impose aussi après un code e-mail : la session n'est
 * « complète » qu'une fois marquée dans la table verification
 * (identifiant console-2fa:<id de session>).
 * ------------------------------------------------------------------- */
export const TWO_FA_MARK = (sessionId: string) => `console-2fa:${sessionId}`;
export const TWO_FA_LATER = (sessionId: string) => `console-2fa-plus-tard:${sessionId}`;

export type SecondFactorState = "ok" | "verify" | "setup";

/** Le report de l'activation n'est permis qu'en développement. */
export const canPostpone2fa = () => !env.isProduction;

async function hasMark(identifier: string) {
  const rows = await db
    .select({ id: verification.id })
    .from(verification)
    .where(and(eq(verification.identifier, identifier), gt(verification.expiresAt, new Date())))
    .limit(1);
  return rows.length > 0;
}

export const secondFactorState = cache(async (sessionId: string, userId: string): Promise<SecondFactorState> => {
  const [u] = await db.select({ twoFactorEnabled: userTable.twoFactorEnabled }).from(userTable).where(eq(userTable.id, userId)).limit(1);
  if (u?.twoFactorEnabled) return (await hasMark(TWO_FA_MARK(sessionId))) ? "ok" : "verify";
  if (canPostpone2fa() && (await hasMark(TWO_FA_LATER(sessionId)))) return "ok";
  return "setup";
});

export async function markSession(identifier: string, sessionId: string, expiresAt: Date) {
  await db.insert(verification).values({
    id: crypto.randomUUID(),
    identifier,
    value: sessionId,
    expiresAt,
  });
}

export type ConsoleCtx = {
  user: { id: string; name: string; email: string; role?: string | null; twoFactorEnabled?: boolean | null };
  session: { id: string; token: string; expiresAt: Date; ipAddress?: string | null; userAgent?: string | null };
  role: ConsoleRole;
};

/** Pages de la console : session valide, rôle plateforme et double facteur vérifié. */
export async function requireConsole(only?: ConsoleRole): Promise<ConsoleCtx> {
  const s = await getSession();
  if (!s) redirect("/connexion");
  const role = consoleRoleOf(s.user as { email: string; role?: string | null });
  if (!role) redirect("/connexion?erreur=acces");
  const state = await secondFactorState(s.session.id, s.user.id);
  if (state !== "ok") redirect("/connexion/double-facteur");
  if (only && role !== only) redirect("/?erreur=droits");
  return { user: s.user as ConsoleCtx["user"], session: s.session as ConsoleCtx["session"], role };
}

/** Routes d'API : renvoie null si l'accès n'est pas complet (pas de redirection). */
export async function consoleForApi(only?: ConsoleRole): Promise<ConsoleCtx | null> {
  const s = await getSession();
  const role = consoleRoleOf(s?.user as { email: string; role?: string | null } | undefined);
  if (!s || !role || (only && role !== only)) return null;
  if ((await secondFactorState(s.session.id, s.user.id)) !== "ok") return null;
  return { user: s.user as ConsoleCtx["user"], session: s.session as ConsoleCtx["session"], role };
}

/** Droits du rôle support : lecture seule, sauf tickets et usurpation d'identité. */
export type Capability = "write" | "support" | "impersonate";
export function can(role: ConsoleRole, cap: Capability): boolean {
  if (role === "superadmin") return true;
  return cap === "support" || cap === "impersonate";
}
