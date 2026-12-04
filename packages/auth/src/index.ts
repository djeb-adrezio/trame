/**
 * Configuration Better Auth partagée.
 * - app « web »   : centres, apprenants, entreprises, formateurs (+ desktop et mobile)
 * - app « admin » : console Super Admin (cookies séparés, sessions courtes, 2FA)
 *
 * Méthodes : code à usage unique par e-mail (OTP), lien magique,
 * Google, Microsoft, e-mail + mot de passe.
 */
import { expo } from "@better-auth/expo";
import { eq, getDb } from "@trame/db";
import * as schema from "@trame/db/schema";
import { env } from "@trame/env";
import { betterAuth, type BetterAuthOptions } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { admin, emailOTP, magicLink, organization, twoFactor } from "better-auth/plugins";
import { emails } from "./email";
import { ac, platformAc, platformRoles, roles } from "./permissions";

export { emails, sendEmail } from "./email";

type App = "web" | "admin";

function socialProviders(): BetterAuthOptions["socialProviders"] {
  const p: NonNullable<BetterAuthOptions["socialProviders"]> = {};
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) {
    p.google = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, prompt: "select_account" };
  }
  if (env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET) {
    p.microsoft = { clientId: env.MICROSOFT_CLIENT_ID, clientSecret: env.MICROSOFT_CLIENT_SECRET, tenantId: env.MICROSOFT_TENANT_ID, prompt: "select_account" };
  }
  return p;
}

export function enabledSocialProviders() {
  return { google: !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET), microsoft: !!(env.MICROSOFT_CLIENT_ID && env.MICROSOFT_CLIENT_SECRET) };
}

export function createAuth(app: App = "web") {
  const isAdmin = app === "admin";
  const baseURL = isAdmin ? env.ADMIN_URL : env.WEB_URL;

  return betterAuth({
    appName: isAdmin ? "trame Console" : "trame",
    baseURL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(getDb(), { provider: "pg", schema }),
    trustedOrigins: [
      env.WEB_URL, env.ADMIN_URL,
      "http://localhost:3000", "http://localhost:3001",
      "tauri://localhost", "http://tauri.localhost", "https://tauri.localhost",
      "trame://", "exp://",
    ],
    advanced: {
      cookiePrefix: isAdmin ? "trame-console" : "trame",
      database: { generateId: () => crypto.randomUUID() },
    },
    session: {
      expiresIn: isAdmin ? 60 * 60 * 8 : 60 * 60 * 24 * 30,
      updateAge: isAdmin ? 60 * 15 : 60 * 60 * 24,
      cookieCache: { enabled: true, maxAge: 60 * 5 },
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      requireEmailVerification: false,
      sendResetPassword: async ({ user, url }) => { await emails.resetPassword(user.email, url); },
    },
    emailVerification: {
      sendVerificationEmail: async ({ user, url }) => { await emails.verify(user.email, url); },
    },
    socialProviders: socialProviders(),
    account: { accountLinking: { enabled: true, trustedProviders: ["google", "microsoft", "email-otp"] } },
    user: {
      additionalFields: {
        phone: { type: "string", required: false },
        locale: { type: "string", required: false, defaultValue: "fr" },
      },
    },
    rateLimit: { enabled: env.isProduction, window: 60, max: 100 },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        // la console Super Admin n'accepte que des comptes existants
        disableSignUp: isAdmin,
        async sendVerificationOTP({ email, otp, type }) { await emails.otp(email, otp, type); },
      }),
      magicLink({
        expiresIn: 600,
        disableSignUp: isAdmin,
        async sendMagicLink({ email, url }) { await emails.magicLink(email, url); },
      }),
      organization({
        ac,
        roles,
        allowUserToCreateOrganization: false,
        creatorRole: "owner",
        membershipLimit: 100000,
        invitationExpiresIn: 60 * 60 * 24 * 7,
        async sendInvitationEmail(data) {
          const url = `${env.WEB_URL}/invitation/${data.id}`;
          // Habillage aux couleurs de l'espace (logo et couleur saisis dans ses paramètres).
          const logo = data.organization.logo ?? null;
          const logoUrl = logo ? (/^https?:\/\//i.test(logo) ? logo : logo.startsWith("/") ? `${env.WEB_URL.replace(/\/+$/, "")}${logo}` : null) : null;
          const [t] = await getDb().select({ brandColor: schema.tenant.brandColor }).from(schema.tenant).where(eq(schema.tenant.id, data.organization.id)).limit(1).catch(() => []);
          await emails.invitation(data.email, data.organization.name, data.inviter.user.name, url, data.role, { name: data.organization.name, logoUrl, color: t?.brandColor ?? null });
        },
      }),
      admin({ ac: platformAc, roles: platformRoles, defaultRole: "user", adminRoles: ["superadmin", "support"], impersonationSessionDuration: 60 * 30 }),
      twoFactor({ issuer: "trame" }),
      expo(),
      nextCookies(),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
export type AuthSession = Auth["$Infer"]["Session"];
