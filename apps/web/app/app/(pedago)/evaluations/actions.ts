"use server";

import { asStaff, audit, fail, num, ok, optStr, str, type ActionState } from "@/lib/pedago/action";
import { learnersOfSession } from "@/lib/pedago/data";
import { inPeriod, parseGradeInput, round2, weightedAverage } from "@/lib/pedago/grades";
import { reportCardComment } from "@trame/ai";
import { and, attendance, course, db, eq, evaluation, formation, grade, inArray, isNull, learner, notification, reportCard, trainingSession, tutor } from "@trame/db";
import { revalidatePath } from "next/cache";

const KINDS = ["controle", "ccf", "examen_blanc", "entreprise"];

function refresh() {
  revalidatePath("/app/evaluations");
}

async function sessionOf(orgId: string, sessionId: string) {
  const [s] = await db.select({ id: trainingSession.id, name: trainingSession.name, formationTitle: formation.title })
    .from(trainingSession).innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .where(and(eq(trainingSession.id, sessionId), eq(trainingSession.organizationId, orgId)));
  return s ?? null;
}

/** Création / modification d'une évaluation. */
export async function saveEvaluation(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const id = optStr(fd, "id");
    const sessionId = str(fd, "sessionId");
    const title = str(fd, "title");
    const date = str(fd, "date");
    const kind = str(fd, "kind");
    const coefficient = num(str(fd, "coefficient"));
    const outOf = Math.round(num(str(fd, "outOf")) ?? 20);
    if (!(await sessionOf(ctx.org.id, sessionId))) return fail("Session introuvable.");
    if (!title) return fail("Indiquez l'intitulé de l'évaluation.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail("Date invalide.");
    if (!KINDS.includes(kind)) return fail("Type d'évaluation inconnu.");
    if (coefficient === null || coefficient <= 0 || coefficient > 20) return fail("Le coefficient doit être compris entre 0,25 et 20.");
    if (outOf < 1 || outOf > 100) return fail("Le barème doit être compris entre 1 et 100.");
    const values = { sessionId, title: title.slice(0, 140), block: optStr(fd, "block"), kind, coefficient: String(coefficient), outOf, date };
    if (id) {
      const res = await db.update(evaluation).set(values).where(and(eq(evaluation.id, id), eq(evaluation.organizationId, ctx.org.id))).returning({ id: evaluation.id });
      if (!res.length) return fail("Évaluation introuvable.");
      refresh();
      return ok("Évaluation mise à jour.");
    }
    await db.insert(evaluation).values({ organizationId: ctx.org.id, ...values });
    refresh();
    return ok("Évaluation créée : saisissez les notes dans la grille.");
  });
}

export async function deleteEvaluation(id: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const res = await db.delete(evaluation).where(and(eq(evaluation.id, id), eq(evaluation.organizationId, ctx.org.id))).returning({ id: evaluation.id });
    if (!res.length) return fail("Évaluation introuvable.");
    refresh();
    return ok("Évaluation supprimée avec ses notes.");
  });
}

/** Enregistrement d'une cellule de la grille (« 12,5 », « abs » ou vide). */
export async function saveGrade(evaluationId: string, learnerId: string, raw: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const [e] = await db.select({ id: evaluation.id, outOf: evaluation.outOf, sessionId: evaluation.sessionId }).from(evaluation)
      .where(and(eq(evaluation.id, evaluationId), eq(evaluation.organizationId, ctx.org.id)));
    if (!e) return fail("Évaluation introuvable.");
    const [l] = await db.select({ id: learner.id }).from(learner).where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id)));
    if (!l) return fail("Apprenant introuvable.");
    const parsed = parseGradeInput(raw, e.outOf);
    if (!parsed.ok) return fail(parsed.message);
    if (parsed.score === null && !parsed.absent) {
      await db.delete(grade).where(and(eq(grade.evaluationId, e.id), eq(grade.learnerId, l.id), eq(grade.organizationId, ctx.org.id)));
    } else {
      await db.insert(grade)
        .values({ organizationId: ctx.org.id, evaluationId: e.id, learnerId: l.id, score: parsed.score === null ? null : String(parsed.score), absent: parsed.absent })
        .onConflictDoUpdate({ target: [grade.evaluationId, grade.learnerId], set: { score: parsed.score === null ? null : String(parsed.score), absent: parsed.absent } });
    }
    return ok("Note enregistrée.", { data: { score: parsed.score, absent: parsed.absent } });
  });
}

