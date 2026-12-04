"use server";
import { and, course, db, eq, room, site } from "@trame/db";
import { revalidatePath } from "next/cache";
import { ActionError, staffAction, type OrgContext } from "@/lib/app/ctx";
import type { ActionResult } from "@/lib/app/result";
import { optInt, optStr, safe, str } from "@/lib/app/safe";

const MOD = { module: "planning" };

function revalidate(id?: string) {
  revalidatePath("/app/salles");
  if (id) revalidatePath(`/app/salles/${id}`);
  revalidatePath("/app/catalogue");
  revalidatePath("/app/planning");
}

async function roomOf(ctx: OrgContext, id: string) {
  const [r] = await db.select().from(room).where(and(eq(room.id, id), eq(room.organizationId, ctx.org.id))).limit(1);
  if (!r) throw new ActionError("Salle introuvable dans cet espace.");
  return r;
}

/** Crée ou modifie une salle de l'espace. */
export async function saveSalle(id: string | null, _: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const name = str(fd, "name");
    if (name.length < 2) throw new ActionError("Indiquez le nom de la salle.");
    if (name.length > 80) throw new ActionError("Le nom de la salle est trop long (80 caractères au plus).");
    const capacity = optInt(fd, "capacity") ?? 20;
    if (capacity < 1 || capacity > 500) throw new ActionError("La capacité doit être comprise entre 1 et 500.");
    const siteId = optStr(fd, "siteId");
    if (siteId) {
      const [s] = await db.select({ id: site.id }).from(site).where(and(eq(site.id, siteId), eq(site.organizationId, ctx.org.id))).limit(1);
      if (!s) throw new ActionError("Site introuvable dans cet espace.");
    }
    if (id) {
      await roomOf(ctx, id);
      await db.update(room).set({ name, capacity, siteId }).where(and(eq(room.id, id), eq(room.organizationId, ctx.org.id)));
      revalidate(id);
      return { ok: true, message: `Salle « ${name} » mise à jour.` };
    }
    const [r] = await db.insert(room).values({ organizationId: ctx.org.id, siteId, name, capacity }).returning({ id: room.id });
    revalidate(r!.id);
    return { ok: true, message: `Salle « ${name} » ajoutée.`, redirect: `/app/salles/${r!.id}` };
  });
}

/** Retire une salle qui n'a jamais accueilli de cours (sinon, elle reste pour l'historique du planning). */
export async function removeSalle(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const r = await roomOf(ctx, id);
    const [used] = await db.select({ id: course.id }).from(course).where(and(eq(course.organizationId, ctx.org.id), eq(course.roomId, r.id))).limit(1);
    if (used) throw new ActionError("Des cours sont planifiés ou ont eu lieu dans cette salle : elle est conservée pour l'historique du planning et de l'émargement.");
    await db.delete(room).where(and(eq(room.id, r.id), eq(room.organizationId, ctx.org.id)));
    revalidate();
    return { ok: true, message: `Salle « ${r.name} » retirée.`, redirect: "/app/salles" };
  });
}
