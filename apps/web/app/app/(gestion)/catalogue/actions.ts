"use server";
import { boostJson } from "@trame/ai";
import { slugify } from "@trame/core";
import { and, application, course, db, eq, formation, learner, ne, room, site, trainingSession, type ProgrammeBlock } from "@trame/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ActionError, staffAction, type OrgContext } from "@/lib/app/ctx";
import type { ActionResult } from "@/lib/app/result";
import { bool, optCents, optInt, optStr, safe, str } from "@/lib/app/safe";

const MOD = { module: "catalogue" } as const;

async function formationOf(ctx: OrgContext, id: string) {
  const [f] = await db.select().from(formation).where(and(eq(formation.id, id), eq(formation.organizationId, ctx.org.id))).limit(1);
  if (!f) throw new ActionError("Formation introuvable dans cet espace.");
  return f;
}
async function siteOf(ctx: OrgContext, id: string) {
  const [s] = await db.select().from(site).where(and(eq(site.id, id), eq(site.organizationId, ctx.org.id))).limit(1);
  if (!s) throw new ActionError("Site introuvable dans cet espace.");
  return s;
}
async function uniqueSlug(ctx: OrgContext, wanted: string, exceptId?: string) {
  const base = slugify(wanted) || "formation";
  let slug = base;
  for (let i = 2; i < 50; i++) {
    const [hit] = await db.select({ id: formation.id }).from(formation)
      .where(and(eq(formation.organizationId, ctx.org.id), eq(formation.slug, slug), exceptId ? ne(formation.id, exceptId) : undefined)).limit(1);
    if (!hit) return slug;
    slug = `${base}-${i}`;
  }
  throw new ActionError("Impossible de trouver une adresse libre pour cette formation.");
}
function pct(fd: FormData, key: string): number | undefined {
  const n = optInt(fd, key);
  if (n === null) return undefined;
  if (n < 0 || n > 100) throw new ActionError("Les indicateurs de résultats sont des pourcentages entre 0 et 100.");
  return n;
}
function jsonList<T>(fd: FormData, key: string, schema: z.ZodType<T>): T {
  const raw = str(fd, key);
  if (!raw) return schema.parse([]);
  try { return schema.parse(JSON.parse(raw)); } catch { throw new ActionError("Données du formulaire illisibles, rechargez la page."); }
}

const blockSchema = z.array(z.object({ title: z.string().trim().min(1), hours: z.number().int().min(0).max(5000).optional(), skills: z.array(z.string().trim().min(1)).max(30) })).max(40);

/** Création rapide d'une formation (brouillon). */
export async function createFormation(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const title = str(fd, "title");
    if (title.length < 3) throw new ActionError("Indiquez un intitulé d'au moins 3 caractères.");
    const domain = str(fd, "domain");
    if (!domain) throw new ActionError("Choisissez un domaine.");
    const kind = str(fd, "kind") || "apprentissage";
    if (!["apprentissage", "continue", "les_deux"].includes(kind)) throw new ActionError("Type de formation inconnu.");
    const slug = await uniqueSlug(ctx, title);
    const [f] = await db.insert(formation).values({
      organizationId: ctx.org.id, slug, title, kind, domain, level: optInt(fd, "level"), durationHours: optInt(fd, "durationHours"), published: false,
    }).returning({ id: formation.id });
    revalidatePath("/app/catalogue");
    return { ok: true, message: "Formation créée en brouillon.", redirect: `/app/catalogue/${f!.id}` };
  });
}

