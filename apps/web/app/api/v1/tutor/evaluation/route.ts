import { fullName } from "@trame/core";
import { and, db, document, eq, livretEntry, qualiopiProof } from "@trame/db";
import { z } from "zod";
import { apiContext, apprenticesOf } from "@/lib/api/context";
import { ApiError, handle, notFound, ok, readJson } from "@/lib/api/http";
import { notify } from "@/lib/api/notify";
import { currentPeriod, skillsFor } from "@/lib/api/tutor";

const Body = z.object({
  learnerId: z.string().min(1, "Apprenti non précisé").max(64),
  entryId: z.string().min(1).max(64).nullable().optional(),
  skills: z
    .array(z.object({
      skill: z.string().trim().min(1).max(200),
      level: z.number().int().min(1, "Évaluez chaque compétence (1 à 4)").max(4, "Niveau maximal : 4"),
    }))
    .min(1, "Évaluez au moins une compétence.")
    .max(20),
  comment: z.string().trim().max(2000, "Appréciation trop longue (2 000 caractères maximum).").default(""),
  activities: z.string().trim().max(2000).optional(),
  signature: z.string().min(10, "Signez dans le cadre avant d'envoyer.").max(20_000, "Signature trop volumineuse."),
});

/**
 * POST /api/v1/tutor/evaluation — le tuteur évalue les compétences de la période,
 * rédige son appréciation et signe le livret (preuve Qualiopi, indicateur 13).
 */
export const POST = handle(async (req) => {
  const ctx = await apiContext(["tuteur"]);
  const body = await readJson(req, Body);
  const { apprentices } = await apprenticesOf(ctx);
  const l = apprentices.find((a) => a.id === body.learnerId);
  if (!l) throw notFound("Apprenti");

  const sk = await skillsFor(ctx.org.id, l);
  const now = new Date();
  let entryId = sk.entry?.id ?? null;
  if (body.entryId && body.entryId !== entryId) throw new ApiError(409, "Cette période du livret n'est plus ouverte. Rechargez l'écran.");
  if (sk.entry?.tutorSignedAt) throw new ApiError(409, "Cette période est déjà signée.");

  const values = {
    skills: body.skills,
    tutorComment: body.comment || null,
    ...(body.activities !== undefined ? { activities: body.activities || null } : {}),
    tutorSignedAt: now,
  };
  if (entryId) {
    await db.update(livretEntry).set(values).where(and(eq(livretEntry.id, entryId), eq(livretEntry.organizationId, ctx.org.id)));
  } else {
    const [created] = await db
      .insert(livretEntry)
      .values({ organizationId: ctx.org.id, learnerId: l.id, period: currentPeriod(now), ...values })
      .returning({ id: livretEntry.id });
    entryId = created!.id;
  }

  // Trace signée de la période (le tracé de signature est conservé avec l'évaluation).
  const period = sk.entry?.period ?? currentPeriod(now);
  await db.insert(document).values({
    organizationId: ctx.org.id,
    learnerId: l.id,
    kind: "livret",
    title: `Livret d'apprentissage — ${period}`,
    status: "signe",
    signedAt: now,
    content: JSON.stringify({ period, tutor: ctx.user.name, skills: body.skills, comment: body.comment, signature: body.signature }),
  });
  await db.insert(qualiopiProof).values({
    organizationId: ctx.org.id,
    indicator: 13,
    title: `Livret d'apprentissage signé par le tuteur — ${fullName(l)}`,
    sourceType: "auto",
    sourceRef: `livret:${entryId}`,
    status: "ok",
  });
  await notify(ctx.org.id, [{ userId: l.userId, kind: "succes", title: "Livret évalué par votre tuteur", body: "Consultez et signez votre livret d'apprentissage.", href: "/documents" }]);

  return ok({ ok: true, entryId, signedAt: now.toISOString() });
});
