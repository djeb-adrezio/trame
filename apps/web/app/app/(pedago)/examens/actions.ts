"use server";

import { asStaff, audit, bool, fail, num, ok, optStr, str, type ActionState } from "@/lib/pedago/action";
import { escapeHtml } from "@/lib/pedago/attendance";
import { learnerVars } from "@/lib/pedago/documents";
import { DECISION_LABEL, DECISIONS, PASS_MARK, examBlocks, examMention, proposeDecision, type Decision, type ExamBlock } from "@/lib/pedago/exams";
import { renderTemplate } from "@/lib/pedago/templates";
import { fmtYmd, isHhmm, isYmd } from "@/lib/pedago/time";
import type { OrgContext } from "@/lib/session";
import { sendEmail } from "@trame/auth";
import { layout } from "@trame/auth/email";
import { emailBrand } from "@/lib/brand/assets";
import { and, db, document, eq, examResult, examSession, filEvent, formation, inArray, learner, notification, trainingSession } from "@trame/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

function refresh(id?: string) {
  revalidatePath("/app/examens");
  if (id) revalidatePath(`/app/examens/${id}`);
  revalidatePath("/app/documents");
}

async function examOf(orgId: string, id: string) {
  const [row] = await db
    .select({ exam: examSession, sessionName: trainingSession.name, formationTitle: formation.title, programme: formation.programme })
    .from(examSession)
    .innerJoin(trainingSession, eq(trainingSession.id, examSession.trainingSessionId))
    .innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .where(and(eq(examSession.id, id), eq(examSession.organizationId, orgId)));
  return row ?? null;
}

function readJury(fd: FormData) {
  const names = fd.getAll("juryName").map((v) => String(v).trim());
  const roles = fd.getAll("juryRole").map((v) => String(v).trim());
  return names.map((name, i) => ({ name: name.slice(0, 80), role: (roles[i] ?? "").slice(0, 80) || "Membre du jury" })).filter((j) => j.name);
}

/** Création / modification d'une session d'examen (intitulé, date, jury). */
export async function saveExamSession(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const id = optStr(fd, "id");
    const trainingSessionId = str(fd, "trainingSessionId");
    const title = str(fd, "title").slice(0, 160);
    const date = str(fd, "date");
    const jury = readJury(fd);
    if (!isYmd(date)) return fail("Indiquez la date du jury.");
    if (jury.length === 0) return fail("Le jury doit compter au moins un membre (son président).");
    if (id) {
      const cur = await examOf(ctx.org.id, id);
      if (!cur) return fail("Session d'examen introuvable.");
      if (cur.exam.status === "pv_signe" || cur.exam.status === "publie") return fail("Le PV est signé : la composition du jury ne peut plus changer.");
      await db.update(examSession).set({ title: title || cur.exam.title, date, jury }).where(and(eq(examSession.id, id), eq(examSession.organizationId, ctx.org.id)));
      await audit(ctx, "examen.modifie", id, { jury: jury.length });
      refresh(id);
      return ok("Session d'examen mise à jour.");
    }
    const [ts] = await db.select({ id: trainingSession.id, name: trainingSession.name }).from(trainingSession)
      .where(and(eq(trainingSession.id, trainingSessionId), eq(trainingSession.organizationId, ctx.org.id)));
    if (!ts) return fail("Choisissez la session de formation concernée.");
    const [created] = await db.insert(examSession).values({ organizationId: ctx.org.id, trainingSessionId, title: title || `Jury de certification — ${ts.name}`, date, jury }).returning({ id: examSession.id });
    await audit(ctx, "examen.cree", created!.id);
    refresh();
    return ok("Session d'examen créée.", { data: { id: created!.id } });
  });
}

