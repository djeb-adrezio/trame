/**
 * Rôles des membres d'un espace (plugin organization de Better Auth).
 * Les rôles « équipe » gèrent l'espace ; les autres n'accèdent qu'à leur portail.
 */
import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements, memberAc, ownerAc } from "better-auth/plugins/organization/access";

export const statement = {
  ...defaultStatements,
  apprenant: ["read", "write", "delete"],
  formation: ["read", "write", "publish"],
  contrat: ["read", "write", "deposit"],
  note: ["read", "write"],
  facture: ["read", "write"],
  qualiopi: ["read", "write"],
} as const;

export const ac = createAccessControl(statement);

const staff = {
  ...adminAc.statements,
  apprenant: ["read", "write", "delete"],
  formation: ["read", "write", "publish"],
  contrat: ["read", "write", "deposit"],
  note: ["read", "write"],
  facture: ["read", "write"],
  qualiopi: ["read", "write"],
} as const;

export const roles = {
  owner: ac.newRole({ ...ownerAc.statements, ...staff }),
  direction: ac.newRole(staff),
  pedagogie: ac.newRole({ ...memberAc.statements, apprenant: ["read", "write"], formation: ["read", "write", "publish"], note: ["read", "write"], qualiopi: ["read", "write"] }),
  relations_entreprises: ac.newRole({ ...memberAc.statements, apprenant: ["read", "write"], contrat: ["read", "write", "deposit"], formation: ["read"] }),
  scolarite: ac.newRole({ ...memberAc.statements, apprenant: ["read", "write"], contrat: ["read", "write", "deposit"], facture: ["read", "write"], formation: ["read"], note: ["read"] }),
  qualite: ac.newRole({ ...memberAc.statements, apprenant: ["read"], formation: ["read"], qualiopi: ["read", "write"] }),
  handicap: ac.newRole({ ...memberAc.statements, apprenant: ["read", "write"] }),
  formateur: ac.newRole({ ...memberAc.statements, note: ["read", "write"] }),
  apprenant: ac.newRole({ ...memberAc.statements }),
  tuteur: ac.newRole({ ...memberAc.statements }),
  candidat: ac.newRole({ ...memberAc.statements }),
  // rôles par défaut conservés pour compatibilité
  admin: ac.newRole({ ...adminAc.statements, ...staff }),
  member: ac.newRole({ ...memberAc.statements }),
};

/* ---------- Rôles plateforme (plugin admin : table user.role) ---------- */
import {
  adminAc as platformAdminAc, defaultStatements as platformStatements, userAc as platformUserAc,
} from "better-auth/plugins/admin/access";

export const platformAc = createAccessControl(platformStatements);
export const platformRoles = {
  /** Équipe trame : accès complet à la console. */
  superadmin: platformAc.newRole(platformAdminAc.statements),
  /** Support trame : consultation et usurpation d'identité pour dépanner. */
  support: platformAc.newRole({ user: ["list", "impersonate"], session: ["list"] }),
  /** Tout utilisateur d'un espace. */
  user: platformAc.newRole(platformUserAc.statements),
};
export const PLATFORM_ADMIN_ROLES = ["superadmin", "support"] as const;
