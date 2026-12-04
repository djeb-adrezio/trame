"use server";
import { and, db, eq, formation, member, site, trainingSession } from "@trame/db";
import { revalidatePath } from "next/cache";
import { ActionError, staffAction, type OrgContext } from "@/lib/app/ctx";
import type { ActionResult } from "@/lib/app/result";
import { optInt, optStr, safe, str } from "@/lib/app/safe";

const STATUSES = ["planifiee", "ouverte", "en_cours", "terminee"];
const YMD = /^\d{4}-\d{2}-\d{2}$/;

function revalidate(id?: string, formationId?: string) {
  revalidatePath("/app/promotions");
  if (id) revalidatePath(`/app/promotions/${id}`);
  revalidatePath("/app/catalogue");
  if (formationId) revalidatePath(`/app/catalogue/${formationId}`);
}

async function promotionOf(ctx: OrgContext, id: string) {
  const [row] = await db.select().from(trainingSession).where(and(eq(trainingSession.id, id), eq(trainingSession.organizationId, ctx.org.id))).limit(1);
  if (!row) throw new ActionError("Promotion introuvable dans cet espace.");
  return row;
}

/** Crée ou modifie une promotion (session de formation) de l'espace. */
export async function savePromotion(id: string | null, _: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    const org = ctx.org.id;
    const formationId = str(fd, "formationId");
    const [f] = await db.select({ id: formation.id }).from(formation).where(and(eq(formation.id, formationId), eq(formation.organizationId, org))).limit(1);
    if (!f) throw new ActionError("Choisissez la formation de la promotion.");
    const name = str(fd, "name");
    if (name.length < 3) throw new ActionError("Donnez un nom à la promotion (ex. « BTS MCO 2027-2029 »).");
    if (name.length > 120) throw new ActionError("Le nom de la promotion est trop long (120 caractères au plus).");
    const startDate = str(fd, "startDate");
    const endDate = str(fd, "endDate");
    if (!YMD.test(startDate) || !YMD.test(endDate)) throw new ActionError("Indiquez les dates de début et de fin.");
    if (endDate < startDate) throw new ActionError("La date de fin doit suivre la date de début.");
    const status = str(fd, "status") || "ouverte";
    if (!STATUSES.includes(status)) throw new ActionError("Statut de promotion inconnu.");
    const capacity = optInt(fd, "capacity") ?? 20;
    if (capacity < 1 || capacity > 500) throw new ActionError("La capacité doit être comprise entre 1 et 500.");
    const siteId = optStr(fd, "siteId");
    if (siteId) {
      const [s] = await db.select({ id: site.id }).from(site).where(and(eq(site.id, siteId), eq(site.organizationId, org))).limit(1);
      if (!s) throw new ActionError("Site introuvable dans cet espace.");
    }
    const referentUserId = optStr(fd, "referentUserId");
    if (referentUserId) {
      const [m] = await db.select({ id: member.id }).from(member).where(and(eq(member.userId, referentUserId), eq(member.organizationId, org))).limit(1);
      if (!m) throw new ActionError("Le référent choisi ne fait pas partie de l'équipe.");
    }
    const values = { formationId: f.id, name, startDate, endDate, status, capacity, siteId, referentUserId };
    if (id) {
      const before = await promotionOf(ctx, id);
      await db.update(trainingSession).set(values).where(and(eq(trainingSession.id, id), eq(trainingSession.organizationId, org)));
      revalidate(id, before.formationId);
      if (before.formationId !== f.id) revalidatePath(`/app/catalogue/${f.id}`);
      return { ok: true, message: `Promotion « ${name} » mise à jour.` };
    }
    const [created] = await db.insert(trainingSession).values({ organizationId: org, ...values }).returning({ id: trainingSession.id });
    revalidate(created!.id, f.id);
    return { ok: true, message: `Promotion « ${name} » créée.`, redirect: `/app/promotions/${created!.id}` };
  });
}

/** Archive une promotion (statut « Terminée ») ou la remet en cours. Rien n'est supprimé. */
export async function setPromotionArchived(id: string, archived: boolean): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    const p = await promotionOf(ctx, id);
    const today = new Date().toISOString().slice(0, 10);
    const status = archived ? "terminee" : p.startDate > today ? "ouverte" : "en_cours";
    await db.update(trainingSession).set({ status }).where(and(eq(trainingSession.id, p.id), eq(trainingSession.organizationId, ctx.org.id)));
    revalidate(p.id, p.formationId);
    return { ok: true, message: archived ? `Promotion « ${p.name} » archivée.` : `Promotion « ${p.name} » réactivée.` };
  });
}
