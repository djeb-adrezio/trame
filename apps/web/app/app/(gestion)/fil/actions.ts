"use server";
import { filStep, fullName } from "@trame/core";
import { revalidatePath } from "next/cache";
import { ActionError, staffAction } from "@/lib/app/ctx";
import { isFilStep, moveOnFil } from "@/lib/app/fil";
import type { ActionResult } from "@/lib/app/result";
import { safe } from "@/lib/app/safe";

/** Déplace une carte du Fil vers une autre étape (glisser-déposer ou menu « Déplacer vers… »). */
export async function moveCard(learnerId: string, to: string): Promise<ActionResult<unknown>> {
  return safe(async () => {
    const ctx = await staffAction();
    if (typeof learnerId !== "string" || !learnerId) throw new ActionError("Apprenant manquant.");
    if (!isFilStep(to)) throw new ActionError("Étape du Fil inconnue.");
    const r = await moveOnFil(ctx, learnerId, to);
    revalidatePath("/app/fil");
    revalidatePath(`/app/apprenants/${learnerId}`);
    revalidatePath("/app/apprenants");
    if (!r.changed) return { ok: true, message: "Le parcours était déjà à cette étape." };
    return { ok: true, message: `${fullName(r.learner)} → ${filStep(to).label}` };
  });
}
