"use server";
import { filIndex, fullName, type FilStepKey } from "@trame/core";
import { and, company, db, eq, formation, jobOffer, learner, tutor } from "@trame/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ActionError, staffAction, type OrgContext } from "@/lib/app/ctx";
import { isOfferStatus, OFFER_STATUSES } from "@/lib/app/entreprises";
import { learnerOf, moveOnFil } from "@/lib/app/fil";
import type { ActionResult } from "@/lib/app/result";
import { bool, optStr, safe, str } from "@/lib/app/safe";

async function companyOf(ctx: OrgContext, id: string) {
  const [row] = await db.select().from(company).where(and(eq(company.id, id), eq(company.organizationId, ctx.org.id))).limit(1);
  if (!row) throw new ActionError("Entreprise introuvable dans cet espace.");
  return row;
}

function revalidate(companyId?: string) {
  revalidatePath("/app/entreprises");
  if (companyId) revalidatePath(`/app/entreprises/${companyId}`);
  // Offres d'alternance et maîtres d'apprentissage ont aussi leurs propres pages.
  revalidatePath("/app/offres", "layout");
  revalidatePath("/app/tuteurs");
}

const companySchema = z.object({
  name: z.string().min(2, "Le nom de l'entreprise est obligatoire.").max(120),
  siret: z.string().regex(/^\d{14}$/, "Le SIRET doit comporter 14 chiffres.").nullable(),
  city: z.string().max(80).nullable(),
  sector: z.string().max(80).nullable(),
  opco: z.string().max(80).nullable(),
  contactName: z.string().max(120).nullable(),
  email: z.string().email("Adresse e-mail invalide.").nullable(),
  phone: z.string().max(30).nullable(),
});

/** Crée ou modifie une entreprise partenaire. */
export async function saveCompany(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    const id = optStr(fd, "id");
    const siret = optStr(fd, "siret")?.replace(/\s/g, "") ?? null;
    const input = companySchema.parse({
      name: str(fd, "name"), siret, city: optStr(fd, "city"), sector: optStr(fd, "sector"), opco: optStr(fd, "opco"),
      contactName: optStr(fd, "contactName"), email: optStr(fd, "email")?.toLowerCase() ?? null, phone: optStr(fd, "phone"),
    });
    const partner = bool(fd, "partner");
    if (id) {
      await companyOf(ctx, id);
      await db.update(company).set({ ...input, partner }).where(and(eq(company.id, id), eq(company.organizationId, ctx.org.id)));
      revalidate(id);
      return { ok: true, message: `${input.name} : fiche mise à jour.` };
    }
    const [c] = await db.insert(company).values({ ...input, partner, organizationId: ctx.org.id }).returning({ id: company.id });
    revalidate(c!.id);
    return { ok: true, message: `${input.name} ajoutée aux entreprises partenaires.`, redirect: `/app/entreprises/${c!.id}` };
  });
}

const tutorSchema = z.object({
  firstName: z.string().min(1, "Le prénom est obligatoire.").max(80),
  lastName: z.string().min(1, "Le nom est obligatoire.").max(80),
  email: z.string().email("Adresse e-mail invalide.").nullable(),
  phone: z.string().max(30).nullable(),
  jobTitle: z.string().max(120).nullable(),
});

/** Ajoute ou modifie un maître d'apprentissage / tuteur. */
export async function saveTutor(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    const c = await companyOf(ctx, str(fd, "companyId"));
    const id = optStr(fd, "id");
    const input = tutorSchema.parse({
      firstName: str(fd, "firstName"), lastName: str(fd, "lastName"), email: optStr(fd, "email")?.toLowerCase() ?? null,
      phone: optStr(fd, "phone"), jobTitle: optStr(fd, "jobTitle"),
    });
    if (id) {
      const [t] = await db.select({ id: tutor.id }).from(tutor).where(and(eq(tutor.id, id), eq(tutor.organizationId, ctx.org.id), eq(tutor.companyId, c.id))).limit(1);
      if (!t) throw new ActionError("Tuteur introuvable.");
      await db.update(tutor).set(input).where(and(eq(tutor.id, id), eq(tutor.organizationId, ctx.org.id)));
    } else {
      await db.insert(tutor).values({ ...input, organizationId: ctx.org.id, companyId: c.id });
    }
    revalidate(c.id);
    return { ok: true, message: id ? "Tuteur mis à jour." : `${input.firstName} ${input.lastName} ajouté(e) comme tuteur.` };
  });
}

