import { and, attendance, db, eq } from "@trame/db";
import { z } from "zod";
import { apiContext, requireLearner } from "@/lib/api/context";
import { ApiError, forbidden, handle, notFound, ok, readJson } from "@/lib/api/http";

const REASONS = {
  maladie: "Maladie",
  transport: "Transport",
  rdv: "Rendez-vous administratif",
  autre: "Autre motif",
} as const;

/** Photo prise avec l'appareil : JPEG ou PNG encodé en base64 (2 Mo maximum une fois décodé). */
const PHOTO = /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;

const Body = z.object({
  attendanceId: z.string().min(1, "Absence non précisée").max(64),
  reason: z.enum(["maladie", "transport", "rdv", "autre"], { message: "Choisissez un motif" }),
  comment: z.string().trim().max(500, "Commentaire trop long (500 caractères maximum)").optional(),
  photo: z
    .string()
    .max(2_800_000, "La photo dépasse 2 Mo : reprenez-la en qualité réduite.")
    .regex(PHOTO, "Format de photo non pris en charge (JPEG ou PNG).")
    .optional(),
});

/**
 * POST /api/v1/attendance/justificatif — l'apprenant justifie une de ses absences
 * (motif + photo du justificatif). La demande part en validation auprès de l'équipe.
 */
export const POST = handle(async (req) => {
  const ctx = await apiContext();
  if (ctx.role !== "apprenant") throw forbidden("Seul l'apprenant concerné peut justifier son absence.");
  const body = await readJson(req, Body);
  const l = await requireLearner(ctx);

  const [a] = await db
    .select()
    .from(attendance)
    .where(and(eq(attendance.id, body.attendanceId), eq(attendance.organizationId, ctx.org.id), eq(attendance.learnerId, l.id)))
    .limit(1);
  if (!a) throw notFound("Absence");
  if (a.status !== "absent" && a.status !== "retard") throw new ApiError(409, "Cette séance n'est pas notée comme une absence ou un retard.");
  if (a.justificationStatus === "acceptee") throw new ApiError(409, "Cette absence est déjà justifiée.");
  if (a.justificationStatus === "en_attente") throw new ApiError(409, "Un justificatif est déjà en cours de validation pour cette absence.");

  const justification = body.comment ? `${REASONS[body.reason]} — ${body.comment}` : REASONS[body.reason];
  await db
    .update(attendance)
    .set({ justification, justificationUrl: body.photo ?? null, justificationStatus: "en_attente" })
    .where(and(eq(attendance.id, a.id), eq(attendance.organizationId, ctx.org.id)));

  return ok({ ok: true, id: a.id, justificationStatus: "en_attente", message: "Justificatif envoyé. Le centre vous répondra rapidement." });
});
