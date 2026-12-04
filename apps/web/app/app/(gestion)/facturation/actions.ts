"use server";
import { sendTemplate, templates } from "@trame/auth/email";
import { emailBrand } from "@/lib/brand/assets";
import { euros, dateCourte, fullName } from "@trame/core";
import { and, company, contract, db, eq, ilike, inArray, invoice, learner, message } from "@trame/db";
import { revalidatePath } from "next/cache";
import { ActionError, actorLabel, staffAction, type OrgContext } from "@/lib/app/ctx";
import { isPayerType, PAYER_TYPES } from "@/lib/app/facturation-labels";
import { isOverdue, nextInvoiceNumber, todayYmd } from "@/lib/app/facturation";
import type { ActionResult } from "@/lib/app/result";
import { bool, optCents, optStr, safe, str } from "@/lib/app/safe";

function revalidate() {
  revalidatePath("/app/facturation");
}

async function invoiceOf(ctx: OrgContext, id: string) {
  const [row] = await db.select().from(invoice).where(and(eq(invoice.id, id), eq(invoice.organizationId, ctx.org.id))).limit(1);
  if (!row) throw new ActionError("Facture introuvable dans cet espace.");
  return row;
}

/* ---------- Création ---------- */
export async function createInvoice(_prev: ActionResult<unknown> | null, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "facturation" });
    const contractId = optStr(fd, "contractId");
    let learnerId: string | null = null;
    let fromContract: { funder: string | null; type: string; companyName: string | null } | null = null;
    if (contractId) {
      const [c] = await db.select({ c: contract, companyName: company.name }).from(contract)
        .leftJoin(company, eq(company.id, contract.companyId))
        .where(and(eq(contract.id, contractId), eq(contract.organizationId, ctx.org.id))).limit(1);
      if (!c) throw new ActionError("Contrat introuvable dans cet espace.");
      learnerId = c.c.learnerId;
      fromContract = { funder: c.c.funder, type: c.c.type, companyName: c.companyName };
    }
    const payerType = str(fd, "payerType") || (fromContract ? (fromContract.type === "cpf" ? "cpf" : fromContract.type === "convention" ? "entreprise" : "opco") : "");
    if (!isPayerType(payerType)) throw new ActionError("Choisissez le type de financeur.");
    const payerName = (optStr(fd, "payerName") ?? fromContract?.funder ?? fromContract?.companyName ?? "").slice(0, 120);
    if (!payerName) throw new ActionError("Indiquez le nom du financeur.");
    const label = str(fd, "label").slice(0, 200);
    if (label.length < 3) throw new ActionError("Indiquez l'objet de la facture.");
    const amountCents = optCents(fd, "amount");
    if (!amountCents || amountCents <= 0) throw new ActionError("Indiquez un montant supérieur à zéro.");
    if (amountCents > 100_000_000) throw new ActionError("Montant trop élevé.");
    const emit = bool(fd, "emit");
    let number = "";
    for (let attempt = 0; ; attempt++) {
      number = await nextInvoiceNumber(ctx.org.id);
      try {
        await db.insert(invoice).values({
          organizationId: ctx.org.id, number, contractId, learnerId, payerType, payerName, label, amountCents,
          status: emit ? "emise" : "brouillon", issuedAt: emit ? todayYmd() : null, dueAt: emit ? todayYmd(30) : null,
        });
        break;
      } catch (e) {
        if (attempt >= 2) throw e;
      }
    }
    revalidate();
    if (contractId) revalidatePath(`/app/contrats/${contractId}`);
    return { ok: true, message: emit ? `Facture ${number} émise (échéance le ${dateCourte(todayYmd(30))}).` : `Facture ${number} créée en brouillon.` };
  });
}

/* ---------- Cycle de vie ---------- */
export async function emitInvoice(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "facturation" });
    const inv = await invoiceOf(ctx, id);
    if (inv.status !== "brouillon") throw new ActionError("Seule une facture en brouillon peut être émise.");
    await db.update(invoice).set({ status: "emise", issuedAt: todayYmd(), dueAt: todayYmd(30) }).where(and(eq(invoice.id, id), eq(invoice.organizationId, ctx.org.id)));
    revalidate();
    return { ok: true, message: `Facture ${inv.number} émise, échéance le ${dateCourte(todayYmd(30))}.` };
  });
}

export async function markInvoicePaid(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "facturation" });
    const inv = await invoiceOf(ctx, id);
    if (!["emise", "en_retard"].includes(inv.status)) throw new ActionError("Seule une facture émise peut être marquée comme payée.");
    await db.update(invoice).set({ status: "payee", paidAt: new Date() }).where(and(eq(invoice.id, id), eq(invoice.organizationId, ctx.org.id)));
    revalidate();
    return { ok: true, message: `Facture ${inv.number} marquée comme payée (${euros(inv.amountCents, { decimals: true })}).` };
  });
}

export async function markInvoiceLate(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "facturation" });
    const inv = await invoiceOf(ctx, id);
    if (inv.status !== "emise" || !isOverdue(inv)) throw new ActionError("Cette facture n'a pas dépassé son échéance.");
    await db.update(invoice).set({ status: "en_retard" }).where(and(eq(invoice.id, id), eq(invoice.organizationId, ctx.org.id)));
    revalidate();
    return { ok: true, message: `Facture ${inv.number} signalée en retard.` };
  });
}

export async function cancelInvoice(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "facturation" });
    const inv = await invoiceOf(ctx, id);
    if (["payee", "annulee"].includes(inv.status)) throw new ActionError("Une facture payée ou déjà annulée ne peut pas être annulée.");
    await db.update(invoice).set({ status: "annulee" }).where(and(eq(invoice.id, id), eq(invoice.organizationId, ctx.org.id)));
    revalidate();
    return { ok: true, message: `Facture ${inv.number} annulée.` };
  });
}

