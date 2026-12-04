"use server";
import { and, asc, db, eq, inArray, supportMessage, supportTicket, user } from "@trame/db";
import { sendTemplate, templates } from "@trame/auth/email";
import { draftMessage } from "@trame/ai";
import { env } from "@trame/env";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, ok, type ActionResult } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { PRIORITY_LABEL, TICKET_STATUS } from "@/lib/labels";

const STATUSES = ["ouvert", "en_cours", "resolu"] as const;
const PRIORITIES = ["basse", "normale", "haute"] as const;

async function loadTicket(id: string) {
  const [t] = await db.select().from(supportTicket).where(eq(supportTicket.id, id)).limit(1);
  return t ?? null;
}
const label = (t: { number: number; subject: string }) => `#${t.number} · ${t.subject}`;

/** Comptes console pouvant recevoir un ticket. */
async function isConsoleUser(id: string) {
  const [u] = await db.select({ id: user.id }).from(user).where(and(eq(user.id, id), inArray(user.role, ["superadmin", "support"]))).limit(1);
  return !!u;
}

const replySchema = z.object({
  body: z.string().trim().min(2, "Le message est trop court.").max(5000, "Le message dépasse 5 000 caractères."),
  internal: z.boolean(),
  notify: z.boolean(),
});

/** Répond au client (message public) ou ajoute une note interne. */
export async function replyTicket(ticketId: string, fd: FormData): Promise<ActionResult> {
  const g = await guard("support");
  if ("denied" in g) return g.denied;
  const parsed = replySchema.safeParse({
    body: String(fd.get("body") ?? ""),
    internal: fd.get("internal") === "on",
    notify: fd.get("notify") === "on",
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Message invalide.", { body: parsed.error.issues[0]?.message ?? "" });
  const { body, internal, notify } = parsed.data;

  const t = await loadTicket(ticketId);
  if (!t) return fail("Ticket introuvable.");

  await db.insert(supportMessage).values({ ticketId, authorName: g.ctx.user.name, fromStaff: true, internal, body });
  // Une réponse publique fait passer un ticket ouvert « en cours » ; l'horodatage est mis à jour dans tous les cas.
  await db.update(supportTicket)
    .set({ updatedAt: new Date(), ...(!internal && t.status === "ouvert" ? { status: "en_cours" } : {}) })
    .where(eq(supportTicket.id, ticketId));

  let emailedTo: string | null = null;
  let emailFailed = false;
  if (!internal && notify && t.authorUserId) {
    const [author] = await db.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, t.authorUserId)).limit(1);
    if (author?.email) {
      const r = await sendTemplate(author.email, templates.supportReplyEmail({
        name: author.name || t.authorName, ticket: label(t), body, agentName: g.ctx.user.name, url: `${env.WEB_URL}/app`,
      }));
      if (r.ok) emailedTo = author.email; else emailFailed = true;
    }
  }

  await audit(g.ctx, internal ? "Note interne ajoutée à un ticket" : "Réponse à un ticket de support", {
    target: label(t),
    organizationId: t.organizationId,
    meta: { ticketId, interne: internal, email: emailedTo ? "envoye" : emailFailed ? "echec" : "non" },
  });
  revalidatePath("/support");
  if (internal) return ok("Note interne ajoutée.");
  if (emailFailed) return ok("Réponse publiée, mais l’e-mail n’a pas pu être envoyé à l’auteur.");
  return ok(emailedTo ? `Réponse publiée et e-mail envoyé à ${emailedTo}.` : "Réponse publiée.");
}

const updateSchema = z.object({
  status: z.enum(STATUSES, { error: "Statut inconnu." }),
  priority: z.enum(PRIORITIES, { error: "Priorité inconnue." }),
  assignee: z.string().trim().max(200),
});

