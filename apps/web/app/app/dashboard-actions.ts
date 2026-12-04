"use server";
import { dashboardLayout, db } from "@trame/db";
import { refresh } from "next/cache";
import { z } from "zod";
import { defaultLayout, sanitizeLayout } from "@/lib/app/dashboard";
import { staffAction } from "@/lib/app/ctx";
import type { ActionResult } from "@/lib/app/result";
import { safe } from "@/lib/app/safe";

const widgetsSchema = z.array(z.object({ id: z.string().max(40), type: z.string().max(40), size: z.enum(["s", "m", "l"]) })).max(30);

/** Enregistre la disposition du tableau de bord de l'utilisateur (app web, espace courant). */
export async function saveDashboardLayout(raw: unknown): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ readOnly: true });
    const widgets = sanitizeLayout(widgetsSchema.parse(raw), ctx.tenant.modules ?? []);
    await db.insert(dashboardLayout)
      .values({ userId: ctx.user.id, organizationId: ctx.org.id, app: "web", widgets })
      .onConflictDoUpdate({ target: [dashboardLayout.userId, dashboardLayout.organizationId, dashboardLayout.app], set: { widgets, updatedAt: new Date() } });
    refresh();
    return { ok: true, message: "Disposition enregistrée" };
  });
}

/** Revient à la disposition par défaut de son rôle. */
export async function resetDashboardLayout(): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ readOnly: true });
    const widgets = defaultLayout(ctx.role, ctx.tenant.modules ?? []);
    await db.insert(dashboardLayout)
      .values({ userId: ctx.user.id, organizationId: ctx.org.id, app: "web", widgets })
      .onConflictDoUpdate({ target: [dashboardLayout.userId, dashboardLayout.organizationId, dashboardLayout.app], set: { widgets, updatedAt: new Date() } });
    refresh();
    return { ok: true, message: "Disposition par défaut restaurée" };
  });
}
