"use server";
import { draftMessage } from "@trame/ai";
import { layout, sendEmail } from "@trame/auth/email";
import { emailBrand, type EmailBrand } from "@/lib/brand/assets";
import { and, campaign, db, desc, eq, isNull, message, notification } from "@trame/db";
import { refresh, revalidatePath } from "next/cache";
import { ActionError, staffAction } from "@/lib/app/ctx";
import type { ActionResult } from "@/lib/app/result";
import { optStr, safe, str } from "@/lib/app/safe";
import { AUDIENCES, MAX_RECIPIENTS, audienceKeyFromLabel, audienceRecipients, escapeHtml, resolveParticipants, type AudienceKey } from "./_lib";

const htmlBody = (body: string) => escapeHtml(body).replace(/\n/g, "<br>");

/** Envoie un message dans un fil (application ou e-mail). */
export async function sendThreadMessage(threadKey: string, _: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    const p = (await resolveParticipants(ctx.org.id, [threadKey])).get(threadKey);
    if (!p) throw new ActionError("Destinataire introuvable dans cet espace.");
    const body = str(fd, "body");
    if (body.length < 2) throw new ActionError("Écrivez votre message avant de l'envoyer.");
    if (body.length > 5000) throw new ActionError("Message trop long (5 000 caractères au maximum).");
    const channel = str(fd, "channel") === "email" ? "email" : "app";
    const subject = optStr(fd, "subject") ?? (channel === "email" ? `Message de ${ctx.org.name}` : null);
    if (channel === "email") {
      if (!p.email) throw new ActionError(`Aucune adresse e-mail connue pour ${p.name}.`);
      const r = await sendEmail({
        to: p.email, subject: subject!, tag: "messagerie",
        html: layout({ brand: emailBrand(ctx), title: subject!, intro: htmlBody(body), outro: `Message envoyé par ${escapeHtml(ctx.user.name)} — ${escapeHtml(ctx.org.name)}. Répondez directement à cet e-mail ou depuis votre espace trame.` }),
        text: `${body}\n\n— ${ctx.user.name}, ${ctx.org.name}`,
      });
      if (!r.ok) throw new ActionError("L'e-mail n'a pas pu être envoyé. Réessayez dans un instant.");
    }
    await db.insert(message).values({
      organizationId: ctx.org.id, threadKey, fromUserId: ctx.user.id, fromName: ctx.user.name,
      toUserId: p.userId, toLearnerId: p.learnerId, channel, subject, body, readAt: null,
    });
    if (p.userId) {
      await db.insert(notification).values({
        organizationId: ctx.org.id, userId: p.userId, kind: "info", title: `Nouveau message de ${ctx.org.name}`,
        body: body.length > 120 ? `${body.slice(0, 117)}…` : body,
      });
    }
    revalidatePath("/app/messagerie");
    return { ok: true, message: channel === "email" ? `E-mail envoyé à ${p.name}.` : `Message envoyé à ${p.name}.` };
  });
}

/** Marque comme lus les messages du fil reçus par l'utilisateur courant. */
export async function markThreadRead(threadKey: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ readOnly: true });
    await db.update(message).set({ readAt: new Date() })
      .where(and(eq(message.organizationId, ctx.org.id), eq(message.threadKey, threadKey), eq(message.toUserId, ctx.user.id), isNull(message.readAt)));
    refresh();
    return { ok: true };
  });
}

/** Boost propose une réponse à partir des derniers messages du fil. */
export async function draftThreadReply(threadKey: string, hint: string): Promise<ActionResult<{ text: string; fallback: boolean }>> {
  return safe(async () => {
    const ctx = await staffAction({ readOnly: true });
    const p = (await resolveParticipants(ctx.org.id, [threadKey])).get(threadKey);
    if (!p) throw new ActionError("Destinataire introuvable dans cet espace.");
    const last = await db.select({ fromName: message.fromName, body: message.body, at: message.createdAt }).from(message)
      .where(and(eq(message.organizationId, ctx.org.id), eq(message.threadKey, threadKey))).orderBy(desc(message.createdAt)).limit(6);
    const r = await draftMessage(
      { organizationId: ctx.org.id, userId: ctx.user.id, feature: "message.redaction" },
      hint.trim() || (last.length ? `répondre au dernier message de ${p.name}` : `prendre contact avec ${p.name}`),
      { centre: ctx.org.name, signataire: ctx.user.name, destinataire: { nom: p.name, type: p.kind, details: p.sub }, derniers_messages: last.reverse().map((m) => ({ de: m.fromName, texte: m.body })) },
    );
    const text = r.data || `Bonjour ${p.name},\n\n\n\nBien cordialement,\n${ctx.user.name}\n${ctx.org.name}`;
    return { ok: true, data: { text, fallback: r.fallback || !r.data } };
  });
}

/** Boost rédige le corps d'une campagne. */
export async function draftCampaign(name: string, audience: string, hint: string): Promise<ActionResult<{ text: string; fallback: boolean }>> {
  return safe(async () => {
    const ctx = await staffAction({ readOnly: true });
    const label = AUDIENCES[audience as AudienceKey] ?? audience;
    const r = await draftMessage(
      { organizationId: ctx.org.id, userId: ctx.user.id, feature: "campagne.redaction" },
      `une campagne e-mail « ${name || "sans titre"} » destinée à : ${label}${hint ? `. Consignes : ${hint}` : ""}`,
      { centre: ctx.org.name, ville: ctx.tenant.city, signataire: ctx.user.name },
    );
    return { ok: true, data: { text: r.data || "", fallback: r.fallback || !r.data } };
  });
}