export async function deleteExamSession(id: string): Promise<ActionState> {
  const res = await asStaff(async (ctx) => {
    const cur = await examOf(ctx.org.id, id);
    if (!cur) return fail("Session d'examen introuvable.");
    if (cur.exam.status !== "preparation") return fail("Seule une session en préparation peut être supprimée.");
    const results = await db.select({ blocks: examResult.blocks, decision: examResult.decision }).from(examResult).where(eq(examResult.examSessionId, id));
    if (results.some((r) => (r.blocks ?? []).length || r.decision)) return fail("Des notes ont déjà été saisies : la session ne peut pas être supprimée.");
    await db.delete(examSession).where(and(eq(examSession.id, id), eq(examSession.organizationId, ctx.org.id)));
    await audit(ctx, "examen.supprime", id, { title: cur.exam.title });
    refresh();
    return ok("Session d'examen supprimée.");
  });
  // La page de la session n'existe plus : retour à la liste.
  if (res?.ok) redirect("/app/examens");
  return res;
}

async function moveStep(ctx: OrgContext, learnerIds: string[], from: string[], to: string, note: string) {
  if (!learnerIds.length) return 0;
  const rows = await db.select({ id: learner.id, step: learner.filStep }).from(learner)
    .where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.id, learnerIds), inArray(learner.filStep, from)));
  if (!rows.length) return 0;
  await db.update(learner).set({ filStep: to }).where(inArray(learner.id, rows.map((r) => r.id)));
  await db.insert(filEvent).values(rows.map((r) => ({ organizationId: ctx.org.id, learnerId: r.id, fromStep: r.step, toStep: to, note, actorLabel: ctx.user.name })));
  return rows.length;
}

/** Inscription des candidats : une ligne de résultat vide par candidat ; l'apprenant passe à l'étape « Examen ». */
export async function registerCandidates(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const id = str(fd, "examId");
    const cur = await examOf(ctx.org.id, id);
    if (!cur) return fail("Session d'examen introuvable.");
    if (cur.exam.status !== "preparation" && cur.exam.status !== "deliberation") return fail("Les inscriptions sont closes : le PV est signé.");
    const wanted = fd.getAll("learnerId").map(String);
    if (!wanted.length) return fail("Sélectionnez au moins un candidat.");
    const valid = await db.select({ id: learner.id }).from(learner)
      .where(and(eq(learner.organizationId, ctx.org.id), eq(learner.sessionId, cur.exam.trainingSessionId), inArray(learner.id, wanted), inArray(learner.filStep, ["formation", "examen"])));
    if (!valid.length) return fail("Aucun de ces apprenants ne peut être inscrit (session ou étape du parcours différente).");
    const ids = valid.map((v) => v.id);
    const inserted = await db.insert(examResult).values(ids.map((learnerId) => ({ organizationId: ctx.org.id, examSessionId: id, learnerId, blocks: [] })))
      .onConflictDoNothing().returning({ id: examResult.id });
    await moveStep(ctx, ids, ["formation"], "examen", `Inscription : ${cur.exam.title}`);
    await audit(ctx, "examen.candidats_inscrits", id, { n: inserted.length });
    refresh(id);
    return ok(inserted.length ? `${inserted.length} candidat${inserted.length > 1 ? "s" : ""} inscrit${inserted.length > 1 ? "s" : ""}.` : "Ces candidats étaient déjà inscrits.");
  });
}

export async function unregisterCandidate(examId: string, learnerId: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const cur = await examOf(ctx.org.id, examId);
    if (!cur) return fail("Session d'examen introuvable.");
    if (cur.exam.status !== "preparation" && cur.exam.status !== "deliberation") return fail("Le PV est signé : la liste des candidats est figée.");
    const del = await db.delete(examResult).where(and(eq(examResult.examSessionId, examId), eq(examResult.learnerId, learnerId), eq(examResult.organizationId, ctx.org.id))).returning({ id: examResult.id });
    if (!del.length) return fail("Candidat introuvable.");
    await moveStep(ctx, [learnerId], ["examen"], "formation", `Désinscription : ${cur.exam.title}`);
    await audit(ctx, "examen.candidat_retire", examId, { learnerId });
    refresh(examId);
    return ok("Candidat retiré de la session.");
  });
}

