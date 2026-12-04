"use server";
import { summarizeApplication } from "@trame/ai";
import { sendEmail } from "@trame/auth";
import { layout } from "@trame/auth/email";
import { emailBrand } from "@/lib/brand/assets";
import { FIL_KEYS, filIndex, fullName, type FilStepKey } from "@trame/core";
import { and, application, db, document, eq, filEvent, formation, learner, message, trainingSession } from "@trame/db";
import { env } from "@trame/env";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ActionError, actorLabel, staffAction, type OrgContext } from "@/lib/app/ctx";
import { moveOnFil } from "@/lib/app/fil";
import { age, applicationOf, APPLICATION_STATUSES, formatBoostSummary, isApplicationStatus, SOURCE_LABELS, type ApplicationStatus } from "@/lib/app/recrutement";
import type { ActionResult } from "@/lib/app/result";
import { optInt, optStr, safe, str } from "@/lib/app/safe";

const M = { module: "recrutement" } as const;

function revalidate(id?: string, learnerId?: string) {
  revalidatePath("/app/recrutement");
  if (id) revalidatePath(`/app/recrutement/${id}`);
  if (learnerId) revalidatePath(`/app/apprenants/${learnerId}`);
}

/** Répercute un statut de candidature sur le Fil de l'apprenant. */
async function syncFil(ctx: OrgContext, learnerId: string, current: string, status: ApplicationStatus) {
  const ci = filIndex(current as FilStepKey);
  if (status === "admise" && ci < filIndex("admission")) {
    await moveOnFil(ctx, learnerId, "admission", "Candidature acceptée : admission prononcée");
    return "L'apprenant passe à l'étape Admission du Fil.";
  }
  if ((["test", "entretien", "liste_attente"] as ApplicationStatus[]).includes(status) && ci < filIndex("candidature")) {
    await moveOnFil(ctx, learnerId, "candidature", "Dossier de candidature en cours d'étude");
    return "L'apprenant passe à l'étape Candidature du Fil.";
  }
  return null;
}

/** Change le statut d'une candidature (pipeline ou fiche). */
export async function setApplicationStatus(id: string, status: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(M);
    if (!isApplicationStatus(status)) throw new ActionError("Statut inconnu.");
    const { a, l } = await applicationOf(ctx, id);
    if (a.status === status) return { ok: true, message: "Aucun changement." };
    await db.update(application).set({ status }).where(and(eq(application.id, id), eq(application.organizationId, ctx.org.id)));
    const fil = await syncFil(ctx, l.id, l.filStep, status);
    revalidate(id, l.id);
    return { ok: true, message: `${fullName(l)} : ${APPLICATION_STATUSES[status].label.toLowerCase()}${fil ? ` — ${fil}` : ""}` };
  });
}

/** Analyse Boost : résumé, score, points forts, vigilance, pièces manquantes. */
export async function analyzeApplication(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(M);
    const { a, l, f, s } = await applicationOf(ctx, id);
    const docs = await db.select({ kind: document.kind, title: document.title }).from(document)
      .where(and(eq(document.organizationId, ctx.org.id), eq(document.learnerId, l.id)));
    const r = await summarizeApplication({ organizationId: ctx.org.id, userId: ctx.user.id, feature: "candidature.resume" }, {
      candidat: { age: age(l.birthDate), commune: l.city, situation: l.situation, source: l.source ? SOURCE_LABELS[l.source] ?? l.source : null, financement: l.funding, notes: l.notes },
      formation: { intitule: f.title, niveau: f.level, prerequis: f.prerequisites, public: f.audience, rythme: f.rhythm },
      session: s ? { nom: s.name, debut: s.startDate } : null,
      testDePositionnement: a.testScore != null ? `${a.testScore}/20` : "non passé",
      entretien: a.interviewNote ?? (a.interviewAt ? "planifié, pas encore de compte rendu" : "non planifié"),
      besoins: a.needs,
      piecesManquantesConnues: a.missingDocuments,
      piecesDuDossier: docs.map((d) => d.title),
    });
    if (!r.ok || r.fallback) {
      if (r.error) console.warn("[recrutement] analyse Boost en échec", r.error);
      // Repli : analyse simplifiée à partir des éléments factuels du dossier.
      const local = localAnalysis({ testScore: a.testScore, missing: a.missingDocuments ?? [], interviewNote: a.interviewNote, interviewAt: a.interviewAt, docs: docs.length, needs: a.needs });
      await db.update(application).set({ score: local.score, boostSummary: formatBoostSummary(local) })
        .where(and(eq(application.id, id), eq(application.organizationId, ctx.org.id)));
      revalidate(id, l.id);
      return { ok: true, message: `Boost est momentanément indisponible : analyse simplifiée enregistrée (${local.score}/100).` };
    }
    const score = Math.max(0, Math.min(100, Math.round(Number(r.data.score) || 0)));
    const arr = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 6) : []);
    await db.update(application).set({
      score,
      boostSummary: formatBoostSummary({ summary: String(r.data.summary ?? ""), strengths: arr(r.data.strengths), risks: arr(r.data.risks), missing: arr(r.data.missing) }),
    }).where(and(eq(application.id, id), eq(application.organizationId, ctx.org.id)));
    revalidate(id, l.id);
    return { ok: true, message: `Boost a analysé le dossier : adéquation ${score}/100.` };
  });
}