async function deliver(orgId: string, orgName: string, senderName: string, c: { name: string; subject: string | null; body: string; audience: string }, brand: EmailBrand) {
  const key = audienceKeyFromLabel(c.audience);
  if (!key) throw new ActionError("Audience inconnue pour cette campagne.");
  const all = await audienceRecipients(orgId, key);
  if (!all.length) throw new ActionError("Aucun destinataire avec une adresse e-mail dans cette audience.");
  const list = all.slice(0, MAX_RECIPIENTS);
  const subject = c.subject || c.name;
  let sent = 0;
  for (const r of list) {
    const res = await sendEmail({
      to: r.email, subject, tag: "campagne",
      html: layout({ brand, title: subject, intro: htmlBody(c.body), outro: `Vous recevez cet e-mail de la part de ${escapeHtml(orgName)} (${escapeHtml(senderName)}).` }),
      text: `${c.body}\n\n— ${orgName}`,
    });
    if (res.ok) sent++;
  }
  return { sent, total: all.length };
}

/** Crée une campagne : brouillon, programmée ou envoyée immédiatement (bouton cliqué = `intent`). */
export async function saveCampaign(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    const name = str(fd, "name");
    if (name.length < 3) throw new ActionError("Donnez un nom à la campagne.");
    const audKey = str(fd, "audience") as AudienceKey;
    if (!AUDIENCES[audKey]) throw new ActionError("Choisissez une audience.");
    const body = str(fd, "body");
    if (body.length < 10) throw new ActionError("Le message de la campagne est trop court.");
    const subject = optStr(fd, "subject");
    const intent = str(fd, "intent") || "brouillon";
    let scheduledAt: Date | null = null;
    if (intent === "programmer") {
      const raw = str(fd, "scheduledAt");
      scheduledAt = raw ? new Date(`${raw}:00+04:00`) : null;
      if (!scheduledAt || Number.isNaN(scheduledAt.getTime())) throw new ActionError("Indiquez la date et l'heure d'envoi.");
      if (scheduledAt.getTime() < Date.now()) throw new ActionError("La date d'envoi doit être dans le futur.");
    }
    const recipients = (await audienceRecipients(ctx.org.id, audKey)).length;
    const base = { organizationId: ctx.org.id, name, channel: "email", audience: AUDIENCES[audKey], subject, body, recipients: Math.min(recipients, MAX_RECIPIENTS) };
    if (intent === "envoyer") {
      const { sent, total } = await deliver(ctx.org.id, ctx.org.name, ctx.user.name, base, emailBrand(ctx));
      await db.insert(campaign).values({ ...base, status: "envoyee", sentAt: new Date(), recipients: sent });
      revalidatePath("/app/messagerie");
      return { ok: true, message: `Campagne envoyée à ${sent} destinataire${sent > 1 ? "s" : ""}${total > MAX_RECIPIENTS ? ` (limite de ${MAX_RECIPIENTS} atteinte sur ${total})` : ""}.` };
    }
    await db.insert(campaign).values({ ...base, status: intent === "programmer" ? "programmee" : "brouillon", scheduledAt });
    revalidatePath("/app/messagerie");
    return { ok: true, message: intent === "programmer" ? "Campagne programmée." : "Brouillon de campagne enregistré." };
  });
}

/** Envoie tout de suite une campagne en brouillon ou programmée. */
export async function sendCampaignNow(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    const [c] = await db.select().from(campaign).where(and(eq(campaign.id, id), eq(campaign.organizationId, ctx.org.id))).limit(1);
    if (!c) throw new ActionError("Campagne introuvable dans cet espace.");
    if (c.status === "envoyee") throw new ActionError("Cette campagne a déjà été envoyée.");
    if (c.channel !== "email") throw new ActionError("Seules les campagnes e-mail peuvent être envoyées depuis trame pour le moment.");
    const { sent } = await deliver(ctx.org.id, ctx.org.name, ctx.user.name, c, emailBrand(ctx));
    await db.update(campaign).set({ status: "envoyee", sentAt: new Date(), recipients: sent }).where(and(eq(campaign.id, c.id), eq(campaign.organizationId, ctx.org.id)));
    revalidatePath("/app/messagerie");
    return { ok: true, message: `Campagne « ${c.name} » envoyée à ${sent} destinataire${sent > 1 ? "s" : ""}.` };
  });
}

/** Supprime une campagne non envoyée. */
export async function deleteCampaign(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    const [c] = await db.select().from(campaign).where(and(eq(campaign.id, id), eq(campaign.organizationId, ctx.org.id))).limit(1);
    if (!c) throw new ActionError("Campagne introuvable dans cet espace.");
    if (c.status === "envoyee") throw new ActionError("Une campagne envoyée est conservée pour l'historique.");
    await db.delete(campaign).where(and(eq(campaign.id, c.id), eq(campaign.organizationId, ctx.org.id)));
    revalidatePath("/app/messagerie");
    return { ok: true, message: `Campagne « ${c.name} » supprimée.` };
  });
}

