import type { NotificationItem } from "@api/types";

/** Écrans de l'app vers lesquels une notification peut mener. */
const ROUTES = ["/absences", "/planning", "/notes", "/documents", "/messages", "/boost", "/cyclone", "/emargement", "/tuteur", "/tuteur/livret", "/direction", "/direction/validations", "/formateur", "/formateur/appel", "/formateur/notes", "/profil"];

/** Traduit un lien de notification (souvent un chemin du site web) en écran de l'app. */
export function mobileHref(n: Pick<NotificationItem, "href" | "kind" | "title">): string | null {
  const h = (n.href ?? "").split("?")[0].replace(/\/$/, "");
  if (ROUTES.includes(h)) return h;
  if (/absence|assiduit/i.test(h + n.title)) return "/absences";
  if (/note|resultat|releve/i.test(h)) return "/notes";
  if (/document|livret|contrat|cerfa/i.test(h)) return "/documents";
  if (/planning|cours|salle/i.test(h + n.title)) return "/planning";
  if (/message/i.test(h)) return "/messages";
  if (/cyclon/i.test(h + n.title)) return "/cyclone";
  return null;
}

