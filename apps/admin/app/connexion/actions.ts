"use server";
import { env } from "@trame/env";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { authError, completeLogin, consoleAccount, findSession, logRefusal, REFUS_ACCES } from "@/lib/login";
import { canPostpone2fa, consoleRoleOf, getSession } from "@/lib/session";

export type LoginResult =
  | { ok: true; next: "otp" | "totp" | "setup" | "done"; message?: string }
  | { ok: false; error: string };

const emailSchema = z.string().trim().toLowerCase().email("Adresse e-mail invalide.");

async function eligible(email: string): Promise<LoginResult | null> {
  const { user, role } = await consoleAccount(email);
  if (!user || !role) {
    await logRefusal(email, user ? "compte sans rôle plateforme" : "compte inconnu");
    return { ok: false, error: REFUS_ACCES };
  }
  if (user.banned) return { ok: false, error: "Ce compte est suspendu. Contactez un super admin." };
  return null;
}

/** Étape 1 (code par e-mail) : envoi du code à usage unique. */
export async function sendOtp(rawEmail: string): Promise<LoginResult> {
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) return { ok: false, error: "Adresse e-mail invalide." };
  const refused = await eligible(parsed.data);
  if (refused) return refused;
  try {
    await auth.api.sendVerificationOTP({ body: { email: parsed.data, type: "sign-in" } });
  } catch (e) {
    return { ok: false, error: authError(e) };
  }
  return { ok: true, next: "otp", message: env.isProduction ? undefined : "En développement, le code est aussi copié dans .data/mails.jsonl." };
}

/** Étape 2 (code par e-mail) : vérification du code, puis double facteur. */
export async function verifyOtp(rawEmail: string, otp: string): Promise<LoginResult> {
  const email = emailSchema.safeParse(rawEmail);
  if (!email.success || !/^\d{6}$/.test(otp)) return { ok: false, error: "Saisissez les 6 chiffres du code." };
  const refused = await eligible(email.data);
  if (refused) return refused;
  try {
    const res = await auth.api.signInEmailOTP({ body: { email: email.data, otp }, headers: await headers() });
    const u = res.user as { email: string; role?: string | null; twoFactorEnabled?: boolean | null };
    if (!consoleRoleOf(u)) return { ok: false, error: REFUS_ACCES };
    return { ok: true, next: u.twoFactorEnabled ? "totp" : "setup" };
  } catch (e) {
    return { ok: false, error: authError(e) };
  }
}

/** Connexion par mot de passe (Better Auth impose alors lui-même le TOTP s'il est activé). */
export async function signInPassword(rawEmail: string, password: string): Promise<LoginResult> {
  const email = emailSchema.safeParse(rawEmail);
  if (!email.success || !password) return { ok: false, error: "Saisissez votre adresse e-mail et votre mot de passe." };
  const refused = await eligible(email.data);
  if (refused) return refused;
  try {
    const res = (await auth.api.signInEmail({ body: { email: email.data, password }, headers: await headers() })) as { twoFactorRedirect?: boolean; user?: { email: string; role?: string | null } };
    if (res.twoFactorRedirect) return { ok: true, next: "totp" };
    if (res.user && !consoleRoleOf(res.user)) return { ok: false, error: REFUS_ACCES };
    return { ok: true, next: "setup" };
  } catch (e) {
    return { ok: false, error: authError(e) };
  }
}

/** Code de l'application d'authentification (TOTP) ou code de secours. */
export async function verifySecondFactor(code: string, kind: "totp" | "backup" = "totp"): Promise<LoginResult> {
  const clean = code.replace(/\s+/g, "");
  if (kind === "totp" && !/^\d{6}$/.test(clean)) return { ok: false, error: "Saisissez les 6 chiffres affichés par votre application." };
  if (!clean) return { ok: false, error: "Saisissez un code de secours." };
  try {
    const h = await headers();
    const res = (kind === "totp"
      ? await auth.api.verifyTOTP({ body: { code: clean }, headers: h })
      : await auth.api.verifyBackupCode({ body: { code: clean }, headers: h })) as { token?: string; user?: { id: string; name: string; email: string; role?: string | null } };
    const u = res.user;
    if (!u || !consoleRoleOf(u)) return { ok: false, error: REFUS_ACCES };
    const s = await findSession(res.token, u.id);
    if (!s) return { ok: false, error: "Session introuvable. Recommencez la connexion." };
    await completeLogin(s, "totp", { id: u.id, name: u.name, role: u.role ?? "" });
    return { ok: true, next: "done" };
  } catch (e) {
    return { ok: false, error: authError(e) };
  }
}

/** Activation du double facteur : renvoie l'URI otpauth et les codes de secours. */
export async function enableTwoFactor(password: string): Promise<{ ok: true; totpURI: string; backupCodes: string[] } | { ok: false; error: string }> {
  const s = await getSession();
  if (!s || !consoleRoleOf(s.user as { email: string; role?: string | null })) return { ok: false, error: "Votre session a expiré. Reconnectez-vous." };
  if (!password) return { ok: false, error: "Saisissez votre mot de passe pour confirmer." };
  try {
    const res = (await auth.api.enableTwoFactor({ body: { password, issuer: "trame Console" }, headers: await headers() })) as { totpURI?: string; backupCodes?: string[] };
    if (!res.totpURI) return { ok: false, error: "Activation impossible." };
    return { ok: true, totpURI: res.totpURI, backupCodes: res.backupCodes ?? [] };
  } catch (e) {
    return { ok: false, error: authError(e) };
  }
}

/** Report de l'activation (développement uniquement, valable pour la session en cours). */
export async function postponeTwoFactor(): Promise<LoginResult> {
  if (!canPostpone2fa()) return { ok: false, error: "En production, le double facteur est obligatoire pour accéder à la console." };
  const s = await getSession();
  const role = consoleRoleOf(s?.user as { email: string; role?: string | null } | undefined);
  if (!s || !role) return { ok: false, error: "Votre session a expiré. Reconnectez-vous." };
  await completeLogin({ id: s.session.id, expiresAt: s.session.expiresAt, userId: s.user.id }, "plus-tard", { id: s.user.id, name: s.user.name, role });
  return { ok: true, next: "done" };
}
