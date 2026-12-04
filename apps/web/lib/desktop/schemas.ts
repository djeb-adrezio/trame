import { attendanceStatusSchema } from "@trame/core";
import { z } from "zod";

/** Clé lisible `TRM-XXXX-XXXX-XXXX` (alphabet sans caractères ambigus, tolère minuscules et espaces). */
export const LICENCE_KEY_RE = /^TRM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function normalizeLicenceKey(input: string): string {
  const compact = input.toUpperCase().replace(/[\s_–—-]+/g, "");
  if (/^TRM[A-Z0-9]{12}$/.test(compact)) {
    return `TRM-${compact.slice(3, 7)}-${compact.slice(7, 11)}-${compact.slice(11, 15)}`;
  }
  return input.trim().toUpperCase();
}

const deviceFields = {
  deviceId: z.string({ error: "L'identifiant de l'appareil est requis." })
    .trim().min(16, "Identifiant d'appareil trop court.").max(128, "Identifiant d'appareil trop long.")
    .regex(/^[A-Za-z0-9._:-]+$/, "Identifiant d'appareil invalide."),
  deviceName: z.string({ error: "Le nom du poste est requis." }).trim().min(1, "Le nom du poste est requis.").max(120, "Le nom du poste est trop long (120 caractères au plus)."),
  os: z.string().trim().max(120, "Le nom du système est trop long.").optional(),
  appVersion: z.string().trim().max(40, "Le numéro de version est trop long.").optional(),
};

/** Espace créé automatiquement lors de la première activation d'une clé « salon / revendeur ». */
export const newTenantSchema = z.object({
  name: z.string({ error: "Le nom du centre est requis." }).trim().min(2, "Le nom du centre doit contenir au moins 2 caractères.").max(120, "Le nom du centre est trop long."),
  type: z.enum(["cfa", "of", "cfa_of"], { error: "Choisissez le type de centre : CFA, OF ou CFA + OF." }).default("of"),
  city: z.string().trim().max(80, "Le nom de la commune est trop long.").optional(),
  adminName: z.string({ error: "Le nom du responsable est requis." }).trim().min(2, "Indiquez le prénom et le nom du responsable.").max(120, "Le nom du responsable est trop long."),
  adminEmail: z.string({ error: "L'adresse e-mail du responsable est requise." }).trim().toLowerCase().max(254, "Adresse e-mail trop longue.")
    .pipe(z.email({ error: "L'adresse e-mail du responsable est invalide." })),
});

export const activateSchema = z.object({
  key: z.string({ error: "La clé de licence est requise." })
    .transform(normalizeLicenceKey)
    .pipe(z.string().regex(LICENCE_KEY_RE, "Format de clé invalide : attendu TRM-XXXX-XXXX-XXXX.")),
  ...deviceFields,
  organization: newTenantSchema.optional(),
});
export type ActivateInput = z.infer<typeof activateSchema>;

export const heartbeatSchema = z.object({
  appVersion: deviceFields.appVersion,
  deviceName: deviceFields.deviceName.optional(),
  os: deviceFields.os,
});

export const syncRecordSchema = z.object({
  /** identifiant généré sur le poste : rend la synchronisation rejouable sans doublon */
  clientId: z.string().trim().min(8, "Identifiant local invalide.").max(64, "Identifiant local invalide."),
  courseId: z.string().trim().min(1, "Le cours est requis.").max(64),
  learnerId: z.string().trim().min(1, "L'apprenant est requis.").max(64),
  status: attendanceStatusSchema,
  /** moment où l'appel a été fait sur le poste (ISO 8601) */
  signedAt: z.iso.datetime({ offset: true, error: "Date d'émargement invalide (ISO 8601 attendu)." }),
  method: z.enum(["manuel", "signature"]).default("manuel"),
  justification: z.string().trim().max(500, "La justification est trop longue (500 caractères au plus).").optional(),
});
export type SyncRecord = z.infer<typeof syncRecordSchema>;

export const syncSchema = z.object({
  packToken: z.string({ error: "Le jeton du pack hors ligne est requis." }).min(10, "Le jeton du pack hors ligne est invalide."),
  records: z.array(syncRecordSchema).min(1, "Aucun émargement à synchroniser.").max(1000, "1 000 émargements au plus par envoi."),
});

/** Première connexion du poste avec un compte trame : la licence de l'espace est trouvée côté serveur. */
export const loginSchema = z.object({
  email: z.string({ error: "L'adresse e-mail est requise." }).trim().toLowerCase().max(254, "Adresse e-mail trop longue.")
    .pipe(z.email({ error: "Adresse e-mail invalide." })),
  password: z.string({ error: "Le mot de passe est requis." }).min(1, "Le mot de passe est requis.").max(256, "Mot de passe trop long."),
  organizationId: z.string().trim().min(1).max(64).optional(),
  ...deviceFields,
});
export type LoginInput = z.infer<typeof loginSchema>;
