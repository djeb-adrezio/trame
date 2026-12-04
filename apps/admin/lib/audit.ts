import "server-only";
import { auditLog, db } from "@trame/db";
import { headers } from "next/headers";
import type { ConsoleCtx } from "./session";

export async function clientIp(): Promise<string | null> {
  const h = await headers();
  const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return fwd || h.get("x-real-ip") || null;
}

/** Inscrit une action de la console au journal d'audit (signée par l'administrateur). */
export async function audit(
  ctx: Pick<ConsoleCtx, "user" | "role"> | { user: { id: string | null; name: string }; role?: string },
  action: string,
  opts: { target?: string | null; organizationId?: string | null; meta?: Record<string, unknown>; result?: "ok" | "bloque" | "erreur" } = {},
) {
  try {
    await db.insert(auditLog).values({
      organizationId: opts.organizationId ?? null,
      actorUserId: ctx.user.id,
      actorLabel: ctx.role === "support" ? `${ctx.user.name} (support)` : ctx.user.name,
      action,
      target: opts.target ?? null,
      ip: await clientIp(),
      result: opts.result ?? "ok",
      meta: opts.meta ?? null,
    });
  } catch (e) {
    console.error("[console] échec de l'écriture du journal d'audit", e);
  }
}
