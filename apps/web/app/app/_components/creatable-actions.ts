"use server";
import { DOMAINES, FIL_KEYS, filStep, fullName, OPCOS, slugify, type FilStepKey } from "@trame/core";
import { and, asc, auditLog, company, db, documentTemplate, eq, filEvent, formation, inArray, learner, room, site, trainingSession, tutor } from "@trame/db";
import { z } from "zod";
import { ActionError, actorLabel, staffAction, type OrgContext } from "@/lib/app/ctx";
import type { ActionResult } from "@/lib/app/result";
import { optInt, optStr, safe, str } from "@/lib/app/safe";
import { roomOptions, sessionOptions, trainerOptions } from "@/lib/pedago/data";
import { DOC_KIND_LABEL, unknownVariables } from "@/lib/pedago/templates";

/**
 * Créations rapides depuis un champ de formulaire (`CreatableSelect`) ou le bouton « + Nouveau ».
 * Chaque action vérifie la session, le rôle équipe et le module, crée l'élément dans l'espace
 * actif et renvoie son identifiant et son libellé pour qu'il soit sélectionné aussitôt.
 * Pas de `revalidatePath` : le formulaire en cours de saisie ne doit pas être rafraîchi.
 */
export type Created = {
  id: string;
  label: string;
  hint?: string;
  group?: string;
  /** Lien vers la fiche créée (utilisé par la création rapide globale). */
  href?: string;
  /** Données utiles aux champs dépendants (entreprise d'un tuteur, formation d'une session…). */
  meta?: Record<string, string | null>;
};
type R = ActionResult<Created>;

const CATALOGUE = { module: "catalogue" } as const;
const ymd = /^\d{4}-\d{2}-\d{2}$/;

async function ownCompany(ctx: OrgContext, id: string) {
  const [c] = await db.select({ id: company.id, name: company.name }).from(company).where(and(eq(company.id, id), eq(company.organizationId, ctx.org.id))).limit(1);
  if (!c) throw new ActionError("Choisissez d'abord une entreprise de cet espace.");
  return c;
}
async function ownFormation(ctx: OrgContext, id: string) {
  const [f] = await db.select({ id: formation.id, title: formation.title }).from(formation).where(and(eq(formation.id, id), eq(formation.organizationId, ctx.org.id))).limit(1);
  if (!f) throw new ActionError("Choisissez une formation de cet espace.");
  return f;
}
async function ownSite(ctx: OrgContext, id: string) {
  const [s] = await db.select({ id: site.id, name: site.name, city: site.city }).from(site).where(and(eq(site.id, id), eq(site.organizationId, ctx.org.id))).limit(1);
  if (!s) throw new ActionError("Choisissez un site de cet espace.");
  return s;
}

/* ---------- Entreprise ---------- */
const companySchema = z.object({
  name: z.string().min(2, "Le nom de l'entreprise est obligatoire.").max(120),
  city: z.string().max(80).nullable(),
  opco: z.string().max(80).nullable(),
  siret: z.string().regex(/^\d{14}$/, "Le SIRET doit comporter 14 chiffres.").nullable(),
  email: z.string().email("Adresse e-mail invalide.").nullable(),
});

export async function quickCreateCompany(fd: FormData): Promise<R> {
  return safe(async () => {
    const ctx = await staffAction();
    const input = companySchema.parse({
      name: str(fd, "name"), city: optStr(fd, "city"), opco: optStr(fd, "opco"),
      siret: optStr(fd, "siret")?.replace(/\s/g, "") ?? null, email: optStr(fd, "email")?.toLowerCase() ?? null,
    });
    if (input.opco && !(OPCOS as readonly string[]).includes(input.opco)) throw new ActionError("OPCO inconnu.");
    const [c] = await db.insert(company).values({ ...input, partner: true, organizationId: ctx.org.id }).returning({ id: company.id });
    return {
      ok: true, message: `Entreprise « ${input.name} » créée.`,
      data: { id: c!.id, label: input.name, hint: input.city ?? undefined, href: `/app/entreprises/${c!.id}`, meta: { opco: input.opco, city: input.city } },
    };
  });
}

/* ---------- Tuteur / maître d'apprentissage ---------- */
const tutorSchema = z.object({
  firstName: z.string().min(1, "Le prénom est obligatoire.").max(80),
  lastName: z.string().min(1, "Le nom est obligatoire.").max(80),
  email: z.string().email("Adresse e-mail invalide.").nullable(),
  phone: z.string().max(30).nullable(),
  jobTitle: z.string().max(120).nullable(),
});

