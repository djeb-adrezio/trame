import "server-only";
import { FIL_KEYS, filStep, type FilStepKey } from "@trame/core";
import { and, db, eq, filEvent, learner } from "@trame/db";
import { ActionError, actorLabel, type OrgContext } from "./ctx";

export function isFilStep(v: string): v is FilStepKey {
  return (FIL_KEYS as readonly string[]).includes(v);
}

/** Charge un apprenant de l'espace courant, ou lève une erreur. */
export async function learnerOf(ctx: OrgContext, learnerId: string) {
  const [row] = await db.select().from(learner).where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id))).limit(1);
  if (!row) throw new ActionError("Apprenant introuvable dans cet espace.");
  return row;
}

/**
 * Fait avancer (ou reculer) un apprenant sur le Fil et journalise le passage
 * (`fil_event`, preuve Qualiopi). Sans effet si l'étape est déjà la bonne.
 */
export async function moveOnFil(ctx: OrgContext, learnerId: string, to: FilStepKey, note?: string | null, opts: { clearAlert?: boolean } = {}) {
  const l = await learnerOf(ctx, learnerId);
  if (l.filStep === to) return { changed: false as const, learner: l };
  await db.transaction(async (tx) => {
    await tx
      .update(learner)
      .set({ filStep: to, ...(opts.clearAlert !== false ? { filAlert: false, filAlertReason: null } : {}) })
      .where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id)));
    await tx.insert(filEvent).values({
      organizationId: ctx.org.id,
      learnerId,
      fromStep: l.filStep,
      toStep: to,
      note: note ?? `Passage à l'étape « ${filStep(to).label} »`,
      actorLabel: actorLabel(ctx),
    });
  });
  return { changed: true as const, learner: l };
}
