import { isStaff } from "@trame/core";
import QRCode from "qrcode";
import { z } from "zod";
import { apiContext } from "@/lib/api/context";
import { findCourse } from "@/lib/api/courses";
import { ApiError, forbidden, handle, notFound, ok, readQuery } from "@/lib/api/http";
import { QR_WINDOW_MS, qrPayload, qrWindow, rotatingCode } from "@/lib/api/qr";
import type { QrResponse } from "@/lib/api/types";

const Query = z.object({ courseId: z.string().min(1, "Cours non précisé").max(64) });

/**
 * GET /api/v1/attendance/qr?courseId=… — QR d'émargement tournant (30 s) à afficher
 * en salle par le formateur. Renvoie la matrice du QR (rendue en SVG par l'app)
 * et un code de secours à 4 chiffres.
 */
export const GET = handle(async (req) => {
  const ctx = await apiContext(["formateur", "owner", "direction", "pedagogie", "scolarite", "relations_entreprises", "qualite", "handicap"]);
  const { courseId } = readQuery(req, Query);
  const c = await findCourse(ctx.org.id, courseId);
  if (!c) throw notFound("Cours");
  if (!isStaff(ctx.role) && c.c.trainerUserId !== ctx.user.id) throw forbidden("Ce cours n'est pas le vôtre.");
  if (c.c.status === "annulee") throw new ApiError(409, "Ce cours a été annulé.");
  if (!c.c.qrToken) throw new ApiError(409, "Ce cours n'a pas de jeton d'émargement.");

  const now = Date.now();
  const w = qrWindow(now);
  const code = rotatingCode(c.c.qrToken, w);
  const payload = qrPayload(c.c.id, code);
  const qr = QRCode.create(payload, { errorCorrectionLevel: "M" });
  const size = qr.modules.size;
  const data = qr.modules.data;
  let modules = "";
  for (let i = 0; i < size * size; i++) modules += data[i] ? "1" : "0";

  const body: QrResponse = { courseId: c.c.id, payload, code, expiresInMs: (w + 1) * QR_WINDOW_MS - now, size, modules };
  return ok(body);
});
