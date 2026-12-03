/** Référentiels utiles au métier de la formation à La Réunion. */

export const MICRO_REGIONS = ["Nord", "Est", "Ouest", "Sud"] as const;
export type MicroRegion = (typeof MICRO_REGIONS)[number];

export const COMMUNES_REUNION: { name: string; region: MicroRegion }[] = [
  { name: "Saint-Denis", region: "Nord" }, { name: "Sainte-Marie", region: "Nord" }, { name: "Sainte-Suzanne", region: "Nord" },
  { name: "Saint-André", region: "Est" }, { name: "Bras-Panon", region: "Est" }, { name: "Saint-Benoît", region: "Est" },
  { name: "La Plaine-des-Palmistes", region: "Est" }, { name: "Sainte-Rose", region: "Est" }, { name: "Salazie", region: "Est" },
  { name: "Le Port", region: "Ouest" }, { name: "La Possession", region: "Ouest" }, { name: "Saint-Paul", region: "Ouest" },
  { name: "Les Trois-Bassins", region: "Ouest" }, { name: "Saint-Leu", region: "Ouest" },
  { name: "Les Avirons", region: "Sud" }, { name: "L'Étang-Salé", region: "Sud" }, { name: "Saint-Louis", region: "Sud" },
  { name: "Cilaos", region: "Sud" }, { name: "Entre-Deux", region: "Sud" }, { name: "Saint-Pierre", region: "Sud" },
  { name: "Le Tampon", region: "Sud" }, { name: "Petite-Île", region: "Sud" }, { name: "Saint-Joseph", region: "Sud" },
  { name: "Saint-Philippe", region: "Sud" },
];

export const OPCOS = [
  "AFDAS", "AKTO", "ATLAS", "Constructys", "OCAPIAT", "OPCO 2i", "OPCO Cohésion sociale",
  "OPCO Commerce", "OPCO EP", "OPCO Mobilités", "OPCO Santé",
] as const;

export const FUNDINGS = {
  opco: "OPCO (apprentissage / pro-A)",
  cpf: "CPF — Mon Compte Formation",
  region: "Région Réunion",
  france_travail: "France Travail",
  agefiph: "Agefiph",
  entreprise: "Plan de développement des compétences",
  personnel: "Financement personnel",
} as const;
export type Funding = keyof typeof FUNDINGS;

export const NIVEAUX = {
  3: "Niveau 3 (CAP, BEP)",
  4: "Niveau 4 (Bac, BP)",
  5: "Niveau 5 (Bac+2, BTS)",
  6: "Niveau 6 (Bac+3, Licence, Bachelor)",
  7: "Niveau 7 (Bac+5, Master)",
} as const;

export const DOMAINES = [
  "Commerce & vente", "Hôtellerie & restauration", "Santé & social", "Numérique", "Bâtiment & travaux publics",
  "Gestion & administration", "Tourisme", "Agriculture & environnement", "Transport & logistique", "Industrie & maintenance",
] as const;

export const CONTRACT_TYPES = {
  apprentissage: "Contrat d'apprentissage",
  professionnalisation: "Contrat de professionnalisation",
  convention: "Convention de formation",
  cpf: "Dossier CPF",
} as const;

export const CONTRACT_STATUSES = {
  brouillon: "Brouillon",
  a_signer: "À signer",
  signe: "Signé",
  depose: "Déposé",
  accepte: "Pris en charge",
  refuse: "Refusé",
  rompu: "Rompu",
} as const;

/** Niveaux de vigilance cyclonique à La Réunion. */
export const CYCLONE_LEVELS = {
  pre_alerte: { label: "Pré-alerte", tone: "roi" },
  orange: { label: "Alerte orange", tone: "rouge" },
  rouge: { label: "Alerte rouge", tone: "rouge" },
} as const;

export const TIMEZONE = "Indian/Reunion";
