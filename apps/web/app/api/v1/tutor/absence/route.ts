import { and, attendance, db, eq, inArray } from "@trame/db";
import { z } from "zod";
import { apiContext, apprenticesOf } from "@/lib/api/context";
import { ApiError, handle, notFound, ok, readJson } from "@/lib/api/http";

const Body = z.object({
  attendanceId: z.string().min(1).max(64),
  presentInCompany: z.boolean({ message: "Indiquez si l'apprenti était dans votre entreprise." }),
});

/**
 * POST /api/v1/tutor/absence — le tuteur indique si son apprenti, absent au centre,
 * était présent dans l'entreprise. L'information part en validation auprès du centre.
 */
export const POST = handle(async (req) => {
  const ctx = await apiContext(["tuteur"]);
  const body = await readJson(req, Body);
  const { apprentices } = await apprenticesOf(ctx);
  if (!apprentices.length) throw notFound("Absence");

  const [a] = await db
    .select()
    .from(attendance)
    .where(and(eq(attendance.id, body.attendanceId), eq(attendance.organizationId, ctx.org.id), inArray(attendance.learnerId, apprentices.map((x) => x.id))))
    .limit(1);
  if (!a) throw notFound("Absence");
  if (a.status !== "absent") throw new ApiError(409, "Cette séance n'est pas notée comme une absence.");
  if (a.justification) throw new ApiError(409, "Une réponse a déjà été donnée pour cette absence.");

  await db
    .update(attendance)
    .set(
      body.presentInCompany
        ? { justification: "Présence en entreprise confirmée par le tuteur", justificationStatus: "en_attente" }
        : { justification: "Absence confirmée par l'employeur (non présent en entreprise)" },
    )
    .where(and(eq(attendance.id, a.id), eq(attendance.organizationId, ctx.org.id)));

  return ok({ ok: true, message: "Merci, le centre a été informé." });
});
