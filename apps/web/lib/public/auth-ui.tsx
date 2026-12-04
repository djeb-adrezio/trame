import { Logo } from "@trame/ui";
import Link from "next/link";
import type { ReactNode } from "react";

/** Écran d'authentification centré (maquettes CodeOTP, LienMagique, ChoixEspace). */
export function AuthScreen({ children, width = 460, top, footer, align = "center" }: {
  children: ReactNode; width?: number; top?: ReactNode; footer?: ReactNode; align?: "center" | "start";
}) {
  return (
    <div className="t-root" style={{ minHeight: "100vh", background: "var(--bg-2)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: align === "center" ? "center" : "flex-start", padding: "40px 20px", gap: 24 }}>
      {top ?? <Link href="/" aria-label="trame, accueil" style={{ color: "inherit" }}><Logo /></Link>}
      <main className="card" style={{ width: "100%", maxWidth: width, padding: 32, gap: 20, boxShadow: "var(--sh-2)" }}>
        {children}
      </main>
      {footer}
    </div>
  );
}

/** Pictogrammes des fournisseurs d'identité (couleurs officielles). */
export function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

export function MicrosoftIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 22 22" aria-hidden="true">
      <rect width="10" height="10" fill="#F25022" /><rect x="12" width="10" height="10" fill="#7FBA00" />
      <rect y="12" width="10" height="10" fill="#00A4EF" /><rect x="12" y="12" width="10" height="10" fill="#FFB900" />
    </svg>
  );
}

/** Traduit les codes d'erreur Better Auth renvoyés au client. */
export function authErrorMessage(err: { code?: string; message?: string; status?: number } | null | undefined, fallback = "Une erreur est survenue. Réessayez dans un instant."): string {
  if (!err) return fallback;
  const code = (err.code ?? "").toUpperCase();
  const map: Record<string, string> = {
    INVALID_EMAIL_OR_PASSWORD: "Adresse e-mail ou mot de passe incorrect.",
    INVALID_EMAIL: "Adresse e-mail invalide.",
    INVALID_PASSWORD: "Mot de passe incorrect.",
    INVALID_OTP: "Ce code est incorrect. Vérifiez-le ou demandez-en un nouveau.",
    OTP_EXPIRED: "Ce code a expiré. Demandez-en un nouveau.",
    TOO_MANY_ATTEMPTS: "Trop d'essais pour ce code. Demandez-en un nouveau.",
    INVALID_TOKEN: "Ce lien n'est plus valable. Demandez-en un nouveau.",
    USER_NOT_FOUND: "Aucun compte n'est associé à cette adresse.",
    PASSWORD_TOO_SHORT: "Le mot de passe doit contenir au moins 8 caractères.",
    PASSWORD_TOO_LONG: "Le mot de passe est trop long.",
    USER_ALREADY_EXISTS: "Un compte existe déjà avec cette adresse.",
    CREDENTIAL_ACCOUNT_NOT_FOUND: "Ce compte n'a pas de mot de passe : connectez-vous avec un code reçu par e-mail.",
    EMAIL_NOT_VERIFIED: "Adresse e-mail non vérifiée.",
    BANNED_USER: "Ce compte est suspendu. Contactez le support trame.",
    INVITATION_NOT_FOUND: "Invitation introuvable ou déjà utilisée.",
    YOU_ARE_NOT_THE_RECIPIENT_OF_THE_INVITATION: "Cette invitation a été envoyée à une autre adresse.",
    USER_IS_NOT_A_MEMBER_OF_THE_ORGANIZATION: "Vous n'êtes pas membre de cet espace.",
  };
  if (map[code]) return map[code];
  if (err.status === 429) return "Trop de tentatives. Patientez une minute avant de réessayer.";
  return fallback;
}
