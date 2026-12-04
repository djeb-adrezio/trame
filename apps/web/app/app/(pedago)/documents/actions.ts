"use server";

import { asStaff, audit, bool, fail, ok, optStr, str, type ActionState } from "@/lib/pedago/action";
import { escapeHtml } from "@/lib/pedago/attendance";
import { ACTIVE_STEPS } from "@/lib/pedago/data";
import { learnerVars } from "@/lib/pedago/documents";
import { DOC_KIND_LABEL, DOC_STATUS_LABEL, STANDARD_TEMPLATES, renderTemplate, unknownVariables } from "@/lib/pedago/templates";
import { fmtYmd, isHhmm, isYmd } from "@/lib/pedago/time";
import { sendEmail } from "@trame/auth";
import { layout } from "@trame/auth/email";
import { emailBrand } from "@/lib/brand/assets";
import { and, db, document, documentTemplate, eq, inArray, learner, notification, trainingSession } from "@trame/db";
import { revalidatePath } from "next/cache";

const STATUSES = ["genere", "a_signer", "signe", "archive"];

function refresh() {
  revalidatePath("/app/documents");
}

/** Création / modification d'un modèle de document. */
export async function saveTemplate(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const id = optStr(fd, "id");
    const kind = str(fd, "kind");
    const name = str(fd, "name").slice(0, 120);
    const body = str(fd, "body");
    if (!DOC_KIND_LABEL[kind]) return fail("Type de document inconnu.");
    if (!name) return fail("Donnez un nom au modèle.");
    if (body.length < 20) return fail("Le texte du modèle est trop court.");
    if (body.length > 20000) return fail("Le texte du modèle est trop long (20 000 caractères au plus).");
    const unknown = unknownVariables(body);
    if (unknown.length) return fail(`Variable${unknown.length > 1 ? "s" : ""} inconnue${unknown.length > 1 ? "s" : ""} : ${unknown.map((u) => `{{${u}}}`).join(", ")}.`);
    if (id) {
      const done = await db.update(documentTemplate).set({ kind, name, body }).where(and(eq(documentTemplate.id, id), eq(documentTemplate.organizationId, ctx.org.id))).returning({ id: documentTemplate.id });
      if (!done.length) return fail("Modèle introuvable.");
      await audit(ctx, "document.modele_modifie", id);
      refresh();
      return ok("Modèle enregistré.");
    }
    const [created] = await db.insert(documentTemplate).values({ organizationId: ctx.org.id, kind, name, body }).returning({ id: documentTemplate.id });
    await audit(ctx, "document.modele_cree", created!.id);
    refresh();
    return ok("Modèle créé.");
  });
}

export async function deleteTemplate(id: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const done = await db.delete(documentTemplate).where(and(eq(documentTemplate.id, id), eq(documentTemplate.organizationId, ctx.org.id))).returning({ name: documentTemplate.name });
    if (!done.length) return fail("Modèle introuvable.");
    await audit(ctx, "document.modele_supprime", id, { name: done[0]!.name });
    refresh();
    return ok("Modèle supprimé. Les documents déjà générés sont conservés.");
  });
}

/** Ajoute les modèles standard manquants (convocation, attestation, certificat de réalisation). */
export async function installStandardTemplates(): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const existing = await db.select({ kind: documentTemplate.kind, name: documentTemplate.name }).from(documentTemplate).where(eq(documentTemplate.organizationId, ctx.org.id));
    const missing = STANDARD_TEMPLATES.filter((t) => !existing.some((e) => e.name === t.name));
    if (!missing.length) return ok("Les modèles standard sont déjà installés.");
    await db.insert(documentTemplate).values(missing.map((t) => ({ organizationId: ctx.org.id, ...t })));
    refresh();
    return ok(`${missing.length} modèle${missing.length > 1 ? "s" : ""} standard ajouté${missing.length > 1 ? "s" : ""}.`);
  });
}

/**
 * Génération en masse : un document par apprenant actif de la session, à partir d'un modèle.
 * Le contenu est figé au moment de la génération (archive fidèle de ce qui a été remis).
 */
