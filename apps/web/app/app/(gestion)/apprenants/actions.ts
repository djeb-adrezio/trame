"use server";
import { sendEmail } from "@trame/auth";
import { dateCourte, filStep, fullName, nextFilStep } from "@trame/core";
import { and, company, db, eq, filEvent, formation, learner, message, trainingSession, tutor } from "@trame/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { learnerOf, isFilStep, moveOnFil } from "@/lib/app/fil";
import { ActionError, actorLabel, staffAction, type OrgContext } from "@/lib/app/ctx";
import type { ActionResult } from "@/lib/app/result";
import { bool, optStr, safe, str } from "@/lib/app/safe";
import { AMENAGEMENT_PREFIX } from "@/lib/app/apprenants";

type R = ActionResult<unknown> | null;

const identitySchema = z.object({
  firstName: z.string().min(1, "Le prénom est obligatoire.").max(80),
  lastName: z.string().min(1, "Le nom est obligatoire.").max(80),
  email: z.string().email("L'adresse e-mail n'est pas valide."),
  phone: z.string().max(30).nullable(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "La date de naissance n'est pas valide.").nullable(),
  city: z.string().max(80).nullable(),
  address: z.string().max(200).nullable(),
  situation: z.string().max(80).nullable(),
});

function readIdentity(fd: FormData) {
  return identitySchema.parse({
    firstName: str(fd, "firstName"), lastName: str(fd, "lastName"), email: str(fd, "email").toLowerCase(),
    phone: optStr(fd, "phone"), birthDate: optStr(fd, "birthDate"), city: optStr(fd, "city"), address: optStr(fd, "address"), situation: optStr(fd, "situation"),
  });
}

/** Vérifie qu'une référence optionnelle appartient bien à l'espace. */
async function ownRefs(ctx: OrgContext, refs: { formationId?: string | null; sessionId?: string | null; companyId?: string | null; tutorId?: string | null }) {
  const org = ctx.org.id;
  if (refs.formationId) {
    const [f] = await db.select({ id: formation.id }).from(formation).where(and(eq(formation.id, refs.formationId), eq(formation.organizationId, org)));
    if (!f) throw new ActionError("Formation introuvable dans cet espace.");
  }
  if (refs.sessionId) {
    const [s] = await db.select({ id: trainingSession.id, formationId: trainingSession.formationId }).from(trainingSession).where(and(eq(trainingSession.id, refs.sessionId), eq(trainingSession.organizationId, org)));
    if (!s) throw new ActionError("Session introuvable dans cet espace.");
    if (refs.formationId && s.formationId !== refs.formationId) throw new ActionError("La session choisie n'appartient pas à cette formation.");
  }
  if (refs.companyId) {
    const [c] = await db.select({ id: company.id }).from(company).where(and(eq(company.id, refs.companyId), eq(company.organizationId, org)));
    if (!c) throw new ActionError("Entreprise introuvable dans cet espace.");
  }
  if (refs.tutorId) {
    const [t] = await db.select({ id: tutor.id, companyId: tutor.companyId }).from(tutor).where(and(eq(tutor.id, refs.tutorId), eq(tutor.organizationId, org)));
    if (!t) throw new ActionError("Tuteur introuvable dans cet espace.");
    if (refs.companyId && t.companyId !== refs.companyId) throw new ActionError("Ce tuteur ne travaille pas dans l'entreprise choisie.");
  }
}

function revalidateLearner(id?: string) {
  revalidatePath("/app/apprenants");
  revalidatePath("/app/fil");
  if (id) revalidatePath(`/app/apprenants/${id}`);
}

