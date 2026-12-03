/**
 * LE FIL — le parcours unique d'une personne, du catalogue au diplôme.
 * Chaque apprenant (prospect, candidat, apprenti, stagiaire, diplômé)
 * est UNE seule fiche qui avance d'étape en étape.
 */
export const FIL_STEPS = [
  { key: "decouverte", label: "Découverte", short: "Découverte", description: "A consulté le catalogue public" },
  { key: "preinscription", label: "Pré-inscription", short: "Pré-inscr.", description: "Formulaire de pré-inscription envoyé" },
  { key: "candidature", label: "Candidature", short: "Candidature", description: "Dossier, test de positionnement, entretien" },
  { key: "admission", label: "Admission", short: "Admission", description: "Admis·e dans la formation" },
  { key: "entreprise", label: "Entreprise", short: "Entreprise", description: "Recherche ou choix de l'employeur" },
  { key: "contrat", label: "Contrat", short: "Contrat", description: "CERFA / convention, dépôt et prise en charge" },
  { key: "formation", label: "Formation", short: "Formation", description: "Cours, émargement, notes, suivi en entreprise" },
  { key: "examen", label: "Examen", short: "Examen", description: "Épreuves, jury, PV de session" },
  { key: "certification", label: "Certification", short: "Certifié", description: "Relevé de notes, diplôme, enquête à froid" },
] as const;

export type FilStepKey = (typeof FIL_STEPS)[number]["key"];
export const FIL_KEYS = FIL_STEPS.map((s) => s.key) as unknown as [FilStepKey, ...FilStepKey[]];

export function filIndex(step: FilStepKey): number {
  return FIL_STEPS.findIndex((s) => s.key === step);
}

export function filStep(step: FilStepKey) {
  return FIL_STEPS[filIndex(step)] ?? FIL_STEPS[0];
}

export function nextFilStep(step: FilStepKey): FilStepKey | null {
  const i = filIndex(step);
  return i >= 0 && i < FIL_STEPS.length - 1 ? FIL_STEPS[i + 1].key : null;
}

/** État d'une étape pour l'affichage du composant « Le Fil ». */
export type FilNodeState = "done" | "now" | "alert" | "todo";

export function filStates(current: FilStepKey, alert = false): { key: FilStepKey; label: string; state: FilNodeState }[] {
  const ci = filIndex(current);
  return FIL_STEPS.map((s, i) => ({
    key: s.key,
    label: s.label,
    state: i < ci ? "done" : i === ci ? (alert ? "alert" : "now") : "todo",
  }));
}

/** Prochaine action attendue pour faire avancer quelqu'un sur le Fil. */
export const FIL_NEXT_ACTION: Record<FilStepKey, string> = {
  decouverte: "Inviter à se pré-inscrire",
  preinscription: "Compléter le dossier de candidature",
  candidature: "Passer le test et l'entretien",
  admission: "Trouver une entreprise d'accueil",
  entreprise: "Établir le contrat",
  contrat: "Déposer le contrat auprès du financeur",
  formation: "Suivre l'assiduité et les évaluations",
  examen: "Délibérer et publier les résultats",
  certification: "Envoyer l'enquête à froid",
};
