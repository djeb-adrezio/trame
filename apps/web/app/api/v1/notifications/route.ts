import { and, db, desc, eq, inArray, isNull, notification, or } from "@trame/db";
import { z } from "zod";
import { apiContext } from "@/lib/api/context";
import { handle, ok, readJson } from "@/lib/api/http";
import type { NotificationsResponse } from "@/lib/api/types";
import type { OrgContext } from "@/lib/session";

function mine(ctx: OrgContext) {
  return and(eq(notification.userId, ctx.user.id), or(eq(notification.organizationId, ctx.org.id), isNull(notification.organizationId)));
}

/** GET /api/v1/notifications — 100 dernières notifications de l'utilisateur dans l'espace actif. */
export const GET = handle(async () => {
  const ctx = await apiContext();
  const rows = await db.select().from(notification).where(mine(ctx)).orderBy(desc(notification.createdAt)).limit(100);
  const body: NotificationsResponse = {
    unread: rows.filter((r) => !r.readAt).length,
    items: rows.map((r) => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, href: r.href, createdAt: r.createdAt.toISOString(), read: !!r.readAt })),
  };
  return ok(body);
});

const Body = z
  .object({
    ids: z.array(z.string().min(1).max(64)).max(200).optional(),
    all: z.boolean().optional(),
  })
  .refine((b) => b.all || (b.ids && b.ids.length > 0), { message: "Indiquez les notifications à marquer comme lues." });

/** POST /api/v1/notifications — `{ ids: [...] }` ou `{ all: true }` : marquer comme lu. */
export const POST = handle(async (req) => {
  const ctx = await apiContext();
  const body = await readJson(req, Body);
  const where = body.all ? and(mine(ctx), isNull(notification.readAt)) : and(mine(ctx), isNull(notification.readAt), inArray(notification.id, body.ids!));
  const updated = await db.update(notification).set({ readAt: new Date() }).where(where).returning({ id: notification.id });
  return ok({ ok: true, updated: updated.length });
});
