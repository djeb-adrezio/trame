"use server";

import { asStaff, audit, fail, ok, str, type ActionState } from "@/lib/pedago/action";
import { escapeHtml } from "@/lib/pedago/attendance";
import { learnersOfSession } from "@/lib/pedago/data";
import { draftMessage } from "@trame/ai";
import { sendEmail } from "@trame/auth";
import { layout } from "@trame/auth/email";
import { emailBrand } from "@/lib/brand/assets";
import { attendanceStatusSchema } from "@trame/core";
import { and, attendance, company, course, db, eq, inArray, learner, message, tutor } from "@trame/db";
import { revalidatePath } from "next/cache";

function refresh() {
  revalidatePath("/app/emargement");
}

async function courseOf(orgId: string, courseId: string) {
  const [c] = await db.select().from(course).where(and(eq(course.id, courseId), eq(course.organizationId, orgId)));
  return c ?? null;
}

/** Saisie manuelle du statut d'un apprenant sur une feuille. */
export async function setAttendance(courseId: string, learnerId: string, status: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const parsed = attendanceStatusSchema.safeParse(status);
    if (!parsed.success) return fail("Statut inconnu.");
    const c = await courseOf(ctx.org.id, courseId);
    if (!c) return fail("Cours introuvable.");
    if (c.status === "annulee") return fail("Ce cours est annulé.");
    const [l] = await db.select({ id: learner.id }).from(learner).where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id)));
    if (!l) return fail("Apprenant introuvable.");
    const present = parsed.data === "present" || parsed.data === "retard";
    await db.insert(attendance)
      .values({ organizationId: ctx.org.id, courseId, learnerId, status: parsed.data, method: "manuel", signedAt: present ? new Date() : null, justificationStatus: parsed.data === "excuse" ? "acceptee" : null })
      .onConflictDoUpdate({
        target: [attendance.courseId, attendance.learnerId],
        set: { status: parsed.data, ...(present ? {} : { signedAt: null }), ...(parsed.data === "excuse" ? { justificationStatus: "acceptee" } : {}) },
      });
    refresh();
    return ok("Émargement enregistré.");
  });
}

/** Marque présents tous les apprenants encore sans émargement. */
export async function markAllPresent(courseId: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const c = await courseOf(ctx.org.id, courseId);
    if (!c) return fail("Cours introuvable.");
    const learners = await learnersOfSession(ctx.org.id, c.sessionId, ["formation", "examen"]);
    const done = new Set((await db.select({ id: attendance.learnerId }).from(attendance).where(eq(attendance.courseId, c.id))).map((r) => r.id));
    const todo = learners.filter((l) => !done.has(l.id));
    if (!todo.length) return ok("Tous les apprenants ont déjà un émargement.");
    await db.insert(attendance).values(todo.map((l) => ({ organizationId: ctx.org.id, courseId: c.id, learnerId: l.id, status: "present", method: "manuel", signedAt: new Date() }))).onConflictDoNothing();
    refresh();
    return ok(`${todo.length} apprenant${todo.length > 1 ? "s" : ""} marqué${todo.length > 1 ? "s" : ""} présent${todo.length > 1 ? "s" : ""}.`);
  });
}

/** Clôture : les apprenants sans émargement sont comptés absents, le cours passe « terminé ». */
export async function closeSheet(courseId: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const c = await courseOf(ctx.org.id, courseId);
    if (!c) return fail("Cours introuvable.");
    if (c.status === "annulee") return fail("Ce cours est annulé.");
    const learners = await learnersOfSession(ctx.org.id, c.sessionId, ["formation", "examen"]);
    const done = new Set((await db.select({ id: attendance.learnerId }).from(attendance).where(eq(attendance.courseId, c.id))).map((r) => r.id));
    const missing = learners.filter((l) => !done.has(l.id));
    if (missing.length) {
      await db.insert(attendance).values(missing.map((l) => ({ organizationId: ctx.org.id, courseId: c.id, learnerId: l.id, status: "absent", method: "manuel" }))).onConflictDoNothing();
    }
    await db.update(course).set({ status: "terminee" }).where(eq(course.id, c.id));
    await audit(ctx, "emargement.cloture", c.id, { absents_ajoutes: missing.length });
    refresh();
    revalidatePath("/app/planning");
    return ok(missing.length ? `Feuille clôturée · ${missing.length} absence${missing.length > 1 ? "s" : ""} enregistrée${missing.length > 1 ? "s" : ""}.` : "Feuille clôturée.");
  });
}

export async function reopenSheet(courseId: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const res = await db.update(course).set({ status: "prevue" }).where(and(eq(course.id, courseId), eq(course.organizationId, ctx.org.id))).returning({ id: course.id });
    if (!res.length) return fail("Cours introuvable.");
    refresh();
    return ok("Feuille rouverte.");
  });
}