/** Moyennes et absences d'une session pour une période (base des bulletins). */
async function periodData(orgId: string, sessionId: string, period: string) {
  const evals = (await db.select().from(evaluation).where(and(eq(evaluation.organizationId, orgId), eq(evaluation.sessionId, sessionId))))
    .filter((e) => inPeriod(e.date, period));
  const learners = await learnersOfSession(orgId, sessionId);
  const grades = evals.length ? await db.select().from(grade).where(and(eq(grade.organizationId, orgId), inArray(grade.evaluationId, evals.map((e) => e.id)))) : [];
  const absences = learners.length ? await db.select({ learnerId: attendance.learnerId, status: attendance.status }).from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.organizationId, orgId), eq(course.sessionId, sessionId), inArray(attendance.learnerId, learners.map((l) => l.id)), eq(attendance.status, "absent"))) : [];
  const lite = evals.map((e) => ({ id: e.id, coefficient: Number(e.coefficient), outOf: e.outOf }));
  return learners.map((l) => {
    const mine = new Map(grades.filter((g) => g.learnerId === l.id).map((g) => [g.evaluationId, { score: g.score === null ? null : Number(g.score), absent: g.absent }]));
    const avg = weightedAverage(lite, (id) => mine.get(id));
    return {
      learner: l, average: avg === null ? null : round2(avg), absences: absences.filter((a) => a.learnerId === l.id).length,
      grades: evals.map((e) => ({ subject: e.block ? `${e.block} — ${e.title}` : e.title, value: mine.get(e.id)?.score ?? null })),
    };
  });
}

/** Génération des bulletins d'une période : moyennes + appréciations rédigées par Boost. */
export async function generateReportCards(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const sessionId = str(fd, "sessionId");
    const period = str(fd, "period");
    const rewrite = fd.get("rewrite") === "on";
    if (!(await sessionOf(ctx.org.id, sessionId))) return fail("Session introuvable.");
    if (!period) return fail("Choisissez la période du bulletin.");
    const data = await periodData(ctx.org.id, sessionId, period);
    if (!data.length) return fail("Aucun apprenant dans cette session.");
    const existing = await db.select().from(reportCard).where(and(eq(reportCard.organizationId, ctx.org.id), eq(reportCard.sessionId, sessionId), eq(reportCard.period, period)));
    let written = 0, fallback = 0, locked = 0;
    const queue = [...data];
    const worker = async () => {
      for (let item = queue.shift(); item; item = queue.shift()) {
        const prev = existing.find((r) => r.learnerId === item.learner.id);
        // Un bulletin publié n'est plus modifié (le retirer du portail pour le régénérer).
        if (prev?.publishedAt) { locked++; continue; }
        let appreciation = prev?.appreciation ?? null;
        let boost = prev?.boostGenerated ?? false;
        if (!appreciation || rewrite) {
          const res = await reportCardComment({ organizationId: ctx.org.id, userId: ctx.user.id, feature: "bulletin.appreciation" }, { name: item.learner.firstName, grades: item.grades, absences: item.absences });
          appreciation = res.data;
          boost = true;
          written++;
          if (res.fallback) fallback++;
        }
        const average = item.average === null ? null : item.average.toFixed(2);
        if (prev) await db.update(reportCard).set({ average, appreciation, boostGenerated: boost }).where(eq(reportCard.id, prev.id));
        else await db.insert(reportCard).values({ organizationId: ctx.org.id, learnerId: item.learner.id, sessionId, period, average, appreciation, boostGenerated: boost });
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    await audit(ctx, "bulletins.generation", sessionId, { period, apprenants: data.length, appreciations: written });
    refresh();
    return ok(`${data.length - locked} bulletins à jour · ${written} appréciation${written > 1 ? "s" : ""} rédigée${written > 1 ? "s" : ""} par Boost${fallback ? ` (dont ${fallback} en mode de repli)` : ""}${locked ? ` · ${locked} déjà publié${locked > 1 ? "s" : ""}, inchangé${locked > 1 ? "s" : ""}` : ""}.`);
  });
}

async function cardOf(orgId: string, id: string) {
  const [r] = await db.select().from(reportCard).where(and(eq(reportCard.id, id), eq(reportCard.organizationId, orgId)));
  return r ?? null;
}