/** Création d'une fiche apprenant (+ fil_event initial). */
export async function createLearner(_prev: R, fd: FormData): Promise<ActionResult<unknown>> {
  return safe(async () => {
    const ctx = await staffAction();
    const id = readIdentity(fd);
    const step = str(fd, "filStep") || "preinscription";
    if (!isFilStep(step)) throw new ActionError("Étape du Fil inconnue.");
    const formationId = optStr(fd, "formationId");
    const sessionId = optStr(fd, "sessionId");
    await ownRefs(ctx, { formationId, sessionId });
    const [dup] = await db.select({ id: learner.id }).from(learner).where(and(eq(learner.organizationId, ctx.org.id), eq(learner.email, id.email))).limit(1);
    if (dup) return { ok: false, error: "Une fiche existe déjà avec cette adresse e-mail.", fieldErrors: { email: "Adresse déjà utilisée par une autre fiche." } };
    const newId = crypto.randomUUID();
    await db.transaction(async (tx) => {
      await tx.insert(learner).values({
        id: newId, organizationId: ctx.org.id, ...id, filStep: step, formationId, sessionId,
        disability: bool(fd, "disability"), source: optStr(fd, "source"), funding: optStr(fd, "funding"),
      });
      await tx.insert(filEvent).values({ organizationId: ctx.org.id, learnerId: newId, fromStep: null, toStep: step, note: `Fiche créée à l'étape « ${filStep(step).label} »`, actorLabel: actorLabel(ctx) });
    });
    revalidateLearner();
    return { ok: true, message: `Fiche de ${fullName(id)} créée.`, redirect: `/app/apprenants/${newId}` };
  });
}

export async function updateIdentity(learnerId: string, _prev: R, fd: FormData): Promise<ActionResult<unknown>> {
  return safe(async () => {
    const ctx = await staffAction();
    await learnerOf(ctx, learnerId);
    const id = readIdentity(fd);
    await db.update(learner).set({ ...id, disability: bool(fd, "disability"), source: optStr(fd, "source") })
      .where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id)));
    revalidateLearner(learnerId);
    return { ok: true, message: "Identité mise à jour." };
  });
}

/** Formation, session, entreprise, tuteur, financement. */
export async function updateParcours(learnerId: string, _prev: R, fd: FormData): Promise<ActionResult<unknown>> {
  return safe(async () => {
    const ctx = await staffAction();
    const l = await learnerOf(ctx, learnerId);
    const has = (k: string) => fd.has(k);
    const refs = {
      formationId: has("formationId") ? optStr(fd, "formationId") : l.formationId,
      sessionId: has("sessionId") ? optStr(fd, "sessionId") : l.sessionId,
      companyId: has("companyId") ? optStr(fd, "companyId") : l.companyId,
      tutorId: has("tutorId") ? optStr(fd, "tutorId") : l.tutorId,
    };
    if (!refs.companyId) refs.tutorId = null;
    await ownRefs(ctx, refs);
    await db.update(learner).set({ ...refs, ...(has("funding") ? { funding: optStr(fd, "funding") } : {}) })
      .where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id)));
    revalidateLearner(learnerId);
    return { ok: true, message: "Parcours mis à jour." };
  });
}

/** Avance à l'étape suivante du Fil. */
export async function advanceLearner(learnerId: string): Promise<ActionResult<unknown>> {
  return safe(async () => {
    const ctx = await staffAction();
    const l = await learnerOf(ctx, learnerId);
    if (!isFilStep(l.filStep)) throw new ActionError("Étape actuelle inconnue.");
    const next = nextFilStep(l.filStep);
    if (!next) throw new ActionError("Ce parcours est déjà à la dernière étape.");
    await moveOnFil(ctx, learnerId, next);
    revalidateLearner(learnerId);
    return { ok: true, message: `${fullName(l)} passe à l'étape « ${filStep(next).label} ».` };
  });
}

/** Déplace vers une étape précise (avec motif facultatif). */
export async function moveLearnerTo(learnerId: string, _prev: R, fd: FormData): Promise<ActionResult<unknown>> {
  return safe(async () => {
    const ctx = await staffAction();
    const to = str(fd, "to");
    if (!isFilStep(to)) throw new ActionError("Étape du Fil inconnue.");
    const r = await moveOnFil(ctx, learnerId, to, optStr(fd, "note"));
    revalidateLearner(learnerId);
    return r.changed ? { ok: true, message: `Étape « ${filStep(to).label} » enregistrée.` } : { ok: true, message: "Le parcours était déjà à cette étape." };
  });
}

