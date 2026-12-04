/** Libellés français des valeurs stockées en base (utilisables côté client). */
import { PLANS, TENANT_STATUSES } from "@trame/core";

export const TYPE_LABEL: Record<string, string> = { cfa: "CFA", of: "Organisme de formation", cfa_of: "CFA + OF" };
export const TYPE_SHORT: Record<string, string> = { cfa: "CFA", of: "OF", cfa_of: "CFA + OF" };
export const HOSTING_LABEL: Record<string, string> = { mutualise: "Mutualisé", dedie: "Dédié · Neon" };
export const planLabel = (p: string) => (PLANS as Record<string, { label: string }>)[p]?.label ?? p;
export const statusLabel = (s: string) => (TENANT_STATUSES as Record<string, string>)[s] ?? s;

export const STATUS_TONE: Record<string, "emeraude" | "roi" | "rouge" | "mauve" | "outline" | "neutral"> = {
  actif: "emeraude", essai: "roi", impaye: "rouge", lecture_seule: "mauve", suspendu: "rouge",
};

export const INVOICE_LABEL: Record<string, string> = { payee: "Payée", en_attente: "En attente", impayee: "Impayée", avoir: "Avoir" };
export const INVOICE_TONE: Record<string, "emeraude" | "roi" | "rouge" | "outline"> = { payee: "emeraude", en_attente: "roi", impayee: "rouge", avoir: "outline" };
export const METHOD_LABEL: Record<string, string> = { carte: "Carte", sepa: "Prélèvement SEPA", virement: "Virement" };

export const LICENCE_LABEL: Record<string, string> = { active: "Active", non_activee: "Non activée", suspendue: "Suspendue", revoquee: "Révoquée", expiree: "Expirée" };
export const LICENCE_TONE: Record<string, "emeraude" | "roi" | "rouge" | "outline" | "mauve"> = { active: "emeraude", non_activee: "roi", suspendue: "rouge", revoquee: "rouge", expiree: "outline" };
export const CHANNEL_LABEL: Record<string, string> = { direct: "Vente directe", revendeur: "Revendeur", salon: "Salon", stripe: "Paiement en ligne" };

export const TICKET_STATUS: Record<string, string> = { ouvert: "Ouvert", en_cours: "En cours", resolu: "Résolu" };
export const TICKET_TONE: Record<string, "roi" | "mauve" | "emeraude"> = { ouvert: "roi", en_cours: "mauve", resolu: "emeraude" };
export const PRIORITY_LABEL: Record<string, string> = { basse: "Basse", normale: "Normale", haute: "Haute" };
export const APP_LABEL: Record<string, string> = { web: "Web", desktop: "Desktop", mobile: "Mobile" };

export const ROLE_LABEL: Record<string, string> = {
  owner: "Propriétaire", direction: "Direction", pedagogie: "Pédagogie", relations_entreprises: "Relations entreprises", scolarite: "Scolarité",
  qualite: "Qualité", handicap: "Référent handicap", formateur: "Formateur", apprenant: "Apprenant", tuteur: "Tuteur", candidat: "Candidat",
  admin: "Administrateur", member: "Membre",
};

export const SOURCE_LABEL: Record<string, string> = {
  google: "Recherche Google", direct: "Accès direct / QR codes", facebook: "Facebook", instagram: "Instagram", france_travail: "France Travail", email: "Campagnes e-mail",
};
export const DEVICE_LABEL: Record<string, string> = { mobile: "Mobile", desktop: "Ordinateur", tablet: "Tablette" };
export const REGION_CITIES: Record<string, string> = {
  Nord: "Saint-Denis, Sainte-Marie", Sud: "Saint-Pierre, Le Tampon", Ouest: "Saint-Paul, Le Port", Est: "Saint-Benoît, Saint-André",
};

export const ANNOUNCEMENT_KIND: Record<string, string> = { nouveaute: "Nouveauté", maintenance: "Maintenance", alerte: "Alerte", commercial: "Commercial" };
export const CYCLONE_LEVEL: Record<string, string> = { pre_alerte: "Pré-alerte", orange: "Alerte orange", rouge: "Alerte rouge" };

export const FEATURE_LABEL: Record<string, string> = {
  "dashboard.briefing": "Briefing du tableau de bord", "candidature.resume": "Résumé de candidature", "contrat.cerfa": "Pré-remplissage CERFA",
  "bulletin.appreciation": "Appréciations de bulletin", "qualiopi.preuves": "Suggestions Qualiopi", "message.redaction": "Rédaction de messages",
};