export async function updateAppreciation(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const id = str(fd, "id");
    const text = str(fd, "appreciation");
    if (!text) return fail("L'appréciation ne peut pas être vide.");
    const card = await cardOf(ctx.org.id, id);
    if (!card) return fail("Bulletin introuvable.");
    const changed = text !== card.appreciation;
    await db.update(reportCard).set({ appreciation: text.slice(0, 1200), boostGenerated: changed ? false : card.boostGenerated }).where(eq(reportCard.id, id));
    refresh();
    return ok("Appréciation enregistrée.");
  });
}

/** Nouvelle proposition de Boost pour un bulletin (le texte est renvoyé, pas enregistré). */
export async function suggestAppreciation(id: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const card = await cardOf(ctx.org.id, id);
    if (!card) return fail("Bulletin introuvable.");
    const data = await periodData(ctx.org.id, card.sessionId, card.period);
    const item = data.find((d) => d.learner.id === card.learnerId);
    if (!item) return fail("Apprenant introuvable dans la session.");
    const res = await reportCardComment({ organizationId: ctx.org.id, userId: ctx.user.id, feature: "bulletin.appreciation" }, { name: item.learner.firstName, grades: item.grades, absences: item.absences });
    return ok(res.fallback ? "Proposition par défaut (Boost indisponible)." : "Boost propose une nouvelle appréciation.", { data: res.data });
  });
}

/** Publication aux apprenants (et à leur maître d'apprentissage) : notification dans leur espace. */
async function publish(orgId: string, cards: Array<typeof reportCard.$inferSelect>) {
  if (!cards.length) return 0;
  const now = new Date();
  await db.update(reportCard).set({ publishedAt: now }).where(inArray(reportCard.id, cards.map((c) => c.id)));
  const people = await db.select({ id: learner.id, userId: learner.userId, tutorUserId: tutor.userId, firstName: learner.firstName }).from(learner)
    .leftJoin(tutor, eq(tutor.id, learner.tutorId))
    .where(and(eq(learner.organizationId, orgId), inArray(learner.id, cards.map((c) => c.learnerId))));
  const notifs = people.flatMap((p) => {
    const card = cards.find((c) => c.learnerId === p.id)!;
    const out = [];
    if (p.userId) out.push({ organizationId: orgId, userId: p.userId, kind: "info", title: "Votre bulletin est disponible", body: `${card.period} : retrouvez vos moyennes et l'appréciation de l'équipe pédagogique.`, href: "/portail/apprenant" });
    if (p.tutorUserId) out.push({ organizationId: orgId, userId: p.tutorUserId, kind: "info", title: `Bulletin de ${p.firstName} publié`, body: `${card.period} : le bulletin de votre apprenti est consultable.`, href: "/portail/entreprise" });
    return out;
  });
  if (notifs.length) await db.insert(notification).values(notifs);
  return cards.length;
}

export async function setPublished(id: string, published: boolean): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const card = await cardOf(ctx.org.id, id);
    if (!card) return fail("Bulletin introuvable.");
    if (published) {
      if (!card.appreciation) return fail("Rédigez l'appréciation avant de publier.");
      await publish(ctx.org.id, [card]);
    } else {
      await db.update(reportCard).set({ publishedAt: null }).where(eq(reportCard.id, id));
    }
    refresh();
    return ok(published ? "Bulletin validé et publié." : "Bulletin retiré du portail.");
  });
}

export async function publishAll(sessionId: string, period: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const cards = await db.select().from(reportCard).where(and(eq(reportCard.organizationId, ctx.org.id), eq(reportCard.sessionId, sessionId), eq(reportCard.period, period), isNull(reportCard.publishedAt)));
    const ready = cards.filter((c) => c.appreciation);
    if (!ready.length) return fail(cards.length ? "Les bulletins à publier n'ont pas encore d'appréciation." : "Tous les bulletins sont déjà publiés.");
    const n = await publish(ctx.org.id, ready);
    await audit(ctx, "bulletins.publication", sessionId, { period, bulletins: n });
    refresh();
    return ok(`${n} bulletin${n > 1 ? "s" : ""} publié${n > 1 ? "s" : ""} · apprenants et maîtres d'apprentissage prévenus.`);
  });
}