/** Enregistrement complet de la fiche formation. */
export async function updateFormation(id: string, _: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const f = await formationOf(ctx, id);
    const title = str(fd, "title");
    if (title.length < 3) throw new ActionError("Indiquez un intitulé d'au moins 3 caractères.");
    const kind = str(fd, "kind");
    if (!["apprentissage", "continue", "les_deux"].includes(kind)) throw new ActionError("Type de formation inconnu.");
    const domain = str(fd, "domain");
    if (!domain) throw new ActionError("Choisissez un domaine.");
    const slug = await uniqueSlug(ctx, str(fd, "slug") || title, f.id);
    const objectives = jsonList(fd, "objectives", z.array(z.string().trim().min(1)).max(30));
    const programme = jsonList(fd, "programme", blockSchema) as ProgrammeBlock[];
    const siteIds = fd.getAll("siteIds").map(String);
    if (siteIds.length) {
      const own = await db.select({ id: site.id }).from(site).where(eq(site.organizationId, ctx.org.id));
      const ok = new Set(own.map((s) => s.id));
      if (siteIds.some((s) => !ok.has(s))) throw new ActionError("Un des sites choisis n'appartient pas à cet espace.");
    }
    const level = optInt(fd, "level");
    if (level !== null && (level < 3 || level > 8)) throw new ActionError("Niveau de qualification invalide.");
    const annee = optInt(fd, "ind_annee");
    await db.update(formation).set({
      title, slug, kind, domain, level,
      subtitle: optStr(fd, "subtitle"), rncpCode: optStr(fd, "rncpCode"), certifier: optStr(fd, "certifier"),
      durationHours: optInt(fd, "durationHours"), durationLabel: optStr(fd, "durationLabel"), rhythm: optStr(fd, "rhythm"),
      objectives, programme,
      prerequisites: optStr(fd, "prerequisites"), audience: optStr(fd, "audience"), methods: optStr(fd, "methods"),
      evaluationMethods: optStr(fd, "evaluationMethods"), accessDelay: optStr(fd, "accessDelay"), accessibility: optStr(fd, "accessibility"),
      outcomes: optStr(fd, "outcomes"), priceCents: optCents(fd, "price"), priceLabel: optStr(fd, "priceLabel"),
      fundings: fd.getAll("fundings").map(String).filter(Boolean),
      siteIds,
      indicators: {
        reussite: pct(fd, "ind_reussite"), satisfaction: pct(fd, "ind_satisfaction"), insertion: pct(fd, "ind_insertion"), abandon: pct(fd, "ind_abandon"),
        annee: annee ?? undefined,
      },
    }).where(and(eq(formation.id, f.id), eq(formation.organizationId, ctx.org.id)));
    revalidatePath("/app/catalogue");
    revalidatePath(`/app/catalogue/${f.id}`);
    return { ok: true, message: "Fiche formation enregistrée." };
  });
}

/** Publie ou retire une formation du catalogue public. */
export async function setPublished(id: string, published: boolean): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const f = await formationOf(ctx, id);
    if (published) {
      const missing = [
        !f.objectives?.length && "objectifs", !f.prerequisites && "prérequis", !f.accessDelay && "délai d'accès",
        !f.accessibility && "accessibilité", f.priceCents == null && !f.priceLabel && "tarif",
      ].filter(Boolean);
      if (missing.length) throw new ActionError(`Mentions obligatoires manquantes (Qualiopi, indicateur 1) : ${missing.join(", ")}.`);
    }
    await db.update(formation).set({ published, featured: published ? f.featured : false })
      .where(and(eq(formation.id, f.id), eq(formation.organizationId, ctx.org.id)));
    revalidatePath("/app/catalogue");
    revalidatePath(`/app/catalogue/${f.id}`);
    return { ok: true, message: published ? "Formation publiée sur le catalogue public." : "Formation retirée du catalogue public." };
  });
}

export async function setFeatured(id: string, featured: boolean): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const f = await formationOf(ctx, id);
    if (featured && !f.published) throw new ActionError("Publiez d'abord la formation pour la mettre en avant.");
    await db.update(formation).set({ featured }).where(and(eq(formation.id, f.id), eq(formation.organizationId, ctx.org.id)));
    revalidatePath("/app/catalogue");
    revalidatePath(`/app/catalogue/${f.id}`);
    return { ok: true, message: featured ? "Formation mise en avant." : "Mise en avant retirée." };
  });
}

