/**
 * Référentiel national qualité (Qualiopi) : 7 critères, 32 indicateurs.
 * `cfa: true` = indicateur spécifique aux CFA (apprentissage).
 * `source` = étape du Fil ou module qui produit automatiquement des preuves.
 */
export const QUALIOPI_CRITERIA = [
  { n: 1, title: "Information du public" },
  { n: 2, title: "Objectifs et adaptation des prestations" },
  { n: 3, title: "Accueil, accompagnement, suivi et évaluation" },
  { n: 4, title: "Moyens pédagogiques, techniques et d'encadrement" },
  { n: 5, title: "Qualification et développement des compétences des personnels" },
  { n: 6, title: "Inscription dans l'environnement professionnel" },
  { n: 7, title: "Recueil et prise en compte des appréciations et réclamations" },
] as const;

export type QualiopiIndicator = { n: number; criterion: number; title: string; cfa?: boolean; source: string };

export const QUALIOPI_INDICATORS: QualiopiIndicator[] = [
  { n: 1, criterion: 1, title: "Information accessible sur les prestations, délais d'accès, tarifs, contacts et accessibilité", source: "catalogue" },
  { n: 2, criterion: 1, title: "Indicateurs de résultats adaptés à la nature des prestations", source: "catalogue" },
  { n: 3, criterion: 1, title: "Taux d'obtention des certifications, équivalences, passerelles, suites de parcours et débouchés", source: "examens" },
  { n: 4, criterion: 2, title: "Analyse du besoin du bénéficiaire", source: "candidature" },
  { n: 5, criterion: 2, title: "Objectifs opérationnels et évaluables", source: "catalogue" },
  { n: 6, criterion: 2, title: "Contenus et modalités de mise en œuvre adaptés aux objectifs et aux publics", source: "catalogue" },
  { n: 7, criterion: 2, title: "Adéquation du contenu aux exigences de la certification visée", source: "catalogue" },
  { n: 8, criterion: 2, title: "Positionnement et évaluation des acquis à l'entrée", source: "candidature" },
  { n: 9, criterion: 3, title: "Information des publics sur les conditions de déroulement", source: "documents" },
  { n: 10, criterion: 3, title: "Adaptation de la prestation, accompagnement et suivi", source: "suivi" },
  { n: 11, criterion: 3, title: "Évaluation de l'atteinte des objectifs par les bénéficiaires", source: "evaluations" },
  { n: 12, criterion: 3, title: "Engagement des bénéficiaires et prévention des ruptures de parcours", source: "emargement" },
  { n: 13, criterion: 3, title: "Coordination entre le centre et l'entreprise (alternance)", source: "livret", cfa: true },
  { n: 14, criterion: 3, title: "Exercice de la citoyenneté des apprentis", source: "documents", cfa: true },
  { n: 15, criterion: 3, title: "Information des apprentis sur leurs droits et devoirs", source: "documents", cfa: true },
  { n: 16, criterion: 3, title: "Conditions de présentation aux certifications", source: "examens" },
  { n: 17, criterion: 4, title: "Moyens humains et techniques adaptés, environnement approprié", source: "planning" },
  { n: 18, criterion: 4, title: "Coordination des intervenants internes et externes", source: "planning" },
  { n: 19, criterion: 4, title: "Ressources pédagogiques mises à disposition", source: "catalogue" },
  { n: 20, criterion: 4, title: "Personnels dédiés : référents handicap, mobilité, conseil de perfectionnement", source: "parametres", cfa: true },
  { n: 21, criterion: 5, title: "Compétences des personnels pour leurs missions", source: "equipe" },
  { n: 22, criterion: 5, title: "Développement des compétences des salariés", source: "equipe" },
  { n: 23, criterion: 6, title: "Veille légale et réglementaire", source: "veille" },
  { n: 24, criterion: 6, title: "Veille sur les emplois, métiers et compétences", source: "veille" },
  { n: 25, criterion: 6, title: "Veille sur les innovations pédagogiques et technologiques", source: "veille" },
  { n: 26, criterion: 6, title: "Mobilisation des expertises et réseaux pour le handicap", source: "parametres" },
  { n: 27, criterion: 6, title: "Conformité de la sous-traitance et du portage salarial", source: "parametres" },
  { n: 28, criterion: 6, title: "Réseau de partenaires pour les formations en situation de travail", source: "entreprises" },
  { n: 29, criterion: 6, title: "Insertion professionnelle et poursuite d'études", source: "certification", cfa: true },
  { n: 30, criterion: 7, title: "Recueil des appréciations des parties prenantes", source: "enquetes" },
  { n: 31, criterion: 7, title: "Traitement des difficultés, réclamations et aléas", source: "reclamations" },
  { n: 32, criterion: 7, title: "Mesures d'amélioration continue", source: "amelioration" },
];

export function indicatorsFor(orgType: "cfa" | "of" | "cfa_of") {
  return orgType === "of" ? QUALIOPI_INDICATORS.filter((i) => !i.cfa) : QUALIOPI_INDICATORS;
}
