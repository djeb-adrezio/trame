/** Cookie « Ouvrir directement cet espace la prochaine fois » (identifiant de l'espace). */
export const PREFERRED_SPACE_COOKIE = "trame_espace_prefere";

/** Écrit (ou efface) la préférence d'espace côté navigateur, pour un an. */
export function setPreferredSpace(orgId: string | null) {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = orgId
    ? `${PREFERRED_SPACE_COOKIE}=${encodeURIComponent(orgId)}; Path=/; Max-Age=${60 * 60 * 24 * 365}; SameSite=Lax${secure}`
    : `${PREFERRED_SPACE_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
}