export async function generateDocuments(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const templateId = str(fd, "templateId");
    const sessionId = str(fd, "sessionId");
    const status = str(fd, "status") === "a_signer" ? "a_signer" : "genere";
    const email = bool(fd, "email");
    const date = str(fd, "date");
    const time = str(fd, "time");
    const [tpl] = await db.select().from(documentTemplate).where(and(eq(documentTemplate.id, templateId), eq(documentTemplate.organizationId, ctx.org.id)));
    if (!tpl) return fail("Choisissez un modèle.");
    const [ts] = await db.select({ id: trainingSession.id, name: trainingSession.name }).from(trainingSession).where(and(eq(trainingSession.id, sessionId), eq(trainingSession.organizationId, ctx.org.id)));
    if (!ts) return fail("Choisissez une session.");
    if (date && !isYmd(date)) return fail("Date invalide.");
    if (time && !isHhmm(time)) return fail("Heure invalide.");
    const selected = fd.getAll("learnerId").map(String).filter(Boolean);
    const learners = await db.select({ id: learner.id }).from(learner)
      .where(and(eq(learner.organizationId, ctx.org.id), eq(learner.sessionId, sessionId), inArray(learner.filStep, ACTIVE_STEPS), selected.length ? inArray(learner.id, selected) : undefined));
    if (!learners.length) return fail("Aucun apprenant actif dans cette session.");
    const extra: Record<string, string> = {};
    if (date) extra.date = fmtYmd(date, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    if (time) {
      const [h, m] = time.split(":");
      extra.heure = m === "00" ? `${Number(h)} h` : `${Number(h)} h ${m}`;
    }
    const people = await learnerVars(ctx, learners.map((l) => l.id), extra);
    const kindLabel = DOC_KIND_LABEL[tpl.kind] ?? "Document";
    const rows = people.map((p) => {
      const id = crypto.randomUUID();
      return {
        id, organizationId: ctx.org.id, learnerId: p.learnerId, kind: tpl.kind,
        title: `${tpl.name} — ${p.name}`.slice(0, 200),
        content: renderTemplate(tpl.body, p.vars), url: `/app/documents/${id}/pdf`, status,
      };
    });
    await db.insert(document).values(rows);
    let mailed = 0;
    if (email) {
      for (const p of people) {
        if (!p.email) continue;
        const content = rows.find((r) => r.learnerId === p.learnerId)!.content;
        const res = await sendEmail({
          to: p.email, subject: `${kindLabel} — ${ctx.org.name}`, tag: `document-${tpl.kind}`, text: content,
          html: layout({ brand: emailBrand(ctx), title: tpl.name, intro: escapeHtml(content).replace(/\n/g, "<br>"), outro: status === "a_signer" ? "Ce document vous attend pour signature dans votre espace apprenant." : `${escapeHtml(ctx.org.name)} — envoyé via trame.` }),
        });
        if (res.ok) mailed++;
      }
    }
    const notifs = people.filter((p) => p.userId).map((p) => ({
      organizationId: ctx.org.id, userId: p.userId!, kind: "info",
      title: status === "a_signer" ? `${kindLabel} à signer` : `Nouveau document : ${kindLabel.toLowerCase()}`,
      body: tpl.name, href: "/portail/apprenant/documents",
    }));
    if (notifs.length) await db.insert(notification).values(notifs);
    await audit(ctx, "document.generation_masse", tpl.id, { session: ts.name, n: rows.length, status, mailed });
    refresh();
    return ok(`${rows.length} document${rows.length > 1 ? "s" : ""} généré${rows.length > 1 ? "s" : ""}${email ? ` · ${mailed} e-mail${mailed > 1 ? "s" : ""} envoyé${mailed > 1 ? "s" : ""}` : ""}.`);
  });
}

async function applyStatus(orgId: string, ids: string[], status: string) {
  return db.update(document)
    .set({ status, ...(status === "signe" ? { signedAt: new Date() } : status === "genere" || status === "a_signer" ? { signedAt: null } : {}) })
    .where(and(eq(document.organizationId, orgId), inArray(document.id, ids)))
    .returning({ id: document.id });
}

/** Changement de statut d'un document (signature, archivage, restauration). */
export async function setDocumentStatus(id: string, status: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    if (!STATUSES.includes(status)) return fail("Statut inconnu.");
    const [cur] = await db.select({ kind: document.kind, status: document.status }).from(document).where(and(eq(document.id, id), eq(document.organizationId, ctx.org.id)));
    if (!cur) return fail("Document introuvable.");
    if ((cur.kind === "pv" || cur.kind === "releve") && status !== "archive" && cur.status === "signe") return fail("Ce document officiel est signé : il ne peut qu'être archivé.");
    await applyStatus(ctx.org.id, [id], status);
    await audit(ctx, `document.${status}`, id);
    refresh();
    return ok(status === "archive" ? "Document archivé." : status === "signe" ? "Document marqué comme signé." : status === "a_signer" ? "Signature demandée." : "Document restauré.");
  });
}

/** Action groupée sur la sélection du tableau. */
export async function bulkDocuments(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const ids = fd.getAll("ids").map(String).filter(Boolean);
    const status = str(fd, "bulk");
    if (!ids.length) return fail("Sélectionnez au moins un document.");
    if (!["a_signer", "signe", "archive"].includes(status)) return fail("Action inconnue.");
    const done = await applyStatus(ctx.org.id, ids.slice(0, 500), status);
    await audit(ctx, `document.groupe_${status}`, undefined, { n: done.length });
    refresh();
    return ok(`${done.length} document${done.length > 1 ? "s" : ""} : ${DOC_STATUS_LABEL[status]!.toLowerCase()}.`);
  });
}
