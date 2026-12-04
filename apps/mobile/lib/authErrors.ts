/** Messages d'erreur Better Auth traduits pour l'interface. */
const CODES: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "Adresse e-mail ou mot de passe incorrect.",
  INVALID_EMAIL: "Cette adresse e-mail n'est pas valide.",
  INVALID_PASSWORD: "Mot de passe incorrect.",
  INVALID_OTP: "Ce code n'est pas le bon. Vérifiez le dernier e-mail reçu.",
  OTP_EXPIRED: "Ce code a expiré. Demandez-en un nouveau.",
  TOO_MANY_ATTEMPTS: "Trop d'essais : demandez un nouveau code.",
  USER_NOT_FOUND: "Aucun compte n'est associé à cette adresse.",
  EMAIL_NOT_VERIFIED: "Adresse e-mail non vérifiée.",
  USER_BANNED: "Ce compte est suspendu. Contactez votre centre de formation.",
};

export function authMessage(err: { code?: string; message?: string; status?: number } | null | undefined, fallback = "La connexion a échoué. Réessayez.") {
  if (!err) return fallback;
  if (err.code && CODES[err.code]) return CODES[err.code];
  if (err.status === 429) return "Trop de tentatives. Patientez une minute avant de réessayer.";
  if (err.status === 0 || err.message === "Network request failed") return "Connexion au serveur impossible. Vérifiez votre réseau.";
  return fallback;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
