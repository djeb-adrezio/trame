import "server-only";
import { db, desc, eq, session as sessionTable, user as userTable } from "@trame/db";
import { audit } from "./audit";
import { consoleRoleOf, markSession, TWO_FA_LATER, TWO_FA_MARK } from "./session";

/** Messages d'erreur Better Auth → français. */
const MESSAGES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Adresse e-mail ou mot de passe incorrect.",
  INVALID_PASSWORD: "Mot de passe incorrect.",
  INVALID_OTP: "Ce code est incorrect. Vérifiez les 6 chiffres reçus par e-mail.",
  OTP_EXPIRED: "Ce code a expiré. Demandez-en un nouveau.",
  TOO_MANY_ATTEMPTS: "Trop de tentatives. Demandez un nouveau code.",
  INVALID_CODE: "Code incorrect. Saisissez le code à 6 chiffres affiché par votre application d’authentification.",
  INVALID_TWO_FACTOR_COOKIE: "La vérification a expiré. Recommencez la connexion.",
  TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "Trop de tentatives. Recommencez la connexion.",
  ACCOUNT_TEMPORARILY_LOCKED: "Double facteur verrouillé pendant 15 minutes après trop d’échecs.",
  BANNED_USER: "Ce compte est suspendu.",
  USER_NOT_FOUND: "Aucun compte console ne correspond à cette adresse.",
  TOTP_NOT_ENABLED: "Le double facteur n’est pas encore activé sur ce compte.",
  INVALID_BACKUP_CODE: "Code de secours incorrect.",
};

export function authError(e: unknown): string {
  const body = (e as { body?: { code?: string; message?: string } })?.body;
  if (body?.code && MESSAGES[body.code]) return MESSAGES[body.code]!;
  if (body?.message) {
    const key = body.message.toUpperCase().replace(/[^A-Z]+/g, "_").replace(/^_|_$/g, "");
    if (MESSAGES[key]) return MESSAGES[key]!;
    return `Connexion impossible (${body.message}).`;
  }
  return "Connexion impossible pour le moment. Réessayez dans un instant.";
}

export const REFUS_ACCES =
  "Ce compte n’a pas accès à la console trame. Elle est réservée à l’équipe trame (rôle plateforme super admin ou support). Les comptes des espaces se connectent sur l’application web.";

/** Vérifie qu'une adresse correspond à un compte console, sans révéler plus que nécessaire. */
export async function consoleAccount(email: string) {
  const [u] = await db
    .select({ id: userTable.id, name: userTable.name, email: userTable.email, role: userTable.role, banned: userTable.banned, twoFactorEnabled: userTable.twoFactorEnabled })
    .from(userTable)
    .where(eq(userTable.email, email.trim().toLowerCase()))
    .limit(1);
  if (!u) return { user: null, role: null } as const;
  return { user: u, role: consoleRoleOf(u) } as const;
}

export async function logRefusal(email: string, reason: string) {
  await audit({ user: { id: null, name: email }, role: "anonyme" }, "Tentative de connexion refusée", { result: "bloque", meta: { email, raison: reason } });
}

/** Retrouve la session créée pour un jeton, ou la plus récente de l'utilisateur. */
export async function findSession(token: string | null | undefined, userId: string) {
  if (token) {
    const [s] = await db.select().from(sessionTable).where(eq(sessionTable.token, token)).limit(1);
    if (s) return s;
  }
  const [s] = await db.select().from(sessionTable).where(eq(sessionTable.userId, userId)).orderBy(desc(sessionTable.updatedAt)).limit(1);
  return s ?? null;
}

export async function completeLogin(s: { id: string; expiresAt: Date; userId: string }, how: "totp" | "plus-tard", actor: { id: string; name: string; role: string }) {
  await markSession(how === "totp" ? TWO_FA_MARK(s.id) : TWO_FA_LATER(s.id), s.id, s.expiresAt);
  await audit({ user: { id: actor.id, name: actor.name }, role: actor.role }, "Connexion à la console", {
    meta: { double_facteur: how === "totp" ? "vérifié" : "reporté (développement)" },
  });
}
