import { z } from "zod";
import type { BoostActionResult } from "@/lib/api/types";
import { confirmAction } from "@/lib/boost/engine";
import { orgForApi } from "@/lib/session";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  tool: z.string().min(1).max(60),
  args: z.record(z.string(), z.union([z.string().max(20000), z.number(), z.boolean(), z.null()])),
});

/** Défense CSRF : JSON obligatoire (pré-vérification CORS) et origine identique à l'hôte. */
function sameOrigin(req: Request): boolean {
  if (!(req.headers.get("content-type") ?? "").includes("application/json")) return false;
  const origin = req.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

/**
 * POST /app/boost/api/action — exécute une action proposée par Boost, au clic
 * « Confirmer » de l'utilisateur. Arguments revalidés (zod), droits revérifiés,
 * exécution par la Server Action existante, journal d'audit « via Boost ».
 */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ ok: false, message: "Origine de la requête non autorisée." } satisfies BoostActionResult, { status: 403 });
  const ctx = await orgForApi("staff");
  if (!ctx) return Response.json({ ok: false, message: "Session expirée ou accès refusé." } satisfies BoostActionResult, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, message: "Demande invalide." } satisfies BoostActionResult, { status: 400 });
  const { denied, ...result } = await confirmAction(ctx, parsed.data.tool, parsed.data.args, "web");
  return Response.json(result satisfies BoostActionResult, { status: denied ? 403 : 200, headers: { "Cache-Control": "no-store" } });
}
