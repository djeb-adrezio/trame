/**
 * Rôles d'un membre au sein d'un espace (centre de formation).
 * Le rôle décide de l'application et du portail ouverts après connexion.
 */
export const ROLES = {
  owner: { label: "Propriétaire de l'espace", area: "app" },
  direction: { label: "Direction", area: "app" },
  pedagogie: { label: "Responsable pédagogique", area: "app" },
  relations_entreprises: { label: "Relations entreprises", area: "app" },
  scolarite: { label: "Scolarité / administratif", area: "app" },
  qualite: { label: "Référent qualité", area: "app" },
  handicap: { label: "Référent handicap", area: "app" },
  formateur: { label: "Formateur", area: "formateur" },
  apprenant: { label: "Apprenant / stagiaire", area: "apprenant" },
  tuteur: { label: "Maître d'apprentissage / tuteur", area: "entreprise" },
  candidat: { label: "Candidat", area: "candidat" },
} as const;

export type Role = keyof typeof ROLES;
export type RoleArea = (typeof ROLES)[Role]["area"];
export const ROLE_KEYS = Object.keys(ROLES) as Role[];
export const STAFF_ROLES: Role[] = ["owner", "direction", "pedagogie", "relations_entreprises", "scolarite", "qualite", "handicap"];

export function isStaff(role: string | null | undefined): boolean {
  return !!role && (STAFF_ROLES as string[]).includes(role);
}

export function roleLabel(role: string | null | undefined): string {
  return (role && (ROLES as Record<string, { label: string }>)[role]?.label) || "Membre";
}

/** Chemin d'accueil après connexion, selon le rôle. */
export function homePathForRole(role: string | null | undefined): string {
  const area = role ? (ROLES as Record<string, { area: RoleArea }>)[role]?.area : undefined;
  switch (area) {
    case "app": return "/app";
    case "formateur": return "/portail/formateur";
    case "apprenant": return "/portail/apprenant";
    case "entreprise": return "/portail/entreprise";
    case "candidat": return "/portail/candidat";
    default: return "/espaces";
  }
}
