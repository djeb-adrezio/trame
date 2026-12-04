"use server";
import { and, db, eq, inArray, isNull, learner, livretEntry } from "@trame/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/session";
import { getMyTutors } from "@/lib/public/portal-data";
import { moisAnnee } from "@/lib/public/time";
import { EVAL_PREFIX } from "./data";

export type FormState = { ok: boolean; error?: string; message?: string; at?: number };

/** Vérifie que l'apprenant appartient à l'espace et est suivi par le tuteur connecté. */
async function ownLearner(learnerId: string) {
  const ctx = await requireOrg(["tuteur"]);
  const tutors = await getMyTutors(ctx);
  if (!tutors.length) return { ctx, ok: false as const };
  const [l] = await db.select({ id: learner.id, firstName: learner.firstName }).from(learner).where(and(
    eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id), inArray(learner.tutorId, tutors.map((t) => t.t.id)),
  )).limit(1);
  return l ? { ctx, ok: true as const, learner: l } : { ctx, ok: false as const };
}

const signSchema = z.object({
  entryId: z.string().min(1),
  comment: z.string().trim().min(3, "Rédigez votre appréciation (quelques mots au minimum).").max(3000, "Appréciation trop longue."),
  certify: z.literal("on", { message: "Cochez la case de signature pour valider." }),
});

/** Signature d'une entrée du livret d'apprentissage par le maître d'apprentissage. */
export async function signLivret(_prev: FormState, formData: FormData): Promise<FormState> {
  const parsed = signSchema.safeParse({ entryId: formData.get("entryId"), comment: formData.get("comment"), certify: formData.get("certify") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Formulaire incomplet." };
  const ctx = await requireOrg(["tuteur"]);
  const [entry] = await db.select().from(livretEntry).where(and(eq(livretEntry.id, parsed.data.entryId), eq(livretEntry.organizationId, ctx.org.id))).limit(1);
  if (!entry) return { ok: false, error: "Entrée de livret introuvable." };
  const own = await ownLearner(entry.learnerId);
  if (!own.ok) return { ok: false, error: "Cet apprenti n'est pas suivi par votre compte." };
  if (entry.tutorSignedAt) return { ok: false, error: "Ce livret est déjà signé." };
  await db.update(livretEntry).set({ tutorComment: parsed.data.comment, tutorSignedAt: new Date() })
    .where(and(eq(livretEntry.id, entry.id), eq(livretEntry.organizationId, ctx.org.id), isNull(livretEntry.tutorSignedAt)));
  revalidatePath("/portail/entreprise", "layout");
  return { ok: true, message: `Livret signé et transmis au centre.`, at: Date.now() };
}

const LEVELS = [1, 2, 3, 4] as const;

/** Évaluation en entreprise : positionnement sur les compétences (enregistrée dans le livret). */
export async function submitEvaluation(_prev: FormState, formData: FormData): Promise<FormState> {
  const learnerId = String(formData.get("learnerId") ?? "");
  const comment = String(formData.get("comment") ?? "").trim();
  const names = formData.getAll("skillName").map(String);
  const levels = formData.getAll("skillLevel").map((v) => Number(v));
  if (!learnerId) return { ok: false, error: "Choisissez un apprenti." };
  if (!names.length || names.length !== levels.length) return { ok: false, error: "Positionnez l'apprenti sur chaque compétence." };
  if (levels.some((l) => !LEVELS.includes(l as 1 | 2 | 3 | 4))) return { ok: false, error: "Positionnez l'apprenti sur chaque compétence." };
  if (comment.length > 3000) return { ok: false, error: "Commentaire trop long." };
  const own = await ownLearner(learnerId);
  if (!own.ok) return { ok: false, error: "Cet apprenti n'est pas suivi par votre compte." };
  const now = new Date();
  const label = moisAnnee(now);
  await db.insert(livretEntry).values({
    organizationId: own.ctx.org.id,
    learnerId,
    period: `${EVAL_PREFIX} — ${label}`,
    activities: "Positionnement sur les compétences réalisé par le maître d'apprentissage.",
    skills: names.map((skill, i) => ({ skill: skill.slice(0, 200), level: levels[i]! })),
    tutorComment: comment || null,
    tutorSignedAt: now,
  });
  revalidatePath("/portail/entreprise", "layout");
  return { ok: true, message: `Évaluation de ${own.learner.firstName} envoyée au centre.`, at: Date.now() };
}
