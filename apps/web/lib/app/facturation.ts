import "server-only";
import { and, db, eq, ilike, invoice, learner, or, sql } from "@trame/db";
import { INVOICE_STATUSES, isPayerType } from "./facturation-labels";

/** Prochain numéro de facture `F-AAAA-NNNN` de l'espace (unique par espace). */
export async function nextInvoiceNumber(orgId: string, year = new Date().getFullYear()): Promise<string> {
  const prefix = `F-${year}-`;
  const rows = await db.select({ number: invoice.number }).from(invoice)
    .where(and(eq(invoice.organizationId, orgId), ilike(invoice.number, `${prefix}%`)));
  let max = 0;
  for (const r of rows) {
    const n = Number(r.number.slice(prefix.length));
    if (Number.isFinite(n) && n > max) max = n;
  }
  return `${prefix}${String(max + 1).padStart(4, "0")}`;
}

/** Date du jour (AAAA-MM-JJ) au fuseau de La Réunion. */
export function todayYmd(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000 + 4 * 3600_000);
  return d.toISOString().slice(0, 10);
}

/** Facture émise dont l'échéance est dépassée ? */
export function isOverdue(inv: { status: string; dueAt: string | null }, today = todayYmd()): boolean {
  return inv.status === "en_retard" || (inv.status === "emise" && !!inv.dueAt && inv.dueAt < today);
}

export type InvoiceFilters = { q?: string; statut?: string; payeur?: string; annee?: string };

/** Conditions SQL des filtres de la liste (partagées avec l'export CSV). Toujours limitées à l'espace. */
export function invoiceConditions(orgId: string, f: InvoiceFilters) {
  const conds = [eq(invoice.organizationId, orgId)];
  if (f.payeur && isPayerType(f.payeur)) conds.push(eq(invoice.payerType, f.payeur));
  if (f.statut === "en_retard") {
    conds.push(or(eq(invoice.status, "en_retard"), and(eq(invoice.status, "emise"), sql`${invoice.dueAt} < ${todayYmd()}`))!);
  } else if (f.statut && f.statut in INVOICE_STATUSES) conds.push(eq(invoice.status, f.statut));
  if (f.annee && /^\d{4}$/.test(f.annee)) conds.push(sql`coalesce(${invoice.issuedAt}, ${invoice.createdAt}::date) between ${`${f.annee}-01-01`} and ${`${f.annee}-12-31`}`);
  const q = f.q?.trim();
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    conds.push(or(ilike(invoice.number, like), ilike(invoice.payerName, like), ilike(invoice.label, like), ilike(learner.firstName, like), ilike(learner.lastName, like))!);
  }
  return and(...conds)!;
}