/** Saisie d'un justificatif (motif) ; il reste à valider sauf si « accepter » est coché. */
export async function saveJustification(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const id = str(fd, "attendanceId");
    const text = str(fd, "justification");
    const url = str(fd, "justificationUrl");
    const decision = str(fd, "decision");
    if (!text) return fail("Indiquez le motif de l'absence.");
    if (url && !/^https?:\/\//i.test(url)) return fail("Le lien du justificatif doit commencer par http:// ou https://.");
    const accepted = decision === "acceptee";
    const res = await db.update(attendance)
      .set({ justification: text.slice(0, 500), justificationUrl: url || null, justificationStatus: accepted ? "acceptee" : "en_attente", ...(accepted ? { status: "excuse" } : {}) })
      .where(and(eq(attendance.id, id), eq(attendance.organizationId, ctx.org.id)))
      .returning({ id: attendance.id });
    if (!res.length) return fail("Absence introuvable.");
    refresh();
    return ok(accepted ? "Absence justifiée." : "Justificatif enregistré, en attente de validation.");
  });
}

/** Validation ou refus d'un justificatif. Accepté → l'absence devient « excusée ». */
export async function reviewJustification(attendanceId: string, decision: "acceptee" | "refusee"): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const res = await db.update(attendance)
      .set(decision === "acceptee" ? { justificationStatus: "acceptee", status: "excuse" } : { justificationStatus: "refusee", status: "absent" })
      .where(and(eq(attendance.id, attendanceId), eq(attendance.organizationId, ctx.org.id)))
      .returning({ id: attendance.id });
    if (!res.length) return fail("Absence introuvable.");
    refresh();
    return ok(decision === "acceptee" ? "Justificatif accepté : absence excusée." : "Justificatif refusé.");
  });
}

/** Coordonnées employeur d'un apprenant (tuteur en priorité, sinon contact de l'entreprise). */
async function employerOf(orgId: string, learnerId: string) {
  const [row] = await db
    .select({ learnerId: learner.id, firstName: learner.firstName, lastName: learner.lastName, companyId: company.id, companyName: company.name, companyEmail: company.email, contact: company.contactName, tutorFirst: tutor.firstName, tutorLast: tutor.lastName, tutorEmail: tutor.email })
    .from(learner)
    .leftJoin(company, eq(company.id, learner.companyId))
    .leftJoin(tutor, eq(tutor.id, learner.tutorId))
    .where(and(eq(learner.id, learnerId), eq(learner.organizationId, orgId)));
  return row ?? null;
}

/** Envoi du message à l'employeur et horodatage `employerNotifiedAt` des absences concernées. */
export async function notifyEmployer(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const learnerId = str(fd, "learnerId");
    const ids = fd.getAll("attendanceIds").map(String).filter(Boolean);
    const to = str(fd, "to");
    const subject = str(fd, "subject");
    const body = str(fd, "body");
    if (!ids.length) return fail("Sélectionnez au moins une absence.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return fail("Adresse e-mail de l'employeur invalide.");
    if (!subject || !body) return fail("L'objet et le message sont requis.");
    const emp = await employerOf(ctx.org.id, learnerId);
    if (!emp) return fail("Apprenant introuvable.");
    const rows = await db.select({ id: attendance.id }).from(attendance)
      .where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.learnerId, learnerId), inArray(attendance.id, ids)));
    if (!rows.length) return fail("Absences introuvables.");
    const html = layout({ brand: emailBrand(ctx), title: subject, intro: escapeHtml(body).replace(/\n/g, "<br>"), outro: `Message envoyé par ${escapeHtml(ctx.user.name)} — ${escapeHtml(ctx.org.name)}, via trame.` });
    const sent = await sendEmail({ to, subject, html, text: body, tag: "absence-employeur" });
    if (!sent.ok) return fail("L'e-mail n'a pas pu être envoyé. Réessayez plus tard.");
    await db.update(attendance).set({ employerNotifiedAt: new Date() }).where(inArray(attendance.id, rows.map((r) => r.id)));
    await db.insert(message).values({
      organizationId: ctx.org.id, threadKey: emp.companyId ? `company:${emp.companyId}` : `learner:${learnerId}`, fromUserId: ctx.user.id, fromName: ctx.user.name,
      toLearnerId: learnerId, channel: "email", subject, body,
    });
    await audit(ctx, "emargement.employeur_prevenu", learnerId, { absences: rows.length, to });
    refresh();
    return ok(`Employeur prévenu (${to}).`);
  });
}

/** Brouillon Boost du message à l'employeur. */
export async function draftEmployerMessage(learnerId: string, slots: string[]): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const emp = await employerOf(ctx.org.id, learnerId);
    if (!emp) return fail("Apprenant introuvable.");
    const res = await draftMessage(
      { organizationId: ctx.org.id, userId: ctx.user.id, feature: "emargement.employeur" },
      "informer l'employeur (maître d'apprentissage) d'absences non justifiées de son apprenti au centre de formation et lui demander s'il était présent en entreprise",
      { apprenti: `${emp.firstName} ${emp.lastName}`, entreprise: emp.companyName, contact: emp.tutorFirst ? `${emp.tutorFirst} ${emp.tutorLast}` : emp.contact, absences: slots, centre: ctx.org.name, signataire: ctx.user.name },
    );
    if (!res.data) return fail("Boost n'est pas disponible pour le moment : le message par défaut est conservé.");
    return ok(res.fallback ? "Message par défaut proposé." : "Boost a rédigé le message.", { data: res.data });
  });
}
