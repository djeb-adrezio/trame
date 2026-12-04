import { z } from "zod";
import { apiContext, STAFF } from "@/lib/api/context";
import { ApiError, handle, ok, readJson } from "@/lib/api/http";
import type { BoostActionResult } from "@/lib/api/types";
import { confirmAction } from "@/lib/boost/engine";

const Body = z.object({
  tool: z.string().min(1, "Action manquante.").max(60),
  args: z.record(z.string(), z.union([z.string().max(20000), z.number(), z.boolean(), z.null()])).default({}),
});

/**
 * POST /api/v1/boost/action — confirme une action proposée par Boost (`proposals` de
 * POST /api/v1/boost). Réservé à l'équipe du centre ; arguments revalidés, droits
 * revérifiés, exécution par la Server Action existante et journal d'audit « via Boost ».
 * Réponse : `BoostActionResult` (`ok: false` avec message si l'action est refusée par les règles métier).
 */
export const POST = handle(async (req) => {
  const ctx = await apiContext(STAFF);
  const body = await readJson(req, Body);
  const { denied, ...result } = await confirmAction(ctx, body.tool, body.args, "mobile");
  if (denied) throw new ApiError(403, result.message);
  return ok(result satisfies BoostActionResult);
});
