import "server-only";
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

export async function requireConsole(only?: ConsoleRole) {
  const s = await getSession();
  if (!s) redirect("/connexion");
  const role = consoleRoleOf(s.user as { email: string; role?: string | null });
  if (!role) redirect("/connexion?erreur=acces");
  if (only && role !== only) redirect("/?erreur=droits");
  return { user: s.user, session: s.session, role };
}

export async function consoleForApi(only?: ConsoleRole) {
  const s = await getSession();
  const role = consoleRoleOf(s?.user as { email: string; role?: string | null } | undefined);
  if (!s || !role || (only && role !== only)) return null;
  return { user: s.user, session: s.session, role };
}