export async function quickCreateTutor(fd: FormData): Promise<R> {
  return safe(async () => {
    const ctx = await staffAction();
    const c = await ownCompany(ctx, str(fd, "companyId"));
    const input = tutorSchema.parse({
      firstName: str(fd, "firstName"), lastName: str(fd, "lastName"), email: optStr(fd, "email")?.toLowerCase() ?? null,
      phone: optStr(fd, "phone"), jobTitle: optStr(fd, "jobTitle"),
    });
    const [t] = await db.insert(tutor).values({ ...input, organizationId: ctx.org.id, companyId: c.id }).returning({ id: tutor.id });
    const name = fullName(input);
    return {
      ok: true, message: `${name} ajouté(e) comme tuteur chez ${c.name}.`,
      data: { id: t!.id, label: name, hint: input.jobTitle ?? undefined, group: c.name, href: `/app/entreprises/${c.id}`, meta: { companyId: c.id } },
    };
  });
}

/* ---------- Formation ---------- */
async function uniqueSlug(ctx: OrgContext, wanted: string) {
  const base = slugify(wanted) || "formation";
  let slug = base;
  for (let i = 2; i < 50; i++) {
    const [hit] = await db.select({ id: formation.id }).from(formation).where(and(eq(formation.organizationId, ctx.org.id), eq(formation.slug, slug))).limit(1);
    if (!hit) return slug;
    slug = `${base}-${i}`;
  }
  throw new ActionError("Impossible de trouver une adresse libre pour cette formation.");
}

export async function quickCreateFormation(fd: FormData): Promise<R> {
  return safe(async () => {
    const ctx = await staffAction(CATALOGUE);
    const title = str(fd, "title");
    if (title.length < 3) throw new ActionError("Indiquez un intitulé d'au moins 3 caractères.");
    if (title.length > 160) throw new ActionError("L'intitulé est trop long (160 caractères au plus).");
    const domain = str(fd, "domain");
    if (!(DOMAINES as readonly string[]).includes(domain)) throw new ActionError("Choisissez un domaine.");
    const kind = str(fd, "kind") || "apprentissage";
    if (!["apprentissage", "continue", "les_deux"].includes(kind)) throw new ActionError("Type de formation inconnu.");
    const level = optInt(fd, "level");
    if (level !== null && (level < 3 || level > 8)) throw new ActionError("Niveau de qualification invalide.");
    const slug = await uniqueSlug(ctx, title);
    const [f] = await db.insert(formation).values({ organizationId: ctx.org.id, slug, title, kind, domain, level, published: false }).returning({ id: formation.id });
    return {
      ok: true, message: `Formation « ${title} » créée en brouillon.`,
      data: { id: f!.id, label: title, hint: domain, href: `/app/catalogue/${f!.id}` },
    };
  });
}

/* ---------- Session / promotion ---------- */
export async function quickCreateSession(fd: FormData): Promise<R> {
  return safe(async () => {
    const ctx = await staffAction(CATALOGUE);
    const f = await ownFormation(ctx, str(fd, "formationId"));
    const name = str(fd, "name");
    if (name.length < 3) throw new ActionError("Donnez un nom à la session (ex. « BTS MCO 2027-2029 »).");
    if (name.length > 160) throw new ActionError("Le nom de la session est trop long.");
    const startDate = str(fd, "startDate");
    const endDate = str(fd, "endDate");
    if (!ymd.test(startDate) || !ymd.test(endDate)) throw new ActionError("Indiquez les dates de début et de fin.");
    if (endDate < startDate) throw new ActionError("La date de fin doit suivre la date de début.");
    const capacity = optInt(fd, "capacity") ?? 20;
    if (capacity < 1 || capacity > 500) throw new ActionError("La capacité doit être comprise entre 1 et 500.");
    const siteId = optStr(fd, "siteId");
    if (siteId) await ownSite(ctx, siteId);
    const [s] = await db.insert(trainingSession).values({ organizationId: ctx.org.id, formationId: f.id, name, startDate, endDate, capacity, siteId, status: "ouverte" })
      .returning({ id: trainingSession.id });
    return {
      ok: true, message: `Session « ${name} » créée.`,
      data: { id: s!.id, label: name, group: f.title, href: `/app/catalogue/${f.id}`, meta: { formationId: f.id, startDate, endDate } },
    };
  });
}

/* ---------- Site et salle ---------- */
export async function quickCreateSite(fd: FormData): Promise<R> {
  return safe(async () => {
    const ctx = await staffAction(CATALOGUE);
    const name = str(fd, "name");
    const city = str(fd, "city");
    if (name.length < 2 || city.length < 2) throw new ActionError("Indiquez le nom et la commune du site.");
    if (name.length > 120 || city.length > 80) throw new ActionError("Le nom ou la commune est trop long.");
    const [s] = await db.insert(site).values({ organizationId: ctx.org.id, name, city, address: optStr(fd, "address"), isHeadquarters: false }).returning({ id: site.id });
    return { ok: true, message: `Site « ${name} » ajouté.`, data: { id: s!.id, label: `${name} (${city})`, href: "/app/catalogue?onglet=sites" } };
  });
}