/** Convocations : un document par candidat (PDF) et, si demandé, un e-mail. */
export async function sendConvocations(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const id = str(fd, "examId");
    const cur = await examOf(ctx.org.id, id);
    if (!cur) return fail("Session d'examen introuvable.");
    const time = str(fd, "time");
    const place = str(fd, "place").slice(0, 160);
    const body = str(fd, "body");
    const email = bool(fd, "email");
    if (!isHhmm(time)) return fail("Indiquez l'heure de convocation.");
    if (!place) return fail("Indiquez le lieu de l'épreuve.");
    if (body.length < 20) return fail("Le texte de la convocation est trop court.");
    const candidates = await db.select({ learnerId: examResult.learnerId }).from(examResult).where(and(eq(examResult.examSessionId, id), eq(examResult.organizationId, ctx.org.id)));
    if (!candidates.length) return fail("Aucun candidat inscrit à convoquer.");
    const [h, m] = time.split(":");
    const heure = m === "00" ? `${Number(h)} h` : `${Number(h)} h ${m}`;
    const people = await learnerVars(ctx, candidates.map((c) => c.learnerId), {
      date: fmtYmd(cur.exam.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
      heure,
      site: place,
    });
    let mailed = 0;
    for (const p of people) {
      const content = renderTemplate(body, p.vars);
      const docId = crypto.randomUUID();
      await db.insert(document).values({
        id: docId, organizationId: ctx.org.id, learnerId: p.learnerId, kind: "convocation",
        title: `Convocation — ${cur.exam.title.replace(/^Jury de certification — /, "")} — ${p.name}`.slice(0, 240),
        content, url: `/app/documents/${docId}/pdf`, status: "genere",
      });
      if (email && p.email) {
        const subject = `Convocation : ${cur.exam.title}`;
        const res = await sendEmail({
          to: p.email, subject, tag: "convocation-examen", text: content,
          html: layout({ brand: emailBrand(ctx), title: "Convocation à l'examen", intro: escapeHtml(content).replace(/\n/g, "<br>"), outro: `${escapeHtml(ctx.org.name)} — envoyé via trame.` }),
        });
        if (res.ok) mailed++;
      }
      if (p.userId) {
        await db.insert(notification).values({ organizationId: ctx.org.id, userId: p.userId, kind: "info", title: "Vous êtes convoqué·e à l'examen", body: `${fmtYmd(cur.exam.date, { day: "numeric", month: "long" })} à ${heure} — ${place}.`, href: "/portail/apprenant/documents" });
      }
    }
    await audit(ctx, "examen.convocations", id, { n: people.length, mailed });
    refresh(id);
    return ok(`${people.length} convocation${people.length > 1 ? "s" : ""} générée${people.length > 1 ? "s" : ""}${email ? ` · ${mailed} e-mail${mailed > 1 ? "s" : ""} envoyé${mailed > 1 ? "s" : ""}` : ""}.`);
  });
}

export async function openDeliberation(examId: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const cur = await examOf(ctx.org.id, examId);
    if (!cur) return fail("Session d'examen introuvable.");
    if (cur.exam.status !== "preparation") return fail("La délibération est déjà ouverte.");
    const [n] = await db.select({ id: examResult.id }).from(examResult).where(eq(examResult.examSessionId, examId)).limit(1);
    if (!n) return fail("Inscrivez au moins un candidat avant d'ouvrir la délibération.");
    if (!cur.exam.jury.length) return fail("Composez le jury avant d'ouvrir la délibération.");
    await db.update(examSession).set({ status: "deliberation" }).where(eq(examSession.id, examId));
    await audit(ctx, "examen.deliberation_ouverte", examId);
    refresh(examId);
    return ok("Délibération ouverte : saisissez les notes par bloc.");
  });
}

