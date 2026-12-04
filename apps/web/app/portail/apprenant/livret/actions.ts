"use server";
import { and, db, eq, isNull, livretEntry } from "@trame/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getMyLearner } from "@/lib/public/portal-data";
import { requireOrg } from "@/lib/session";

export type LivretState = { ok: boolean; error?: string; message?: string };

const schema = z.object({
  period: z.string().trim().min(3, "Indiquez la période").max(60),
  activities: z.string().trim().min(20, "Décrivez vos missions en quelques phrases (20 caractères au minimum)").max(4000),
  sign: z.literal("on", { message: "Cochez la case pour signer votre livret" }),
});

/** L'apprenant rédige les missions d'une période et signe. */
export async function addLivretEntry(_prev: LivretState, formData: FormData): Promise<LivretState> {
  const ctx = await requireOrg(["apprenant"]);
  const me = await getMyLearner(ctx);
  if (!me) return { ok: false, error: "Aucune fiche apprenant reliée à ce compte." };
  const parsed = schema.safeParse({ period: formData.get("period"), activities: formData.get("activities"), sign: formData.get("sign") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message };
  const existing = await db.select({ id: livretEntry.id, signed: livretEntry.learnerSignedAt }).from(livretEntry)
    .where(and(eq(livretEntry.organizationId, ctx.org.id), eq(livretEntry.learnerId, me.learner.id), eq(livretEntry.period, parsed.data.period)));
  if (existing[0]?.signed) return { ok: false, error: `Le livret « ${parsed.data.period} » est déjà signé.` };
  if (existing[0]) {
    await db.update(livretEntry).set({ activities: parsed.data.activities, learnerSignedAt: new Date() })
      .where(and(eq(livretEntry.id, existing[0].id), eq(livretEntry.organizationId, ctx.org.id), eq(livretEntry.learnerId, me.learner.id)));
  } else {
    await db.insert(livretEntry).values({
      organizationId: ctx.org.id, learnerId: me.learner.id, period: parsed.data.period, activities: parsed.data.activities, learnerSignedAt: new Date(),
    });
  }
  revalidatePath("/portail/apprenant/livret");
  revalidatePath("/portail/apprenant");
  return { ok: true, message: "Livret signé et transmis à votre maître d'apprentissage." };
}

/** Signature d'une entrée existante (préparée par le centre ou le tuteur). */
export async function signLivretEntry(id: string): Promise<void> {
  const ctx = await requireOrg(["apprenant"]);
  const me = await getMyLearner(ctx);
  if (!me) return;
  await db.update(livretEntry).set({ learnerSignedAt: new Date() }).where(and(
    eq(livretEntry.id, id), eq(livretEntry.organizationId, ctx.org.id), eq(livretEntry.learnerId, me.learner.id), isNull(livretEntry.learnerSignedAt),
  ));
  revalidatePath("/portail/apprenant/livret");
  revalidatePath("/portail/apprenant");
}