export async function quickCreateRoom(fd: FormData): Promise<R> {
  return safe(async () => {
    const ctx = await staffAction(CATALOGUE);
    const siteId = str(fd, "siteId");
    if (!siteId) throw new ActionError("Choisissez le site de la salle.");
    const s = await ownSite(ctx, siteId);
    const name = str(fd, "name");
    if (name.length < 2) throw new ActionError("Indiquez le nom de la salle.");
    if (name.length > 120) throw new ActionError("Le nom de la salle est trop long.");
    const capacity = optInt(fd, "capacity") ?? 20;
    if (capacity < 1 || capacity > 500) throw new ActionError("La capacité doit être comprise entre 1 et 500.");
    const [r] = await db.insert(room).values({ organizationId: ctx.org.id, siteId: s.id, name, capacity }).returning({ id: room.id });
    return {
      ok: true, message: `Salle « ${name} » ajoutée (${s.name}).`,
      data: { id: r!.id, label: `${name} · ${capacity} places`, group: s.name, href: "/app/catalogue?onglet=sites", meta: { siteId: s.id, siteName: s.name } },
    };
  });
}

/* ---------- Apprenant ---------- */
const learnerSchema = z.object({
  firstName: z.string().min(1, "Le prénom est obligatoire.").max(80),
  lastName: z.string().min(1, "Le nom est obligatoire.").max(80),
  email: z.string().email("L'adresse e-mail n'est pas valide."),
  phone: z.string().max(30).nullable(),
});

export async function quickCreateLearner(fd: FormData): Promise<R> {
  return safe(async () => {
    const ctx = await staffAction();
    const input = learnerSchema.parse({ firstName: str(fd, "firstName"), lastName: str(fd, "lastName"), email: str(fd, "email").toLowerCase(), phone: optStr(fd, "phone") });
    const step = str(fd, "filStep") || "preinscription";
    if (!(FIL_KEYS as readonly string[]).includes(step)) throw new ActionError("Étape du Fil inconnue.");
    const formationId = optStr(fd, "formationId");
    const sessionId = optStr(fd, "sessionId");
    let formationTitle: string | null = null;
    if (formationId) formationTitle = (await ownFormation(ctx, formationId)).title;
    if (sessionId) {
      const [s] = await db.select({ id: trainingSession.id, formationId: trainingSession.formationId }).from(trainingSession)
        .where(and(eq(trainingSession.id, sessionId), eq(trainingSession.organizationId, ctx.org.id))).limit(1);
      if (!s) throw new ActionError("Session introuvable dans cet espace.");
      if (formationId && s.formationId !== formationId) throw new ActionError("La session choisie n'appartient pas à cette formation.");
    }
    const [dup] = await db.select({ id: learner.id }).from(learner).where(and(eq(learner.organizationId, ctx.org.id), eq(learner.email, input.email))).limit(1);
    if (dup) return { ok: false, error: "Une fiche existe déjà avec cette adresse e-mail : choisissez-la dans la liste.", fieldErrors: { email: "Adresse déjà utilisée par une autre fiche." } };
    const id = crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(learner).values({ id, organizationId: ctx.org.id, ...input, filStep: step, formationId, sessionId });
      await tx.insert(filEvent).values({ organizationId: ctx.org.id, learnerId: id, fromStep: null, toStep: step, note: `Fiche créée à l'étape « ${filStep(step as FilStepKey).label} »`, actorLabel: actorLabel(ctx) });
    });
    const name = fullName(input);
    return {
      ok: true, message: `Fiche de ${name} créée.`,
      data: { id, label: name, hint: formationTitle ?? input.email, href: `/app/apprenants/${id}`, meta: { formationId, sessionId, step } },
    };
  });
}