const offerSchema = z.object({
  title: z.string().min(3, "L'intitulé de l'offre est obligatoire.").max(140),
  city: z.string().max(80).nullable(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date de début invalide.").nullable(),
  description: z.string().max(4000).nullable(),
});

/** Crée ou modifie une offre d'alternance. */
export async function saveOffer(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    const c = await companyOf(ctx, str(fd, "companyId"));
    const id = optStr(fd, "id");
    const input = offerSchema.parse({ title: str(fd, "title"), city: optStr(fd, "city") ?? c.city, startDate: optStr(fd, "startDate"), description: optStr(fd, "description") });
    const formationId = optStr(fd, "formationId");
    if (formationId) {
      const [f] = await db.select({ id: formation.id }).from(formation).where(and(eq(formation.id, formationId), eq(formation.organizationId, ctx.org.id))).limit(1);
      if (!f) throw new ActionError("Formation introuvable.");
    }
    const status = str(fd, "status") || "ouverte";
    if (!isOfferStatus(status)) throw new ActionError("Statut d'offre inconnu.");
    if (id) {
      const [o] = await db.select({ id: jobOffer.id }).from(jobOffer).where(and(eq(jobOffer.id, id), eq(jobOffer.organizationId, ctx.org.id), eq(jobOffer.companyId, c.id))).limit(1);
      if (!o) throw new ActionError("Offre introuvable.");
      await db.update(jobOffer).set({ ...input, formationId, status }).where(and(eq(jobOffer.id, id), eq(jobOffer.organizationId, ctx.org.id)));
    } else {
      await db.insert(jobOffer).values({ ...input, formationId, status, organizationId: ctx.org.id, companyId: c.id });
    }
    revalidate(c.id);
    return { ok: true, message: id ? "Offre mise à jour." : "Offre d'alternance publiée." };
  });
}

/** Change le statut d'une offre (ouverte, pourvue, fermée). */
export async function setOfferStatus(id: string, status: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    if (!isOfferStatus(status)) throw new ActionError("Statut d'offre inconnu.");
    const [o] = await db.select({ id: jobOffer.id, companyId: jobOffer.companyId }).from(jobOffer).where(and(eq(jobOffer.id, id), eq(jobOffer.organizationId, ctx.org.id))).limit(1);
    if (!o) throw new ActionError("Offre introuvable.");
    await db.update(jobOffer).set({ status }).where(and(eq(jobOffer.id, id), eq(jobOffer.organizationId, ctx.org.id)));
    revalidate(o.companyId);
    return { ok: true, message: `Offre ${OFFER_STATUSES[status].toLowerCase()}.` };
  });
}

/**
 * Rapprochement : place un candidat admis chez une entreprise (tuteur optionnel),
 * marque l'offre comme pourvue si demandé et fait avancer le Fil à l'étape Entreprise.
 */
export async function placeLearner(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    const l = await learnerOf(ctx, str(fd, "learnerId"));
    if (l.companyId) throw new ActionError(`${fullName(l)} a déjà une entreprise d'accueil.`);
    const offerId = optStr(fd, "offerId");
    let companyId = optStr(fd, "companyId");
    let offerTitle: string | null = null;
    if (offerId) {
      const [o] = await db.select().from(jobOffer).where(and(eq(jobOffer.id, offerId), eq(jobOffer.organizationId, ctx.org.id))).limit(1);
      if (!o) throw new ActionError("Offre introuvable.");
      if (o.status !== "ouverte") throw new ActionError("Cette offre n'est plus ouverte.");
      if (companyId && companyId !== o.companyId) throw new ActionError("L'offre ne correspond pas à l'entreprise choisie.");
      companyId = o.companyId;
      offerTitle = o.title;
    }
    if (!companyId) throw new ActionError("Choisissez une entreprise ou une offre.");
    const c = await companyOf(ctx, companyId);
    const tutorId = optStr(fd, "tutorId");
    if (tutorId) {
      const [t] = await db.select({ id: tutor.id }).from(tutor).where(and(eq(tutor.id, tutorId), eq(tutor.organizationId, ctx.org.id), eq(tutor.companyId, c.id))).limit(1);
      if (!t) throw new ActionError("Ce tuteur n'appartient pas à l'entreprise choisie.");
    }
    await db.update(learner).set({ companyId: c.id, tutorId }).where(and(eq(learner.id, l.id), eq(learner.organizationId, ctx.org.id)));
    if (offerId && bool(fd, "markFilled")) {
      await db.update(jobOffer).set({ status: "pourvue" }).where(and(eq(jobOffer.id, offerId), eq(jobOffer.organizationId, ctx.org.id)));
    }
    let moved = false;
    if (filIndex(l.filStep as FilStepKey) < filIndex("entreprise")) {
      await moveOnFil(ctx, l.id, "entreprise", `Entreprise d'accueil trouvée : ${c.name}${offerTitle ? ` (offre « ${offerTitle} »)` : ""}`);
      moved = true;
    } else if (l.filAlert) {
      await db.update(learner).set({ filAlert: false, filAlertReason: null }).where(and(eq(learner.id, l.id), eq(learner.organizationId, ctx.org.id)));
    }
    revalidate(c.id);
    revalidatePath(`/app/apprenants/${l.id}`);
    revalidatePath("/app/fil");
    return { ok: true, message: `${fullName(l)} est placé(e) chez ${c.name}${moved ? " — étape Entreprise du Fil" : ""}.` };
  });
}
