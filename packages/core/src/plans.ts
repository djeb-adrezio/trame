/** Offres commerciales de trame (proposition de départ, modifiable). */
export const PLANS = {
  essai: { label: "Essai", priceCents: 0, learners: 150, seats: 10, boost: 2000, desktop: 3 },
  essentiel: { label: "Essentiel", priceCents: 14900, learners: 150, seats: 10, boost: 2000, desktop: 3 },
  pro: { label: "Pro", priceCents: 34900, learners: 600, seats: 40, boost: 8000, desktop: 15 },
  reseau: { label: "Réseau", priceCents: 0, learners: 0, seats: 0, boost: 0, desktop: 60 },
} as const;
export type Plan = keyof typeof PLANS;

export const MODULES = {
  catalogue: "Catalogue public & pré-inscription",
  recrutement: "Recrutement & CRM",
  contrats: "Contrats, conventions & OPCO",
  planning: "Planning & salles",
  emargement: "Émargement",
  evaluations: "Évaluations & notes",
  examens: "Examens & PV",
  qualiopi: "Qualiopi",
  facturation: "Facturation & BPF",
  desktop: "Application desktop",
  boost_plus: "Boost+ (quota étendu)",
  marque_blanche: "Marque blanche",
  sms: "Packs SMS",
  api: "API & webhooks",
} as const;
export type ModuleKey = keyof typeof MODULES;

export const DEFAULT_MODULES: Record<Plan, ModuleKey[]> = {
  essai: ["catalogue", "recrutement", "contrats", "planning", "emargement", "evaluations", "examens", "qualiopi", "facturation", "desktop"],
  essentiel: ["catalogue", "recrutement", "contrats", "planning", "emargement", "evaluations", "examens", "facturation"],
  pro: ["catalogue", "recrutement", "contrats", "planning", "emargement", "evaluations", "examens", "qualiopi", "facturation", "desktop"],
  reseau: ["catalogue", "recrutement", "contrats", "planning", "emargement", "evaluations", "examens", "qualiopi", "facturation", "desktop", "marque_blanche", "api"],
};

export const TENANT_STATUSES = {
  actif: "Actif",
  essai: "Essai",
  impaye: "Impayé",
  lecture_seule: "Lecture seule",
  suspendu: "Suspendu",
} as const;
export type TenantStatus = keyof typeof TENANT_STATUSES;

/** Génère une clé de licence lisible : TRM-XXXX-XXXX-XXXX (sans caractères ambigus). */
export function generateLicenceKey(prefix = "TRM", random: () => number = Math.random): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const block = () => Array.from({ length: 4 }, () => alphabet[Math.floor(random() * alphabet.length)]).join("");
  return `${prefix}-${block()}-${block()}-${block()}`;
}