/** Saisie des notes d'un candidat (par bloc) et décision du jury. */
export async function saveExamResult(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const examId = str(fd, "examId");
    const learnerId = str(fd, "learnerId");
    const cur = await examOf(ctx.org.id, examId);
    if (!cur) return fail("Session d'examen introuvable.");
    if (cur.exam.status !== "deliberation") return fail(cur.exam.status === "preparation" ? "Ouvrez d'abord la délibération." : "Le PV est signé : les résultats ne sont plus modifiables.");
    const [row] = await db.select().from(examResult).where(and(eq(examResult.examSessionId, examId), eq(examResult.learnerId, learnerId), eq(examResult.organizationId, ctx.org.id)));
    if (!row) return fail("Candidat introuvable.");
    const all = await db.select({ blocks: examResult.blocks }).from(examResult).where(eq(examResult.examSessionId, examId));
    const blocks = examBlocks(cur.programme, all);
    const absent = bool(fd, "absent");
    const scores: Array<number | null> = [];
    const stored: ExamBlock[] = [];
    for (let i = 0; i < blocks.length; i++) {
      const raw = str(fd, `score_${i}`);
      const n = raw ? num(raw) : null;
      if (raw && (n === null || n < 0 || n > 20)) return fail(`${blocks[i]} : la note doit être comprise entre 0 et 20.`);
      const v = n === null ? null : Math.round(n * 100) / 100;
      scores.push(v);
      if (v !== null) stored.push({ block: blocks[i]!, score: v, validated: v >= PASS_MARK });
    }
    const auto = proposeDecision(scores, absent);
    const choice = str(fd, "decision");
    let decision: Decision | null = auto.decision;
    if (choice && choice !== "auto") {
      if (!DECISIONS.includes(choice as Decision)) return fail("Décision inconnue.");
      decision = choice as Decision;
    }
    const mention = decision === "admis" ? (optStr(fd, "mention") === "aucune" ? null : examMention(auto.average)) : null;
    await db.update(examResult).set({
      blocks: absent ? [] : stored,
      average: absent || auto.average === null ? null : String(auto.average),
      decision,
      mention,
    }).where(eq(examResult.id, row.id));
    refresh(examId);
    return ok(decision ? `Résultat enregistré : ${DECISION_LABEL[decision]}${mention ? `, mention ${mention}` : ""}.` : "Notes enregistrées (décision en attente).");
  });
}

/** Signature du PV : statut « pv_signe », document PV archivé dans les documents de l'espace. */
export async function signPv(examId: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const cur = await examOf(ctx.org.id, examId);
    if (!cur) return fail("Session d'examen introuvable.");
    if (cur.exam.status !== "deliberation") return fail("Le PV ne peut être signé qu'à l'issue de la délibération.");
    const results = await db.select({ decision: examResult.decision }).from(examResult).where(eq(examResult.examSessionId, examId));
    if (!results.length) return fail("Aucun candidat : rien à signer.");
    const missing = results.filter((r) => !r.decision).length;
    if (missing) return fail(`${missing} candidat${missing > 1 ? "s n'ont" : " n'a"} pas encore de décision du jury.`);
    if (!cur.exam.jury.length) return fail("La composition du jury est vide.");
    const now = new Date();
    const url = `/app/examens/${examId}/pv`;
    await db.update(examSession).set({ status: "pv_signe", pvSignedAt: now, pvUrl: url }).where(eq(examSession.id, examId));
    await db.insert(document).values({ organizationId: ctx.org.id, kind: "pv", title: `PV de délibération — ${cur.exam.title}`.slice(0, 200), url, status: "signe", signedAt: now });
    await audit(ctx, "examen.pv_signe", examId, { candidats: results.length });
    refresh(examId);
    return ok("PV signé par le jury.");
  });
}

export async function reopenDeliberation(examId: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const cur = await examOf(ctx.org.id, examId);
    if (!cur) return fail("Session d'examen introuvable.");
    if (cur.exam.status !== "pv_signe") return fail("Seul un PV signé et non publié peut être rouvert.");
    await db.update(examSession).set({ status: "deliberation", pvSignedAt: null, pvDepositedAt: null }).where(eq(examSession.id, examId));
    await db.update(document).set({ status: "archive" }).where(and(eq(document.organizationId, ctx.org.id), eq(document.kind, "pv"), eq(document.url, `/app/examens/${examId}/pv`)));
    await audit(ctx, "examen.deliberation_rouverte", examId);
    refresh(examId);
    return ok("Délibération rouverte : le PV précédent est archivé.");
  });
}

