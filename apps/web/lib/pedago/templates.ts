/**
 * Modèles de documents : variables {{prenom}}… et rendu du texte.
 * Sans dépendance serveur (l'aperçu en direct de l'éditeur l'utilise aussi).
 */

export const TEMPLATE_VARIABLES: Array<{ key: string; label: string; example: string }> = [
  { key: "prenom", label: "Prénom", example: "Kévin" },
  { key: "nom", label: "Nom", example: "Payet" },
  { key: "nom_complet", label: "Prénom et nom", example: "Kévin Payet" },
  { key: "email", label: "E-mail", example: "kevin.payet@exemple.re" },
  { key: "formation", label: "Formation", example: "Titre Pro Développeur Web et Web Mobile" },
  { key: "rncp", label: "Code RNCP", example: "RNCP37674" },
  { key: "certificateur", label: "Certificateur", example: "Ministère du Travail" },
  { key: "session", label: "Session", example: "Développeur Web 2026-2028" },
  { key: "date_debut", label: "Début de session", example: "1er septembre 2026" },
  { key: "date_fin", label: "Fin de session", example: "30 juin 2028" },
  { key: "heures", label: "Heures réalisées", example: "420" },
  { key: "entreprise", label: "Entreprise", example: "Batimax Océan Indien" },
  { key: "centre", label: "Centre", example: "Lékol Pro" },
  { key: "site", label: "Site", example: "Campus de Saint-Denis" },
  { key: "ville", label: "Ville", example: "Saint-Denis" },
  { key: "adresse", label: "Adresse du centre", example: "16 rue Juliette Dodu, Saint-Denis" },
  { key: "siret", label: "SIRET", example: "534 673 413 00020" },
  { key: "nda", label: "N° de déclaration d'activité", example: "98 97 49910 97" },
  { key: "signataire", label: "Signataire", example: "Murielle Payet" },
  { key: "date", label: "Date (événement)", example: "8 décembre 2026" },
  { key: "heure", label: "Heure (événement)", example: "8 h 30" },
  { key: "aujourdhui", label: "Date du jour", example: "4 décembre 2026" },
];

export const DOC_KINDS: Array<{ key: string; label: string }> = [
  { key: "convocation", label: "Convocation" },
  { key: "attestation", label: "Attestation" },
  { key: "certificat_realisation", label: "Certificat de réalisation" },
  { key: "convention", label: "Convention" },
  { key: "reglement", label: "Règlement intérieur" },
  { key: "programme", label: "Programme" },
  { key: "livret", label: "Livret" },
  { key: "cerfa", label: "CERFA" },
  { key: "justificatif", label: "Justificatif" },
  { key: "pv", label: "Procès-verbal" },
  { key: "releve", label: "Relevé de notes" },
];

export const DOC_KIND_LABEL: Record<string, string> = Object.fromEntries(DOC_KINDS.map((k) => [k.key, k.label]));

export const DOC_STATUS_LABEL: Record<string, string> = {
  genere: "Généré",
  a_signer: "À signer",
  signe: "Signé",
  archive: "Archivé",
};

/** Variables présentes dans un modèle. */
export function variablesIn(body: string): string[] {
  return [...new Set([...body.matchAll(/\{\{\s*([a-z_]+)\s*\}\}/gi)].map((m) => m[1]!.toLowerCase()))];
}

/** Variables inconnues (fautes de frappe) d'un modèle. */
export function unknownVariables(body: string): string[] {
  const known = new Set(TEMPLATE_VARIABLES.map((v) => v.key));
  return variablesIn(body).filter((v) => !known.has(v));
}

/** Remplace les variables ; une valeur absente devient « … » pour rester visible à la relecture. */
export function renderTemplate(body: string, vars: Record<string, string | null | undefined>): string {
  return body.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_m, k: string) => {
    const v = vars[k.toLowerCase()];
    return v === null || v === undefined || v === "" ? "…" : v;
  });
}

/** Exemple de rendu (aperçu de l'éditeur). */
export const SAMPLE_VARS: Record<string, string> = Object.fromEntries(TEMPLATE_VARIABLES.map((v) => [v.key, v.example]));

/** Modèles standard proposés à un espace qui n'en a pas encore. */
export const STANDARD_TEMPLATES: Array<{ kind: string; name: string; body: string }> = [
  {
    kind: "convocation",
    name: "Convocation à la formation",
    body: `Bonjour {{prenom}},

Nous avons le plaisir de vous confirmer votre inscription à la formation « {{formation}} » ({{session}}).

La formation débute le {{date_debut}} et se termine le {{date_fin}}. Rendez-vous le premier jour au {{site}}, {{ville}}.

Merci de vous munir d'une pièce d'identité. Pour toute question, ou si vous avez besoin d'un aménagement (situation de handicap), contactez notre équipe.

L'équipe {{centre}}`,
  },
  {
    kind: "attestation",
    name: "Attestation d'assiduité",
    body: `Je soussigné(e) {{signataire}}, pour {{centre}} (SIRET {{siret}}, déclaration d'activité n° {{nda}}), atteste que {{prenom}} {{nom}} suit la formation « {{formation}} » depuis le {{date_debut}}.

À la date du {{aujourdhui}}, {{prenom}} a suivi {{heures}} heures de formation.

Attestation délivrée pour servir et valoir ce que de droit.`,
  },
  {
    kind: "certificat_realisation",
    name: "Certificat de réalisation",
    body: `Je soussigné(e) {{signataire}}, représentant légal du dispensateur de l'action concourant au développement des compétences {{centre}} (SIRET {{siret}}, déclaration d'activité n° {{nda}}), atteste que :

{{prenom}} {{nom}}, salarié(e) de l'entreprise {{entreprise}},

a suivi l'action « {{formation}} » ({{rncp}}) du {{date_debut}} au {{date_fin}}, pour une durée réalisée de {{heures}} heures.

Nature de l'action : action de formation par apprentissage (article L. 6313-1 du Code du travail).

Fait à {{ville}}, le {{aujourdhui}}.`,
  },
];