/** Test de positionnement (note sur 20). */
export async function saveTest(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(M);
    const id = str(fd, "id");
    const { a, l } = await applicationOf(ctx, id);
    const score = optInt(fd, "testScore");
    if (score !== null && (score < 0 || score > 20)) throw new ActionError("La note du test doit être comprise entre 0 et 20.");
    const next: ApplicationStatus | null = score !== null && a.status === "test" ? "entretien" : null;
    await db.update(application).set({ testScore: score, ...(next ? { status: next } : {}) })
      .where(and(eq(application.id, id), eq(application.organizationId, ctx.org.id)));
    if (next) await syncFil(ctx, l.id, l.filStep, next);
    revalidate(id, l.id);
    return { ok: true, message: score === null ? "Note du test effacée." : `Test enregistré : ${score}/20${next ? " — candidature passée à l'étape Entretien" : ""}.` };
  });
}

/** Planifie (ou déplace) l'entretien et enregistre le compte rendu. */
export async function saveInterview(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(M);
    const id = str(fd, "id");
    const { a, l } = await applicationOf(ctx, id);
    const when = str(fd, "interviewAt");
    let interviewAt: Date | null = null;
    if (when) {
      // Saisie en heure locale de La Réunion (UTC+4).
      interviewAt = new Date(`${when.length === 16 ? when : when.slice(0, 16)}:00+04:00`);
      if (Number.isNaN(interviewAt.getTime())) throw new ActionError("Date d'entretien invalide.");
    }
    const note = optStr(fd, "interviewNote");
    const next: ApplicationStatus | null = interviewAt && ["nouvelle", "a_completer", "test"].includes(a.status) ? "entretien" : null;
    await db.update(application).set({ interviewAt, interviewNote: note, ...(next ? { status: next } : {}) })
      .where(and(eq(application.id, id), eq(application.organizationId, ctx.org.id)));
    if (next) await syncFil(ctx, l.id, l.filStep, next);
    revalidate(id, l.id);
    return { ok: true, message: interviewAt ? "Entretien enregistré." : "Compte rendu enregistré." };
  });
}

/** Besoins particuliers (aménagements, mobilité, financement…). */
export async function saveNeeds(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(M);
    const id = str(fd, "id");
    const { l } = await applicationOf(ctx, id);
    await db.update(application).set({ needs: optStr(fd, "needs") }).where(and(eq(application.id, id), eq(application.organizationId, ctx.org.id)));
    revalidate(id, l.id);
    return { ok: true, message: "Besoins enregistrés." };
  });
}

/** Liste des pièces manquantes (une par ligne). */
export async function saveMissingDocuments(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(M);
    const id = str(fd, "id");
    const { a, l } = await applicationOf(ctx, id);
    const list = [...new Set([
      ...fd.getAll("doc").map(String),
      ...str(fd, "docs").split("\n"),
    ].map((s) => s.trim()).filter(Boolean))].slice(0, 20);
    const status: ApplicationStatus | null = list.length > 0 && a.status === "nouvelle" ? "a_completer" : list.length === 0 && a.status === "a_completer" ? "nouvelle" : null;
    await db.update(application).set({ missingDocuments: list, ...(status ? { status } : {}) })
      .where(and(eq(application.id, id), eq(application.organizationId, ctx.org.id)));
    revalidate(id, l.id);
    return { ok: true, message: list.length ? `${list.length} pièce${list.length > 1 ? "s" : ""} manquante${list.length > 1 ? "s" : ""} enregistrée${list.length > 1 ? "s" : ""}.` : "Dossier complet : plus aucune pièce manquante." };
  });
}