/** Statut, priorité et personne assignée. */
export async function updateTicket(ticketId: string, fd: FormData): Promise<ActionResult> {
  const g = await guard("support");
  if ("denied" in g) return g.denied;
  const parsed = updateSchema.safeParse({ status: fd.get("status"), priority: fd.get("priority"), assignee: String(fd.get("assignee") ?? "") });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Données invalides.");
  const t = await loadTicket(ticketId);
  if (!t) return fail("Ticket introuvable.");

  const assignee = parsed.data.assignee || null;
  if (assignee && !(await isConsoleUser(assignee))) return fail("Ce compte ne fait pas partie de l’équipe console.");

  const changes: Record<string, { avant: string | null; apres: string | null }> = {};
  if (parsed.data.status !== t.status) changes.statut = { avant: t.status, apres: parsed.data.status };
  if (parsed.data.priority !== t.priority) changes.priorite = { avant: t.priority, apres: parsed.data.priority };
  if (assignee !== t.assigneeUserId) changes.assigne = { avant: t.assigneeUserId, apres: assignee };
  if (!Object.keys(changes).length) return ok("Aucune modification.");

  await db.update(supportTicket)
    .set({ status: parsed.data.status, priority: parsed.data.priority, assigneeUserId: assignee, updatedAt: new Date() })
    .where(eq(supportTicket.id, ticketId));
  await audit(g.ctx, "Ticket de support mis à jour", { target: label(t), organizationId: t.organizationId, meta: { ticketId, ...changes } });
  revalidatePath("/support");
  const parts = [
    changes.statut ? `statut « ${TICKET_STATUS[parsed.data.status]} »` : null,
    changes.priorite ? `priorité ${PRIORITY_LABEL[parsed.data.priority]?.toLowerCase()}` : null,
    changes.assigne ? (assignee ? "nouvelle assignation" : "assignation retirée") : null,
  ].filter(Boolean);
  return ok(`Ticket #${t.number} mis à jour : ${parts.join(", ")}.`);
}

/** Changement rapide de statut (résoudre, rouvrir). */
export async function setTicketStatus(ticketId: string, status: string): Promise<ActionResult> {
  const g = await guard("support");
  if ("denied" in g) return g.denied;
  const s = z.enum(STATUSES).safeParse(status);
  if (!s.success) return fail("Statut inconnu.");
  const t = await loadTicket(ticketId);
  if (!t) return fail("Ticket introuvable.");
  if (t.status === s.data) return ok("Le ticket a déjà ce statut.");
  await db.update(supportTicket).set({ status: s.data, updatedAt: new Date() }).where(eq(supportTicket.id, ticketId));
  await audit(g.ctx, s.data === "resolu" ? "Ticket de support résolu" : "Ticket de support rouvert", {
    target: label(t), organizationId: t.organizationId, meta: { ticketId, avant: t.status, apres: s.data },
  });
  revalidatePath("/support");
  return ok(s.data === "resolu" ? `Ticket #${t.number} résolu.` : `Ticket #${t.number} rouvert.`);
}

/** S'assigne le ticket et le passe « en cours ». */
export async function takeTicket(ticketId: string): Promise<ActionResult> {
  const g = await guard("support");
  if ("denied" in g) return g.denied;
  const t = await loadTicket(ticketId);
  if (!t) return fail("Ticket introuvable.");
  if (t.assigneeUserId === g.ctx.user.id && t.status === "en_cours") return ok("Ce ticket vous est déjà assigné.");
  await db.update(supportTicket)
    .set({ assigneeUserId: g.ctx.user.id, status: t.status === "resolu" ? "resolu" : "en_cours", updatedAt: new Date() })
    .where(eq(supportTicket.id, ticketId));
  await audit(g.ctx, "Ticket de support pris en charge", { target: label(t), organizationId: t.organizationId, meta: { ticketId, avant: t.assigneeUserId } });
  revalidatePath("/support");
  return ok(`Ticket #${t.number} pris en charge.`);
}

/** Brouillon de réponse rédigé par Boost (jamais envoyé sans relecture). */
export async function suggestReply(ticketId: string): Promise<ActionResult<{ text: string }>> {
  const g = await guard("support");
  if ("denied" in g) return g.denied;
  const t = await loadTicket(ticketId);
  if (!t) return fail("Ticket introuvable.");
  // Seuls les messages publics servent de contexte : les notes internes ne doivent jamais fuiter vers le client.
  const msgs = await db
    .select({ authorName: supportMessage.authorName, fromStaff: supportMessage.fromStaff, body: supportMessage.body })
    .from(supportMessage)
    .where(and(eq(supportMessage.ticketId, ticketId), eq(supportMessage.internal, false)))
    .orderBy(asc(supportMessage.createdAt));
  const r = await draftMessage(
    { organizationId: null, userId: g.ctx.user.id, feature: "message.redaction" },
    `répondre au client au nom du support de trame, en signant « ${g.ctx.user.name} »`,
    { sujet: t.subject, client: t.authorName, echanges: msgs.slice(-6).map((m) => ({ de: m.fromStaff ? "support" : "client", texte: m.body.slice(0, 1200) })) },
  );
  if (r.fallback || !r.data) return fail(r.error ? "Boost n’a pas pu rédiger de proposition. Réessayez dans un instant." : "Boost n’est pas configuré (clé Groq manquante) : rédigez la réponse vous-même.");
  return ok("Proposition de Boost insérée : relisez-la avant l’envoi.", { text: r.data });
}
