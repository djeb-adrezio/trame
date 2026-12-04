import { fullName } from "@trame/core";
import { z } from "zod";
import { apiContext, apprenticesOf } from "@/lib/api/context";
import { handle, notFound, ok, readQuery } from "@/lib/api/http";
import { currentPeriod, skillsFor } from "@/lib/api/tutor";
import type { TutorLivretResponse } from "@/lib/api/types";

const Query = z.object({ learnerId: z.string().min(1).max(64).optional() });

/**
 * GET /api/v1/tutor/livret?learnerId=… — période en cours du livret d'apprentissage
 * à évaluer et signer par le tuteur (premier apprenti par défaut).
 */
export const GET = handle(async (req) => {
  const ctx = await apiContext(["tuteur"]);
  const { learnerId } = readQuery(req, Query);
  const { apprentices } = await apprenticesOf(ctx);
  const l = learnerId ? apprentices.find((a) => a.id === learnerId) : apprentices[0];
  if (!l) throw notFound("Apprenti");

  const sk = await skillsFor(ctx.org.id, l);
  const body: TutorLivretResponse = {
    learner: { id: l.id, name: fullName(l) },
    entry: {
      id: sk.entry?.id ?? null,
      period: sk.entry?.period ?? currentPeriod(),
      activities: sk.entry?.activities ?? null,
      tutorComment: sk.entry?.tutorComment ?? null,
      tutorSignedAt: sk.entry?.tutorSignedAt?.toISOString() ?? null,
    },
    skills: sk.skills,
  };
  return ok(body);
});
