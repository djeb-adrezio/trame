/** Nom court d'une promotion : « BTS MCO », « TP Développeur Web », « DEAS »… */
export function sessionLabel(title: string): string {
  const known: Record<string, string> = {
    "BTS Management Commercial Opérationnel": "BTS MCO", "BTS Négociation et Digitalisation de la Relation Client": "BTS NDRC",
    "BTS Gestion de la PME": "BTS GPME", "Titre Pro Développeur Web et Web Mobile": "TP Développeur Web",
    "Bachelor Responsable du Développement Commercial": "Bachelor RDC", "Titre Pro Assistant de Direction": "TP Assistant de Direction",
    "CAP Équipier Polyvalent du Commerce": "CAP EPC", "CAP Maçon": "CAP Maçon", "BP Électricien": "BP Électricien",
    "Diplôme d'État d'Aide-Soignant": "DEAS", "Titre Pro Secrétaire Assistant Médico-Social": "TP SAMS",
  };
  return known[title] ?? title;
}

