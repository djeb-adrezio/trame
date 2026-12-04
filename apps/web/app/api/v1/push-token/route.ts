import { and, db, eq, pushToken } from "@trame/db";
import { z } from "zod";
import { apiContext } from "@/lib/api/context";
import { handle, ok, readJson } from "@/lib/api/http";

const Body = z.object({
  token: z.string().trim().min(10, "Jeton de notification invalide.").max(255, "Jeton de notification invalide."),
  platform: z.enum(["ios", "android", "web"]).optional(),
});

/**
 * POST /api/v1/push-token — enregistre l'appareil pour les notifications push.
 * Un jeton appartient à un seul compte : il est réattribué en cas de changement d'utilisateur.
 */
export const POST = handle(async (req) => {
  const ctx = await apiContext();
  const body = await readJson(req, Body);
  await db
    .insert(pushToken)
    .values({ userId: ctx.user.id, token: body.token, platform: body.platform ?? null })
    .onConflictDoUpdate({ target: pushToken.token, set: { userId: ctx.user.id, platform: body.platform ?? null } });
  return ok({ ok: true }, 201);
});

/** DELETE /api/v1/push-token — désinscrit l'appareil (à la déconnexion). */
export const DELETE = handle(async (req) => {
  const ctx = await apiContext();
  const body = await readJson(req, Body.pick({ token: true }));
  const removed = await db.delete(pushToken).where(and(eq(pushToken.token, body.token), eq(pushToken.userId, ctx.user.id))).returning({ id: pushToken.id });
  return ok({ ok: true, removed: removed.length });
});