/** Boost vérifie les mentions obligatoires (Qualiopi indicateur 1) et propose une reformulation. */
export async function boostCheckFormation(id: string): Promise<ActionResult<{ verdict: string; missing: string[]; suggestions: string[]; fallback: boolean }>> {
  return safe(async () => {
    const ctx = await staffAction({ ...MOD, readOnly: true });
    const f = await formationOf(ctx, id);
    const fiche = {
      intitule: f.title, objectifs: f.objectives, prerequis: f.prerequisites, public: f.audience, duree: f.durationLabel ?? f.durationHours,
      rythme: f.rhythm, delai_acces: f.accessDelay, tarif: f.priceCents != null ? `${f.priceCents / 100} €` : f.priceLabel, accessibilite: f.accessibility,
      methodes: f.methods, evaluation: f.evaluationMethods, debouches: f.outcomes, indicateurs: f.indicators, rncp: f.rncpCode,
    };
    const local = [
      !f.objectives?.length && "Objectifs", !f.prerequisites && "Prérequis", !f.audience && "Public visé", !f.accessDelay && "Délai d'accès",
      f.priceCents == null && !f.priceLabel && "Tarif", !f.accessibility && "Accessibilité handicap", !f.methods && "Méthodes mobilisées",
      !f.evaluationMethods && "Modalités d'évaluation", !f.indicators?.reussite && "Indicateurs de résultats",
    ].filter((x): x is string => !!x);
    const r = await boostJson<{ verdict: string; missing: string[]; suggestions: string[] }>(
      { organizationId: ctx.org.id, userId: ctx.user.id, feature: "catalogue.verification" },
      `Vérifie cette fiche formation au regard de l'indicateur 1 de Qualiopi (information du public : prérequis, objectifs, durée, modalités et délais d'accès, tarifs, contacts, méthodes, modalités d'évaluation, accessibilité, indicateurs de résultats). Renvoie {"verdict": string (1 phrase), "missing": string[] (mentions absentes ou insuffisantes), "suggestions": string[] (3 reformulations concrètes au maximum, en langage clair)}.\nFiche : ${JSON.stringify(fiche)}`,
      { verdict: local.length ? "Des mentions obligatoires manquent sur la fiche." : "Toutes les mentions obligatoires sont renseignées.", missing: local, suggestions: [] },
    );
    return { ok: true, data: { ...r.data, missing: r.data.missing ?? [], suggestions: r.data.suggestions ?? [], fallback: r.fallback } };
  });
}

/* ---------- Sessions / promotions ---------- */
const SESSION_STATUSES = ["planifiee", "ouverte", "en_cours", "terminee"];

export async function saveSession(sessionId: string | null, _: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const f = await formationOf(ctx, str(fd, "formationId"));
    const name = str(fd, "name");
    if (name.length < 3) throw new ActionError("Donnez un nom à la session (ex. « BTS MCO 2027-2029 »).");
    const startDate = str(fd, "startDate");
    const endDate = str(fd, "endDate");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) throw new ActionError("Indiquez les dates de début et de fin.");
    if (endDate < startDate) throw new ActionError("La date de fin doit suivre la date de début.");
    const status = str(fd, "status") || "ouverte";
    if (!SESSION_STATUSES.includes(status)) throw new ActionError("Statut de session inconnu.");
    const capacity = optInt(fd, "capacity") ?? 20;
    if (capacity < 1 || capacity > 500) throw new ActionError("La capacité doit être comprise entre 1 et 500.");
    const siteId = optStr(fd, "siteId");
    if (siteId) await siteOf(ctx, siteId);
    const values = { formationId: f.id, name, startDate, endDate, status, capacity, siteId };
    if (sessionId) {
      const res = await db.update(trainingSession).set(values)
        .where(and(eq(trainingSession.id, sessionId), eq(trainingSession.organizationId, ctx.org.id))).returning({ id: trainingSession.id });
      if (!res.length) throw new ActionError("Session introuvable dans cet espace.");
    } else {
      await db.insert(trainingSession).values({ organizationId: ctx.org.id, ...values });
    }
    revalidatePath("/app/catalogue");
    revalidatePath(`/app/catalogue/${f.id}`);
    return { ok: true, message: sessionId ? "Session mise à jour." : "Session créée." };
  });
}

/* ---------- Sites et salles ---------- */
export async function saveSite(siteId: string | null, _: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const name = str(fd, "name");
    const city = str(fd, "city");
    if (name.length < 2 || city.length < 2) throw new ActionError("Indiquez le nom et la commune du site.");
    const isHeadquarters = bool(fd, "isHeadquarters");
    await db.transaction(async (tx) => {
      if (isHeadquarters) await tx.update(site).set({ isHeadquarters: false }).where(eq(site.organizationId, ctx.org.id));
      if (siteId) {
        const res = await tx.update(site).set({ name, city, address: optStr(fd, "address"), isHeadquarters })
          .where(and(eq(site.id, siteId), eq(site.organizationId, ctx.org.id))).returning({ id: site.id });
        if (!res.length) throw new ActionError("Site introuvable dans cet espace.");
      } else {
        await tx.insert(site).values({ organizationId: ctx.org.id, name, city, address: optStr(fd, "address"), isHeadquarters });
      }
    });
    revalidatePath("/app/catalogue");
    return { ok: true, message: siteId ? "Site mis à jour." : "Site ajouté." };
  });
}