/* ---------- Modèle de document ---------- */
export async function quickCreateTemplate(fd: FormData): Promise<R> {
  return safe(async () => {
    const ctx = await staffAction();
    const kind = str(fd, "kind");
    const name = str(fd, "name").slice(0, 120);
    const body = str(fd, "body");
    if (!DOC_KIND_LABEL[kind] || ["pv", "releve", "cerfa", "justificatif"].includes(kind)) throw new ActionError("Type de document inconnu.");
    if (!name) throw new ActionError("Donnez un nom au modèle.");
    if (body.length < 20) throw new ActionError("Le texte du modèle est trop court (20 caractères au moins).");
    if (body.length > 20000) throw new ActionError("Le texte du modèle est trop long (20 000 caractères au plus).");
    const unknown = unknownVariables(body);
    if (unknown.length) throw new ActionError(`Variable${unknown.length > 1 ? "s" : ""} inconnue${unknown.length > 1 ? "s" : ""} : ${unknown.map((u) => `{{${u}}}`).join(", ")}.`);
    const [t] = await db.insert(documentTemplate).values({ organizationId: ctx.org.id, kind, name, body }).returning({ id: documentTemplate.id });
    try {
      await db.insert(auditLog).values({ organizationId: ctx.org.id, actorUserId: ctx.user.id, actorLabel: ctx.user.name, action: "document.modele_cree", target: t!.id });
    } catch (e) {
      console.warn("[app] audit impossible", (e as Error).message);
    }
    return { ok: true, message: `Modèle « ${name} » créé.`, data: { id: t!.id, label: name, hint: DOC_KIND_LABEL[kind], href: "/app/documents?vue=modeles", meta: { kind } } };
  });
}

/* ---------- Listes pour la création rapide globale (« + Nouveau ») ---------- */
export type QuickChoices = {
  modules: string[];
  formations: { id: string; label: string }[];
  sites: { id: string; label: string }[];
  sessions: { id: string; name: string; group: string }[];
  rooms: { id: string; name: string; siteName: string | null; capacity: number }[];
  trainers: { userId: string | null; name: string }[];
  learners: { id: string; name: string; companyId: string | null; tutorId: string | null; formation: string | null; step: string; startDate: string | null; endDate: string | null }[];
  companies: { id: string; name: string; opco: string | null }[];
  tutors: { id: string; name: string; companyId: string }[];
};

/** Modules actifs de l'espace (pour n'afficher que les créations possibles). */
export async function quickModules(): Promise<string[] | null> {
  const r = await safe(async () => {
    const ctx = await staffAction({ readOnly: true });
    return { ok: true, data: ctx.tenant.modules ?? [] } as ActionResult<string[]>;
  });
  return r.ok ? r.data ?? [] : null;
}

/** Charge, à la demande, les listes utiles aux modales de création rapide (espace actif uniquement). */
export async function quickChoices(scope: "base" | "contrat" | "cours"): Promise<ActionResult<QuickChoices>> {
  return safe(async () => {
    const ctx = await staffAction({ readOnly: true });
    const org = ctx.org.id;
    const [formations, sites] = await Promise.all([
      db.select({ id: formation.id, label: formation.title }).from(formation).where(eq(formation.organizationId, org)).orderBy(asc(formation.title)),
      db.select({ id: site.id, name: site.name, city: site.city }).from(site).where(eq(site.organizationId, org)).orderBy(asc(site.name)),
    ]);
    const out: QuickChoices = {
      modules: ctx.tenant.modules ?? [], formations, sites: sites.map((s) => ({ id: s.id, label: `${s.name} (${s.city})` })),
      sessions: [], rooms: [], trainers: [], learners: [], companies: [], tutors: [],
    };
    if (scope === "cours") {
      const [sessions, rooms, trainers] = await Promise.all([sessionOptions(org), roomOptions(org), trainerOptions(org)]);
      out.sessions = sessions.filter((s) => s.status !== "terminee").map((s) => ({ id: s.id, name: s.name, group: s.formationTitle }));
      out.rooms = rooms.map((r) => ({ id: r.id, name: r.name, siteName: r.siteName, capacity: r.capacity }));
      out.trainers = trainers;
    }
    if (scope === "contrat") {
      const [learners, companies, tutors] = await Promise.all([
        db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, companyId: learner.companyId, tutorId: learner.tutorId, step: learner.filStep, formation: formation.title, startDate: trainingSession.startDate, endDate: trainingSession.endDate })
          .from(learner).leftJoin(formation, eq(formation.id, learner.formationId)).leftJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
          .where(and(eq(learner.organizationId, org), inArray(learner.filStep, FIL_KEYS.slice(2) as string[])))
          .orderBy(asc(learner.lastName)),
        db.select({ id: company.id, name: company.name, opco: company.opco }).from(company).where(eq(company.organizationId, org)).orderBy(asc(company.name)),
        db.select({ id: tutor.id, firstName: tutor.firstName, lastName: tutor.lastName, companyId: tutor.companyId }).from(tutor).where(eq(tutor.organizationId, org)).orderBy(asc(tutor.lastName)),
      ]);
      out.learners = learners.map((l) => ({ id: l.id, name: fullName(l), companyId: l.companyId, tutorId: l.tutorId, formation: l.formation, step: l.step, startDate: l.startDate, endDate: l.endDate }));
      out.companies = companies;
      out.tutors = tutors.map((t) => ({ id: t.id, name: fullName(t), companyId: t.companyId }));
    }
    return { ok: true, data: out };
  });
}
