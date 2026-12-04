/**
 * Champs du CERFA FA13 (contrat d'apprentissage) tels que stockés dans `contract.cerfaData`.
 * Utilisable côté client et serveur. Les clés techniques commençant par « _ » sont réservées
 * (`_boost_fields`, `_boost_warnings`, `_boost_at`).
 */
export type CerfaField = { key: string; label: string; type?: "text" | "date" | "email" | "tel" | "number"; hint?: string; wide?: boolean; required?: boolean };
export type CerfaSection = { key: string; title: string; fields: CerfaField[] };

export const CERFA_SECTIONS: CerfaSection[] = [
  { key: "employeur", title: "L'employeur", fields: [
    { key: "employeur_raison_sociale", label: "Raison sociale", required: true, wide: true },
    { key: "employeur_siret", label: "N° SIRET de l'établissement", required: true, hint: "14 chiffres" },
    { key: "employeur_type", label: "Type d'employeur", hint: "Privé ou public" },
    { key: "employeur_adresse", label: "Adresse de l'établissement", wide: true },
    { key: "employeur_code_naf", label: "Code activité (NAF)" },
    { key: "employeur_effectif", label: "Effectif salarié", type: "number" },
    { key: "employeur_idcc", label: "Code IDCC de la convention collective" },
    { key: "employeur_telephone", label: "Téléphone", type: "tel" },
    { key: "employeur_email", label: "Courriel", type: "email" },
  ] },
  { key: "apprenti", title: "L'apprenti(e)", fields: [
    { key: "apprenti_nom", label: "Nom de naissance", required: true },
    { key: "apprenti_prenom", label: "Prénom", required: true },
    { key: "apprenti_date_naissance", label: "Date de naissance", type: "date", required: true },
    { key: "apprenti_adresse", label: "Adresse", wide: true },
    { key: "apprenti_email", label: "Courriel", type: "email" },
    { key: "apprenti_telephone", label: "Téléphone", type: "tel" },
    { key: "apprenti_situation_avant", label: "Situation avant le contrat" },
    { key: "apprenti_dernier_diplome", label: "Dernier diplôme obtenu" },
    { key: "apprenti_rqth", label: "Reconnaissance travailleur handicapé (RQTH)", hint: "Oui / Non" },
  ] },
  { key: "maitre", title: "Le maître d'apprentissage", fields: [
    { key: "maitre_nom", label: "Nom", required: true },
    { key: "maitre_prenom", label: "Prénom", required: true },
    { key: "maitre_emploi", label: "Emploi occupé" },
    { key: "maitre_diplome", label: "Diplôme ou titre le plus élevé", hint: "Pièce à demander à l'employeur" },
    { key: "maitre_experience", label: "Années d'expérience dans le métier", type: "number" },
    { key: "maitre_email", label: "Courriel", type: "email" },
  ] },
  { key: "contrat", title: "Le contrat", fields: [
    { key: "contrat_type", label: "Type de contrat", hint: "Contrat initial, succession, avenant…" },
    { key: "contrat_date_conclusion", label: "Date de conclusion", type: "date" },
    { key: "contrat_date_debut", label: "Début d'exécution", type: "date", required: true },
    { key: "contrat_date_fin", label: "Fin du contrat", type: "date", required: true },
    { key: "contrat_fin_periode_essai", label: "Fin de la période d'essai", type: "date" },
    { key: "contrat_duree_hebdo", label: "Durée hebdomadaire (heures)", type: "number" },
    { key: "contrat_remuneration_pct", label: "Rémunération 1ʳᵉ année (% du SMIC)", type: "number" },
    { key: "contrat_salaire_brut", label: "Salaire brut mensuel à l'embauche (€)" },
  ] },
  { key: "formation", title: "La formation", fields: [
    { key: "formation_cfa_nom", label: "CFA responsable", wide: true },
    { key: "formation_cfa_uai", label: "N° UAI du CFA" },
    { key: "formation_cfa_siret", label: "SIRET du CFA" },
    { key: "formation_diplome", label: "Diplôme ou titre visé", required: true, wide: true },
    { key: "formation_rncp", label: "Code RNCP" },
    { key: "formation_heures", label: "Durée de la formation (heures)", type: "number" },
    { key: "formation_date_debut", label: "Début de la formation", type: "date" },
    { key: "formation_date_fin", label: "Fin des épreuves", type: "date" },
    { key: "formation_lieu", label: "Lieu principal de formation", wide: true },
  ] },
];

export const CERFA_KEYS = CERFA_SECTIONS.flatMap((s) => s.fields.map((f) => f.key));
export const CERFA_REQUIRED = CERFA_SECTIONS.flatMap((s) => s.fields.filter((f) => f.required).map((f) => f.key));

export function cerfaFieldLabel(key: string): string {
  for (const s of CERFA_SECTIONS) for (const f of s.fields) if (f.key === key) return f.label;
  return key;
}

/** Lit les métadonnées Boost stockées dans `cerfaData`. */
export function cerfaMeta(data: Record<string, string> | null | undefined) {
  const d = data ?? {};
  let warnings: string[] = [];
  try { warnings = d._boost_warnings ? (JSON.parse(d._boost_warnings) as string[]) : []; } catch { warnings = []; }
  return {
    boostFields: new Set((d._boost_fields ?? "").split(",").filter(Boolean)),
    warnings,
    boostAt: d._boost_at ?? null,
    filled: CERFA_KEYS.filter((k) => (d[k] ?? "").trim() !== "").length,
    total: CERFA_KEYS.length,
    missingRequired: CERFA_REQUIRED.filter((k) => (d[k] ?? "").trim() === ""),
  };
}

/** Échéancier indicatif de prise en charge NPEC (1ʳᵉ année), ajustable selon l'OPCO. */
export const NPEC_SCHEDULE = [
  { label: "Avance au démarrage", when: "à l'accord", months: 0, share: 0.4 },
  { label: "2ᵉ échéance", when: "à 7 mois", months: 7, share: 0.3 },
  { label: "3ᵉ échéance", when: "à 10 mois", months: 10, share: 0.2 },
  { label: "Solde de l'année", when: "à 12 mois", months: 12, share: 0.1 },
] as const;