/** Pose (motif renseigné) ou lève (motif vide) l'alerte du Fil. */
export async function setFilAlert(learnerId: string, _prev: R, fd: FormData): Promise<ActionResult<unknown>> {
  return safe(async () => {
    const ctx = await staffAction();
    await learnerOf(ctx, learnerId);
    const reason = optStr(fd, "reason");
    if (str(fd, "mode") !== "lever" && !reason) return { ok: false, error: "Précisez le motif de l'alerte.", fieldErrors: { reason: "Motif obligatoire." } };
    const raise = str(fd, "mode") !== "lever";
    await db.update(learner).set({ filAlert: raise, filAlertReason: raise ? reason : null })
      .where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id)));
    revalidateLearner(learnerId);
    return { ok: true, message: raise ? "Alerte posée sur le parcours." : "Alerte levée." };
  });
}

export async function clearFilAlert(learnerId: string): Promise<ActionResult<unknown>> {
  return safe(async () => {
    const ctx = await staffAction();
    await learnerOf(ctx, learnerId);
    await db.update(learner).set({ filAlert: false, filAlertReason: null }).where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id)));
    revalidateLearner(learnerId);
    return { ok: true, message: "Alerte levée." };
  });
}

function noteLine(ctx: OrgContext, text: string, prefix = "") {
  return `${dateCourte(new Date())} — ${actorLabel(ctx)} — ${prefix ? `${prefix} ` : ""}${text.replace(/\s*\n\s*/g, " ")}`;
}

/** Note interne (ou aménagement) ajoutée en tête de learner.notes. */
export async function addLearnerNote(learnerId: string, _prev: R, fd: FormData): Promise<ActionResult<unknown>> {
  return safe(async () => {
    const ctx = await staffAction();
    const l = await learnerOf(ctx, learnerId);
    const text = str(fd, "note");
    if (text.length < 2) return { ok: false, error: "La note est vide.", fieldErrors: { note: "Saisissez une note." } };
    if (text.length > 1000) return { ok: false, error: "La note est trop longue (1000 caractères au plus)." };
    const amenagement = str(fd, "kind") === "amenagement";
    const line = noteLine(ctx, text, amenagement ? AMENAGEMENT_PREFIX : "");
    await db.update(learner).set({ notes: [line, l.notes].filter(Boolean).join("\n"), ...(amenagement ? { disability: true } : {}) })
      .where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id)));
    revalidateLearner(learnerId);
    return { ok: true, message: amenagement ? "Aménagement enregistré." : "Note ajoutée." };
  });
}

/** Message dans le fil de discussion de l'apprenant (et e-mail si demandé). */
export async function sendLearnerMessage(learnerId: string, _prev: R, fd: FormData): Promise<ActionResult<unknown>> {
  return safe(async () => {
    const ctx = await staffAction();
    const l = await learnerOf(ctx, learnerId);
    const body = str(fd, "body");
    const subject = optStr(fd, "subject");
    if (body.length < 2) return { ok: false, error: "Le message est vide.", fieldErrors: { body: "Saisissez un message." } };
    const viaEmail = str(fd, "channel") === "email";
    if (viaEmail) {
      const subj = subject ?? `Message de ${ctx.org.name}`;
      const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const res = await sendEmail({
        to: l.email,
        subject: subj,
        text: `Bonjour ${l.firstName},\n\n${body}\n\n${actorLabel(ctx)}\n${ctx.org.name}`,
        html: `<div style="font-family:Inter,Arial,sans-serif;font-size:15px;line-height:1.55;color:#0A0A0B"><p>Bonjour ${esc(l.firstName)},</p>${body.split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\n/g, "<br>")}</p>`).join("")}<p>${esc(actorLabel(ctx))}<br><span style="color:#6B6B73">${esc(ctx.org.name)}</span></p></div>`,
        tag: "apprenant",
      });
      if (!res.ok) throw new ActionError("L'e-mail n'a pas pu être envoyé. Réessayez plus tard.");
    }
    await db.insert(message).values({
      organizationId: ctx.org.id, threadKey: `learner:${learnerId}`, fromUserId: ctx.user.id, fromName: actorLabel(ctx),
      toUserId: l.userId, toLearnerId: learnerId, channel: viaEmail ? "email" : "app", subject, body,
    });
    revalidatePath(`/app/apprenants/${learnerId}`);
    revalidatePath("/app/messagerie");
    return { ok: true, message: viaEmail ? `E-mail envoyé à ${l.email}.` : "Message envoyé." };
  });
}
