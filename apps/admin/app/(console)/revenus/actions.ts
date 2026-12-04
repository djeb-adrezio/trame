"use server";
import { euros, dateCourte } from "@trame/core";
import { and, db, eq, member, organization, platformInvoice, sql, tenant, user } from "@trame/db";
import { sendEmail } from "@trame/auth";
import { layout } from "@trame/auth/email";
import { env } from "@trame/env";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { fail, guard, ok, type ActionResult } from "@/lib/actions";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Adresse de facturation d'un espace : contact de l'espace, sinon propriétaire. */
async function billingContact(orgId: string) {
  const [t] = await db.select({ email: tenant.email, name: organization.name }).from(tenant).innerJoin(organization, eq(organization.id, tenant.id)).where(eq(tenant.id, orgId)).limit(1);
  const [owner] = await db.select({ email: user.email, name: user.name }).from(member).innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, orgId), eq(member.role, "owner"))).limit(1);
  return { to: t?.email || owner?.email || null, orgName: t?.name ?? "", ownerName: owner?.name ?? null };
}

export async function relancerFacture(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const [inv] = await db.select().from(platformInvoice).where(eq(platformInvoice.id, id)).limit(1);
  if (!inv) return fail("Facture introuvable.");
  if (inv.status !== "impayee" && inv.status !== "en_attente") return fail("Seules les factures impayées ou en attente peuvent être relancées.");
  const c = await billingContact(inv.organizationId);
  if (!c.to) return fail("Aucune adresse de facturation pour cet espace.");
  const late = Math.max(0, Math.floor((Date.now() - new Date(`${inv.dueAt}T00:00:00+04:00`).getTime()) / 86_400_000));
  const subject = `Rappel : facture ${inv.number} (${euros(inv.amountCents, { decimals: true })})`;
  const intro = `Bonjour${c.ownerName ? ` ${esc(c.ownerName)}` : ""},<br><br>Sauf erreur de notre part, la facture <b>${esc(inv.number)}</b> (${esc(inv.label)}) d’un montant de <b>${euros(inv.amountCents, { decimals: true })}</b>, échue le ${dateCourte(inv.dueAt)}, reste à régler${late ? ` (${late} jour${late > 1 ? "s" : ""} de retard)` : ""}.`;
  const res = await sendEmail({
    to: c.to, subject, tag: "relance",
    html: layout({ title: "Facture à régler", intro, cta: { label: "Régler ma facture", url: `${env.WEB_URL}/app` }, outro: "Si le paiement est déjà parti, merci d’ignorer ce message. Pour toute question, répondez simplement à cet e-mail." }),
    text: `Rappel : la facture ${inv.number} (${inv.label}) de ${euros(inv.amountCents, { decimals: true })}, échue le ${dateCourte(inv.dueAt)}, reste à régler.`,
  });
  await audit(g.ctx, "Relance d’une facture impayée", { organizationId: inv.organizationId, target: c.orgName, result: res.ok ? "ok" : "erreur", meta: { facture: inv.number, destinataire: c.to, retard_jours: late } });
  if (!res.ok) return fail("L’e-mail de relance n’a pas pu être envoyé (Resend).");
  revalidatePath("/revenus");
  return ok(`Relance envoyée à ${c.to}${res.local ? " (boîte locale de développement)" : ""}.`);
}

export async function marquerPayee(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const [inv] = await db.update(platformInvoice).set({ status: "payee", paidAt: new Date() })
    .where(and(eq(platformInvoice.id, id), sql`${platformInvoice.status} in ('impayee','en_attente')`)).returning();
  if (!inv) return fail("Cette facture n’est pas en attente de paiement.");
  // Plus aucun impayé : l'espace repasse en actif.
  const [left] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(platformInvoice).where(and(eq(platformInvoice.organizationId, inv.organizationId), eq(platformInvoice.status, "impayee")));
  let reactivated = false;
  if (!left?.n) {
    const r = await db.update(tenant).set({ status: "actif" }).where(and(eq(tenant.id, inv.organizationId), eq(tenant.status, "impaye"))).returning({ id: tenant.id });
    reactivated = r.length > 0;
  }
  await audit(g.ctx, "Facture marquée payée", { organizationId: inv.organizationId, target: inv.number, meta: { montant: inv.amountCents, espace_reactive: reactivated } });
  revalidatePath("/revenus");
  revalidatePath("/");
  return ok(`Facture ${inv.number} marquée payée${reactivated ? " ; l’espace repasse en actif" : ""}.`);
}

const invoiceSchema = z.object({
  organizationId: z.string().min(1, "Choisissez un espace."),
  label: z.string().trim().min(3, "Libellé trop court.").max(160),
  amount: z.string().trim().transform((v) => Math.round(Number(v.replace(/\s/g, "").replace(",", ".")) * 100)).refine((v) => Number.isFinite(v) && v !== 0 && Math.abs(v) <= 10_000_000, "Montant invalide."),
  dueAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date d’échéance invalide."),
  method: z.enum(["carte", "sepa", "virement"]),
  kind: z.enum(["facture", "avoir"]).default("facture"),
});

export async function creerFacture(fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const p = invoiceSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Formulaire incomplet.");
  const d = p.data;
  const [org] = await db.select({ name: organization.name }).from(organization).where(eq(organization.id, d.organizationId)).limit(1);
  if (!org) return fail("Espace introuvable.");
  const avoir = d.kind === "avoir";
  const amount = avoir ? -Math.abs(d.amount) : Math.abs(d.amount);
  const ym = d.dueAt.slice(0, 7).replace("-", "");
  const prefix = avoir ? "AV" : "TRM";
  for (let attempt = 0; attempt < 5; attempt++) {
    const [{ next }] = (await db.select({ next: sql<number>`coalesce(max(nullif(regexp_replace(${platformInvoice.number}, '^.*-', ''), '')::int), 0) + 1`.mapWith(Number) })
      .from(platformInvoice).where(sql`${platformInvoice.number} ~ ${`^${prefix}-[0-9]{6}-[0-9]+$`}`)) as [{ next: number }];
    const number = `${prefix}-${ym}-${String(next + attempt).padStart(4, "0")}`;
    try {
      await db.insert(platformInvoice).values({ organizationId: d.organizationId, number, label: d.label, amountCents: amount, status: avoir ? "avoir" : "en_attente", method: avoir ? null : d.method, dueAt: d.dueAt });
      await audit(g.ctx, avoir ? "Création d’un avoir" : "Création d’une facture manuelle", { organizationId: d.organizationId, target: org.name, meta: { numero: number, montant: amount } });
      revalidatePath("/revenus");
      return ok(`${avoir ? "Avoir" : "Facture"} ${number} créé${avoir ? "" : "e"} pour ${org.name}.`);
    } catch (e) {
      if (!String((e as Error).message).includes("unique")) return fail("Enregistrement impossible.");
    }
  }
  return fail("Numérotation impossible, réessayez.");
}
