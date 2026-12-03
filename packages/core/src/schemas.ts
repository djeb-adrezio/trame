import { z } from "zod";

/** Pré-inscription depuis le catalogue public (web et mobile). */
export const preRegistrationSchema = z.object({
  formationId: z.string().min(1),
  sessionId: z.string().optional(),
  firstName: z.string().trim().min(1, "Prénom requis"),
  lastName: z.string().trim().min(1, "Nom requis"),
  email: z.string().trim().email("Adresse e-mail invalide"),
  phone: z.string().trim().min(6, "Téléphone requis"),
  birthDate: z.string().optional(),
  city: z.string().optional(),
  situation: z.enum(["lyceen", "etudiant", "demandeur_emploi", "salarie", "autre"]).default("autre"),
  hasCompany: z.boolean().default(false),
  companyName: z.string().optional(),
  funding: z.string().optional(),
  disability: z.boolean().default(false),
  message: z.string().max(2000).optional(),
  consent: z.literal(true, { message: "Votre accord est nécessaire" }),
});
export type PreRegistrationInput = z.infer<typeof preRegistrationSchema>;

/** Création d'espace (console Super Admin). */
export const createTenantSchema = z.object({
  name: z.string().trim().min(2),
  slug: z.string().trim().regex(/^[a-z0-9][a-z0-9-]{1,40}$/, "Lettres minuscules, chiffres et tirets"),
  type: z.enum(["cfa", "of", "cfa_of"]),
  plan: z.enum(["essai", "essentiel", "pro", "reseau"]),
  hosting: z.enum(["mutualise", "dedie"]).default("mutualise"),
  city: z.string().optional(),
  siret: z.string().optional(),
  nda: z.string().optional(),
  uai: z.string().optional(),
  adminName: z.string().trim().min(2),
  adminEmail: z.string().trim().email(),
  trialDays: z.number().int().min(0).max(90).default(14),
  sendInvite: z.boolean().default(true),
});
export type CreateTenantInput = z.infer<typeof createTenantSchema>;

export const attendanceStatusSchema = z.enum(["present", "absent", "retard", "excuse"]);
export type AttendanceStatus = z.infer<typeof attendanceStatusSchema>;

/** Émargement envoyé par le mobile (y compris file hors ligne). */
export const attendanceSubmitSchema = z.object({
  courseId: z.string(),
  method: z.enum(["qr", "signature", "manuel"]),
  signedAt: z.string(),
  qrToken: z.string().optional(),
  signature: z.string().optional(),
  clientId: z.string().optional(),
});