/* ---------- Relances ---------- */
async function payerEmail(ctx: OrgContext, inv: typeof invoice.$inferSelect): Promise<string | null> {
  if (inv.payerType === "apprenant" && inv.learnerId) {
    const [l] = await db.select({ email: learner.email }).from(learner).where(and(eq(learner.id, inv.learnerId), eq(learner.organizationId, ctx.org.id))).limit(1);
    return l?.email ?? null;
  }
  if (inv.payerType === "entreprise") {
    if (inv.contractId) {
      const [c] = await db.select({ email: company.email }).from(contract).innerJoin(company, eq(company.id, contract.companyId))
        .where(and(eq(contract.id, inv.contractId), eq(contract.organizationId, ctx.org.id))).limit(1);
      if (c?.email) return c.email;
    }
    const [co] = await db.select({ email: company.email }).from(company)
      .where(and(eq(company.organizationId, ctx.org.id), ilike(company.name, inv.payerName))).limit(1);
    return co?.email ?? null;
  }
  return null;
}

async function remindOne(ctx: OrgContext, inv: typeof invoice.$inferSelect): Promise<{ sent: boolean; failed?: boolean; to?: string }> {
  const to = await payerEmail(ctx, inv);
  if (!to) return { sent: false };
  let who = "";
  if (inv.learnerId) {
    const [l] = await db.select({ firstName: learner.firstName, lastName: learner.lastName }).from(learner).where(and(eq(learner.id, inv.learnerId), eq(learner.organizationId, ctx.org.id))).limit(1);
    if (l) who = fullName(l);
  }
  const amount = euros(inv.amountCents, { decimals: true });
  const subject = `Relance : facture ${inv.number} (${amount})`;
  const text = [
    "Bonjour,",
    "",
    `Sauf erreur de notre part, la facture ${inv.number} d'un montant de ${amount}${inv.dueAt ? (isOverdue(inv) ? `, arrivée à échéance le ${dateCourte(inv.dueAt)},` : ` (échéance du ${dateCourte(inv.dueAt)})`) : ""} reste à régler.`,
    `Objet : ${inv.label}${who ? ` (${who})` : ""}.`,
    "",
    "Nous vous remercions de bien vouloir procéder à son règlement ou de nous indiquer toute difficulté.",
    "",
    "Bien cordialement,",
    `${actorLabel(ctx)} — ${ctx.org.name}`,
  ].join("\n");
  // `text` est journalisé dans la messagerie ; l'e-mail suit le modèle (même objet).
  const r = await sendTemplate(to, templates.invoiceReminderEmail({
    brand: emailBrand(ctx), number: inv.number, amount, label: inv.label, who: who || null,
    dueDate: inv.dueAt ? dateCourte(inv.dueAt) : null, overdue: isOverdue(inv),
    senderName: actorLabel(ctx), orgName: ctx.org.name,
  }));
  if (!r.ok) return { sent: false, failed: true, to };
  await db.insert(message).values({
    organizationId: ctx.org.id, threadKey: `invoice:${inv.id}`, fromUserId: ctx.user.id, fromName: actorLabel(ctx),
    toLearnerId: inv.payerType === "apprenant" ? inv.learnerId : null, channel: "email", subject, body: text,
  });
  if (inv.status === "emise" && isOverdue(inv)) {
    await db.update(invoice).set({ status: "en_retard" }).where(and(eq(invoice.id, inv.id), eq(invoice.organizationId, ctx.org.id)));
  }
  return { sent: true, to };
}

export async function remindInvoice(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "facturation" });
    const inv = await invoiceOf(ctx, id);
    if (!["emise", "en_retard"].includes(inv.status)) throw new ActionError("Seules les factures émises non payées peuvent être relancées.");
    const r = await remindOne(ctx, inv);
    if (r.failed) throw new ActionError(`L'envoi de la relance à ${r.to} a échoué (service d'e-mail indisponible ou adresse refusée). Réessayez plus tard.`);
    if (!r.sent) {
      throw new ActionError(`Aucune adresse e-mail connue pour ${inv.payerName} (${PAYER_TYPES[inv.payerType as keyof typeof PAYER_TYPES] ?? inv.payerType}). Relancez depuis l'espace en ligne du financeur.`);
    }
    revalidate();
    return { ok: true, message: `Relance envoyée à ${r.to}.` };
  });
}

export async function remindAllLate(): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "facturation" });
    const rows = await db.select().from(invoice).where(and(eq(invoice.organizationId, ctx.org.id), inArray(invoice.status, ["emise", "en_retard"])));
    const late = rows.filter((r) => isOverdue(r));
    if (!late.length) return { ok: true, message: "Aucune facture en retard à relancer." };
    let sent = 0;
    let skipped = 0;
    let failed = 0;
    for (const inv of late.slice(0, 50)) {
      const r = await remindOne(ctx, inv);
      if (r.sent) sent++;
      else if (r.failed) failed++;
      else {
        skipped++;
        if (inv.status === "emise") await db.update(invoice).set({ status: "en_retard" }).where(and(eq(invoice.id, inv.id), eq(invoice.organizationId, ctx.org.id)));
      }
    }
    revalidate();
    return {
      ok: true,
      message: `${sent} relance${sent > 1 ? "s" : ""} envoyée${sent > 1 ? "s" : ""}${skipped ? ` · ${skipped} facture${skipped > 1 ? "s" : ""} sans adresse e-mail (OPCO, CPF…) à relancer depuis l'espace du financeur` : ""}${failed ? ` · ${failed} envoi${failed > 1 ? "s" : ""} en échec` : ""}.`,
    };
  });
}
