"use server";
import { announcement, db, eq, inArray, organization } from "@trame/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, ok, type ActionResult } from "@/lib/actions";
import { audit } from "@/lib/audit";
import type { AnnouncementTarget } from "./target";

const PATH = "/communication";

const schema = z.object({
  id: z.string().trim().optional(),
  intent: z.enum(["brouillon", "programmer", "maintenant"], { error: "Action inconnue." }),
  title: z.string().trim().min(3, "Le titre doit faire au moins 3 caractères.").max(120, "Le titre est limité à 120 caractères."),
  body: z.string().trim().min(3, "Le message doit faire au moins 3 caractères.").max(1000, "Le message est limité à 1 000 caractères."),
  kind: z.enum(["nouveaute", "maintenance", "alerte", "commercial"], { error: "Choisissez un type d’annonce." }),
  channels: z.array(z.enum(["bandeau", "email", "push"])).min(1, "Choisissez au moins un canal."),
  mode: z.enum(["tous", "segment", "espaces"]),
  plans: z.array(z.enum(["essai", "essentiel", "pro", "reseau"])),
  types: z.array(z.enum(["cfa", "of", "cfa_of"])),
  orgIds: z.array(z.string().min(1)).max(500),
  scheduledAt: z.string().optional(),
});

export async function saveAnnouncement(fd: FormData): Promise<ActionResult<{ id: string }>> {
  const g = await guard();
  if ("denied" in g) return g.denied;

  const parsed = schema.safeParse({
    id: fd.get("id") || undefined,
    intent: fd.get("intent"),
    title: fd.get("title") ?? "",
    body: fd.get("body") ?? "",
    kind: fd.get("kind"),
    channels: fd.getAll("channels"),
    mode: fd.get("mode"),
    plans: fd.getAll("plans"),
    types: fd.getAll("types"),
    orgIds: fd.getAll("orgIds"),
    scheduledAt: fd.get("scheduledAt") || undefined,
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Formulaire invalide.");
  const v = parsed.data;
  const now = new Date();

  // Ciblage
  let target: AnnouncementTarget = {};
  if (v.mode === "segment") {
    if (!v.plans.length && !v.types.length) return fail("Choisissez au moins une offre ou un type d’espace, ou ciblez tous les espaces.");
    target = { ...(v.plans.length ? { plans: [...new Set(v.plans)] } : {}), ...(v.types.length ? { types: [...new Set(v.types)] } : {}) };
  } else if (v.mode === "espaces") {
    const ids = [...new Set(v.orgIds)];
    if (!ids.length) return fail("Choisissez au moins un espace.");
    const found = await db.select({ id: organization.id }).from(organization).where(inArray(organization.id, ids));
    if (!found.length) return fail("Les espaces choisis n’existent plus.");
    target = { orgIds: found.map((f) => f.id) };
  }

  // Programmation (heure de La Réunion, UTC+4)
  let scheduledAt: Date | null = null;
  if (v.intent === "programmer") {
    if (!v.scheduledAt || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v.scheduledAt)) return fail("Indiquez la date et l’heure d’envoi.");
    scheduledAt = new Date(`${v.scheduledAt}:00+04:00`);
    if (Number.isNaN(scheduledAt.getTime())) return fail("Date d’envoi invalide.");
    if (scheduledAt.getTime() < now.getTime() + 60_000) return fail("La date d’envoi doit être dans le futur. Choisissez « Envoyer maintenant » pour un envoi immédiat.");
  }

  const values = {
    title: v.title, body: v.body, kind: v.kind, channels: [...new Set(v.channels)], target,
    scheduledAt, sentAt: v.intent === "maintenant" ? now : null,
  };

  let id = v.id;
  if (id) {
    const [existing] = await db.select({ id: announcement.id, sentAt: announcement.sentAt }).from(announcement).where(eq(announcement.id, id)).limit(1);
    if (!existing) return fail("Cette annonce n’existe plus.");
    if (existing.sentAt) return fail("Une annonce déjà envoyée ne peut plus être modifiée.");
    await db.update(announcement).set(values).where(eq(announcement.id, id));
  } else {
    const [row] = await db.insert(announcement).values(values).returning({ id: announcement.id });
    id = row!.id;
  }

  const verb = v.intent === "maintenant" ? "Envoi" : v.intent === "programmer" ? "Programmation" : v.id ? "Modification" : "Création";
  await audit(g.ctx, `${verb} d’une annonce`, { target: v.title, meta: { id, kind: v.kind, channels: values.channels, target, scheduledAt: scheduledAt?.toISOString() ?? null } });
  revalidatePath(PATH);
  const msg = v.intent === "maintenant" ? "Annonce envoyée" : v.intent === "programmer" ? "Annonce programmée" : "Brouillon enregistré";
  return ok(msg, { id });
}

export async function sendAnnouncementNow(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  if (typeof id !== "string" || !id) return fail("Annonce introuvable.");
  const [a] = await db.select({ id: announcement.id, title: announcement.title, sentAt: announcement.sentAt }).from(announcement).where(eq(announcement.id, id)).limit(1);
  if (!a) return fail("Annonce introuvable.");
  if (a.sentAt) return fail("Cette annonce a déjà été envoyée.");
  await db.update(announcement).set({ sentAt: new Date() }).where(eq(announcement.id, a.id));
  await audit(g.ctx, "Envoi d’une annonce", { target: a.title, meta: { id: a.id } });
  revalidatePath(PATH);
  return ok("Annonce envoyée");
}

export async function deleteAnnouncement(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  if (typeof id !== "string" || !id) return fail("Annonce introuvable.");
  const [a] = await db.delete(announcement).where(eq(announcement.id, id)).returning({ title: announcement.title, sentAt: announcement.sentAt });
  if (!a) return fail("Annonce introuvable.");
  await audit(g.ctx, "Suppression d’une annonce", { target: a.title, meta: { id, envoyee: !!a.sentAt } });
  revalidatePath(PATH);
  return ok("Annonce supprimée");
}