/** Ajoute aux pièces manquantes celles signalées par Boost. */
export async function addMissingDocuments(id: string, docs: string[]): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(M);
    const { a, l } = await applicationOf(ctx, id);
    const list = [...new Set([...(a.missingDocuments ?? []), ...docs.map((d) => String(d).trim()).filter(Boolean)])].slice(0, 20);
    await db.update(application).set({ missingDocuments: list, ...(a.status === "nouvelle" && list.length ? { status: "a_completer" } : {}) })
      .where(and(eq(application.id, id), eq(application.organizationId, ctx.org.id)));
    revalidate(id, l.id);
    return { ok: true, message: "Pièces ajoutées à la liste des manquants." };
  });
}

/** Relance par e-mail des pièces manquantes (journalisée dans la messagerie). */
export async function remindMissingDocuments(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(M);
    const id = str(fd, "id");
    const { a, l, f } = await applicationOf(ctx, id);
    if (!l.email) throw new ActionError("Ce candidat n'a pas d'adresse e-mail.");
    const body = str(fd, "body");
    if (body.length < 10) throw new ActionError("Le message est trop court.");
    const subject = str(fd, "subject") || `Votre candidature ${f.title} : pièces à fournir`;
    const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const portal = `${env.WEB_URL}/portail/candidat`;
    const sent = await sendEmail({
      to: l.email, subject, tag: "relance-pieces",
      html: layout({ brand: emailBrand(ctx), title: subject, intro: esc(body).replace(/\n/g, "<br>"), cta: { label: "Déposer mes pièces", url: portal }, outro: `${ctx.org.name} — envoyé via trame.` }),
      text: `${body}\n\nDéposer mes pièces : ${portal}`,
    });
    if (!sent.ok) throw new ActionError("L'e-mail n'a pas pu être envoyé. Réessayez plus tard.");
    await db.insert(message).values({
      organizationId: ctx.org.id, threadKey: `learner:${l.id}`, fromUserId: ctx.user.id, fromName: ctx.user.name,
      toLearnerId: l.id, channel: "email", subject, body,
    });
    revalidate(id, l.id);
    revalidatePath("/app/messagerie");
    return { ok: true, message: `Relance envoyée à ${l.email}${a.missingDocuments.length ? ` (${a.missingDocuments.length} pièce${a.missingDocuments.length > 1 ? "s" : ""})` : ""}.` };
  });
}

/** Change la formation / session visée. */
export async function saveTarget(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(M);
    const id = str(fd, "id");
    const { l } = await applicationOf(ctx, id);
    const formationId = str(fd, "formationId");
    const sessionId = optStr(fd, "sessionId");
    const [f] = await db.select({ id: formation.id }).from(formation).where(and(eq(formation.id, formationId), eq(formation.organizationId, ctx.org.id))).limit(1);
    if (!f) throw new ActionError("Formation introuvable.");
    if (sessionId) {
      const [s] = await db.select({ id: trainingSession.id }).from(trainingSession)
        .where(and(eq(trainingSession.id, sessionId), eq(trainingSession.organizationId, ctx.org.id), eq(trainingSession.formationId, formationId))).limit(1);
      if (!s) throw new ActionError("Cette session n'appartient pas à la formation choisie.");
    }
    await db.update(application).set({ formationId, sessionId }).where(and(eq(application.id, id), eq(application.organizationId, ctx.org.id)));
    await db.update(learner).set({ formationId, sessionId }).where(and(eq(learner.id, l.id), eq(learner.organizationId, ctx.org.id)));
    revalidate(id, l.id);
    return { ok: true, message: "Formation visée mise à jour." };
  });
}

const newSchema = z.object({
  firstName: z.string().min(1, "Le prénom est obligatoire.").max(80),
  lastName: z.string().min(1, "Le nom est obligatoire.").max(80),
  email: z.string().email("Adresse e-mail invalide."),
  phone: z.string().max(30).optional(),
  city: z.string().max(80).optional(),
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date de naissance invalide.").optional(),
  situation: z.string().max(200).optional(),
  source: z.string().max(40).optional(),
  formationId: z.string().min(1, "Choisissez une formation."),
  sessionId: z.string().optional(),
});