export async function deleteSite(siteId: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const s = await siteOf(ctx, siteId);
    if (s.isHeadquarters) throw new ActionError("Le siège ne peut pas être supprimé : désignez d'abord un autre siège.");
    const [used] = await db.select({ id: trainingSession.id }).from(trainingSession)
      .where(and(eq(trainingSession.organizationId, ctx.org.id), eq(trainingSession.siteId, s.id))).limit(1);
    if (used) throw new ActionError("Des sessions sont rattachées à ce site : déplacez-les avant de le supprimer.");
    await db.delete(site).where(and(eq(site.id, s.id), eq(site.organizationId, ctx.org.id)));
    revalidatePath("/app/catalogue");
    return { ok: true, message: `Site « ${s.name} » supprimé.` };
  });
}

export async function saveRoom(roomId: string | null, _: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const s = await siteOf(ctx, str(fd, "siteId"));
    const name = str(fd, "name");
    if (name.length < 2) throw new ActionError("Indiquez le nom de la salle.");
    const capacity = optInt(fd, "capacity") ?? 20;
    if (capacity < 1 || capacity > 500) throw new ActionError("La capacité doit être comprise entre 1 et 500.");
    if (roomId) {
      const res = await db.update(room).set({ name, capacity, siteId: s.id })
        .where(and(eq(room.id, roomId), eq(room.organizationId, ctx.org.id))).returning({ id: room.id });
      if (!res.length) throw new ActionError("Salle introuvable dans cet espace.");
    } else {
      await db.insert(room).values({ organizationId: ctx.org.id, siteId: s.id, name, capacity });
    }
    revalidatePath("/app/catalogue");
    return { ok: true, message: roomId ? "Salle mise à jour." : "Salle ajoutée." };
  });
}

export async function deleteRoom(roomId: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const res = await db.delete(room).where(and(eq(room.id, roomId), eq(room.organizationId, ctx.org.id))).returning({ name: room.name });
    if (!res.length) throw new ActionError("Salle introuvable dans cet espace.");
    revalidatePath("/app/catalogue");
    return { ok: true, message: `Salle « ${res[0]!.name} » supprimée.` };
  });
}

/** Supprime une formation en brouillon qui n'a encore ni session, ni apprenant, ni candidature. */
export async function deleteFormation(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const f = await formationOf(ctx, id);
    if (f.published) throw new ActionError("Retirez d'abord la formation du catalogue public.");
    const [[s], [l], [a]] = await Promise.all([
      db.select({ id: trainingSession.id }).from(trainingSession).where(and(eq(trainingSession.organizationId, ctx.org.id), eq(trainingSession.formationId, f.id))).limit(1),
      db.select({ id: learner.id }).from(learner).where(and(eq(learner.organizationId, ctx.org.id), eq(learner.formationId, f.id))).limit(1),
      db.select({ id: application.id }).from(application).where(and(eq(application.organizationId, ctx.org.id), eq(application.formationId, f.id))).limit(1),
    ]);
    if (s || l || a) throw new ActionError("Cette formation a déjà des sessions, des apprenants ou des candidatures : elle ne peut pas être supprimée.");
    await db.delete(formation).where(and(eq(formation.id, f.id), eq(formation.organizationId, ctx.org.id)));
    revalidatePath("/app/catalogue");
    return { ok: true, message: `Formation « ${f.title} » supprimée.`, redirect: "/app/catalogue" };
  });
}

/** Supprime une session sans apprenant ni cours rattaché. */
export async function deleteSession(sessionId: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(MOD);
    const [s] = await db.select().from(trainingSession).where(and(eq(trainingSession.id, sessionId), eq(trainingSession.organizationId, ctx.org.id))).limit(1);
    if (!s) throw new ActionError("Session introuvable dans cet espace.");
    const [[l], [c]] = await Promise.all([
      db.select({ id: learner.id }).from(learner).where(and(eq(learner.organizationId, ctx.org.id), eq(learner.sessionId, s.id))).limit(1),
      db.select({ id: course.id }).from(course).where(and(eq(course.organizationId, ctx.org.id), eq(course.sessionId, s.id))).limit(1),
    ]);
    if (l || c) throw new ActionError("Des apprenants ou des cours sont rattachés à cette session : passez-la plutôt au statut « Terminée ».");
    await db.delete(trainingSession).where(and(eq(trainingSession.id, s.id), eq(trainingSession.organizationId, ctx.org.id)));
    revalidatePath("/app/catalogue");
    revalidatePath(`/app/catalogue/${s.formationId}`);
    return { ok: true, message: `Session « ${s.name} » supprimée.` };
  });
}
