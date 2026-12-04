/**
 * Paramètre `retour` : uniquement un chemin interne (« /portail/apprenant »),
 * jamais une URL externe ni un chemin d'authentification (évite les boucles).
 */
export function safeRetour(value: string | null | undefined): string | null {
  if (!value || typeof value !== "string") return null;
  const v = value.trim();
  if (!v.startsWith("/") || v.startsWith("//") || v.startsWith("/\\")) return null;
  if (/^\/(connexion|api\/auth)(\/|\?|$)/.test(v)) return null;
  if (v.length > 300) return null;
  return v;
}

/** Ajoute `?retour=` à un chemin si une destination est fournie. */
export function withRetour(path: string, retour: string | null | undefined): string {
  const r = safeRetour(retour);
  if (!r) return path;
  return `${path}${path.includes("?") ? "&" : "?"}retour=${encodeURIComponent(r)}`;
}

/**
 * Destination après le choix d'un espace : `retour` s'il est compatible avec le rôle
 * (un apprenant n'est pas renvoyé vers /app), sinon l'accueil du rôle.
 */
export function destinationForRole(home: string, retour: string | null | undefined): string {
  const r = safeRetour(retour);
  if (!r) return home;
  if (!/^\/(app|portail)(\/|\?|$)/.test(r)) return r;
  return r === home || r.startsWith(`${home}/`) || r.startsWith(`${home}?`) ? r : home;
}