/** Nouvelle candidature saisie par l'équipe (crée ou réutilise la fiche apprenant). */
export async function createApplication(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction(M);
    const o = (k: string) => optStr(fd, k) ?? undefined;
    const input = newSchema.parse({
      firstName: str(fd, "firstName"), lastName: str(fd, "lastName"), email: str(fd, "email").toLowerCase(),
      phone: o("phone"), city: o("city"), birthDate: o("birthDate"), situation: o("situation"), source: o("source"),
      formationId: str(fd, "formationId"), sessionId: o("sessionId"),
    });
    const [f] = await db.select({ id: formation.id, title: formation.title }).from(formation)
      .where(and(eq(formation.id, input.formationId), eq(formation.organizationId, ctx.org.id))).limit(1);
    if (!f) throw new ActionError("Formation introuvable.");
    if (input.sessionId) {
      const [s] = await db.select({ id: trainingSession.id }).from(trainingSession)
        .where(and(eq(trainingSession.id, input.sessionId), eq(trainingSession.organizationId, ctx.org.id), eq(trainingSession.formationId, f.id))).limit(1);
      if (!s) throw new ActionError("Cette session n'appartient pas à la formation choisie.");
    }
    const [existing] = await db.select().from(learner).where(and(eq(learner.organizationId, ctx.org.id), eq(learner.email, input.email))).limit(1);
    let learnerId: string;
    if (existing) {
      learnerId = existing.id;
      await db.update(learner).set({ formationId: f.id, sessionId: input.sessionId ?? null }).where(and(eq(learner.id, existing.id), eq(learner.organizationId, ctx.org.id)));
      if (FIL_KEYS.indexOf(existing.filStep as FilStepKey) < filIndex("candidature")) {
        await moveOnFil(ctx, existing.id, "candidature", `Candidature déposée pour ${f.title}`);
      }
    } else {
      const [created] = await db.insert(learner).values({
        organizationId: ctx.org.id, firstName: input.firstName, lastName: input.lastName, email: input.email,
        phone: input.phone ?? null, city: input.city ?? null, birthDate: input.birthDate ?? null, situation: input.situation ?? null,
        source: input.source ?? null, formationId: f.id, sessionId: input.sessionId ?? null, filStep: "candidature",
      }).returning({ id: learner.id });
      learnerId = created!.id;
      await db.insert(filEvent).values({ organizationId: ctx.org.id, learnerId, fromStep: null, toStep: "candidature", note: `Candidature saisie par l'équipe pour ${f.title}`, actorLabel: actorLabel(ctx) });
    }
    const [app] = await db.insert(application).values({
      organizationId: ctx.org.id, learnerId, formationId: f.id, sessionId: input.sessionId ?? null, status: "nouvelle",
    }).returning({ id: application.id });
    revalidate(app!.id, learnerId);
    return { ok: true, message: `Candidature de ${input.firstName} ${input.lastName} créée.`, redirect: `/app/recrutement/${app!.id}` };
  });
}

/** Analyse de repli, sans IA : uniquement des faits du dossier. */
function localAnalysis(d: { testScore: number | null; missing: string[]; interviewNote: string | null; interviewAt: Date | null; docs: number; needs: string | null }) {
  let score = 50;
  const strengths: string[] = [];
  const risks: string[] = [];
  if (d.testScore != null) {
    score += (d.testScore - 10) * 3;
    (d.testScore >= 12 ? strengths : risks).push(`Test de positionnement : ${d.testScore}/20`);
  } else risks.push("Test de positionnement non passé");
  if (d.interviewNote) { score += 5; strengths.push("Entretien réalisé avec compte rendu"); }
  else if (d.interviewAt) strengths.push("Entretien planifié");
  else risks.push("Entretien non planifié");
  if (d.missing.length) { score -= 5 * d.missing.length; risks.push(`${d.missing.length} pièce(s) manquante(s)`); }
  else strengths.push("Dossier complet");
  if (d.needs) risks.push("Besoins particuliers à prendre en compte");
  score = Math.max(0, Math.min(100, Math.round(score)));
  return {
    score,
    summary: "Analyse simplifiée (Boost indisponible) établie à partir du test, de l'entretien et des pièces du dossier. À confirmer lors de l'étude du dossier.",
    strengths, risks, missing: d.missing,
  };
}