export async function depositPv(examId: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const cur = await examOf(ctx.org.id, examId);
    if (!cur) return fail("Session d'examen introuvable.");
    if (cur.exam.status !== "pv_signe" && cur.exam.status !== "publie") return fail("Signez d'abord le PV.");
    await db.update(examSession).set({ pvDepositedAt: new Date() }).where(eq(examSession.id, examId));
    await audit(ctx, "examen.pv_depose", examId);
    refresh(examId);
    return ok("Dépôt du PV auprès du certificateur enregistré.");
  });
}

/**
 * Publication des résultats : les admis passent à l'étape « Certification » (Fil),
 * chaque candidat reçoit son relevé de notes et une notification.
 */
export async function publishResults(examId: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const cur = await examOf(ctx.org.id, examId);
    if (!cur) return fail("Session d'examen introuvable.");
    if (cur.exam.status !== "pv_signe") return fail("Les résultats se publient après la signature du PV.");
    const results = await db.select({ r: examResult, userId: learner.userId, email: learner.email, firstName: learner.firstName, lastName: learner.lastName })
      .from(examResult).innerJoin(learner, eq(learner.id, examResult.learnerId))
      .where(and(eq(examResult.examSessionId, examId), eq(examResult.organizationId, ctx.org.id)));
    const now = new Date();
    await db.update(examSession).set({ status: "publie", publishedAt: now }).where(eq(examSession.id, examId));
    const admitted = results.filter((x) => x.r.decision === "admis").map((x) => x.r.learnerId);
    const moved = await moveStep(ctx, admitted, ["formation", "examen"], "certification", `Admis·e — ${cur.exam.title}`);
    for (const x of results) {
      const url = `/app/examens/${examId}/releve/${x.r.learnerId}`;
      await db.update(examResult).set({ transcriptUrl: url }).where(eq(examResult.id, x.r.id));
      await db.insert(document).values({
        organizationId: ctx.org.id, learnerId: x.r.learnerId, kind: "releve",
        title: `Relevé de notes — ${cur.formationTitle} — ${x.firstName} ${x.lastName}`.slice(0, 200), url, status: "signe", signedAt: now,
      });
      const label = DECISION_LABEL[x.r.decision ?? ""] ?? "Résultat";
      if (x.userId) {
        await db.insert(notification).values({
          organizationId: ctx.org.id, userId: x.userId, kind: x.r.decision === "admis" ? "succes" : "info",
          title: "Vos résultats d'examen sont publiés", body: `${cur.formationTitle} : ${label.toLowerCase()}${x.r.mention ? `, mention ${x.r.mention}` : ""}.`, href: "/portail/apprenant/notes",
        });
      }
      if (x.email) {
        await sendEmail({
          to: x.email, subject: `Résultats : ${cur.formationTitle}`, tag: "resultats-examen",
          text: `Bonjour ${x.firstName},\n\nLe jury du ${fmtYmd(cur.exam.date, { day: "numeric", month: "long", year: "numeric" })} a délibéré. Décision : ${label}${x.r.mention ? `, mention ${x.r.mention}` : ""}.\nVotre relevé de notes est disponible dans votre espace.\n\n${ctx.org.name}`,
          html: layout({ brand: emailBrand(ctx),
            title: x.r.decision === "admis" ? `Félicitations ${escapeHtml(x.firstName)} !` : "Vos résultats sont disponibles",
            intro: `Le jury du ${fmtYmd(cur.exam.date, { day: "numeric", month: "long", year: "numeric" })} a délibéré pour <b>${escapeHtml(cur.formationTitle)}</b>.<br>Décision : <b>${escapeHtml(label)}</b>${x.r.mention ? `, mention ${escapeHtml(x.r.mention)}` : ""}.`,
            outro: "Votre relevé de notes est disponible dans votre espace apprenant.",
          }),
        });
      }
    }
    await audit(ctx, "examen.resultats_publies", examId, { candidats: results.length, admis: admitted.length });
    refresh(examId);
    return ok(`Résultats publiés : ${admitted.length} admis sur ${results.length}${moved ? ` · ${moved} parcours passé${moved > 1 ? "s" : ""} à « Certification »` : ""}.`);
  });
}
