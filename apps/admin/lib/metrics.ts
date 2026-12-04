import "server-only";
import { db, platformInvoice, sql, tenant } from "@trame/db";

/** Statuts qui comptent dans le revenu récurrent (abonnement en cours). */
export const MRR_STATUSES = ["actif", "impaye"] as const;

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const moisCourt = (ym: string) => {
  const [y, m] = ym.split("-").map(Number);
  return `${MOIS[(m ?? 1) - 1]} ${String(y).slice(2)}`;
};

/** Les 12 derniers mois (AAAA-MM, heure de La Réunion), du plus ancien au courant. */
export function last12Months(now = new Date()): string[] {
  const local = new Date(now.getTime() + 4 * 3_600_000);
  const out: string[] = [];
  for (let k = 11; k >= 0; k--) {
    const d = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - k, 1));
    out.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  return out;
}

/** Revenu récurrent mensuel courant (somme tenant.mrrCents des espaces actifs). */
export async function currentMrr() {
  const [r] = await db.select({
    mrr: sql<number>`coalesce(sum(${tenant.mrrCents}) filter (where ${tenant.status} in ('actif','impaye')), 0)`.mapWith(Number),
    payants: sql<number>`count(*) filter (where ${tenant.status} in ('actif','impaye') and ${tenant.mrrCents} > 0)`.mapWith(Number),
  }).from(tenant);
  return r!;
}

/** Facturation plateforme par mois d'échéance : facturé, encaissé, impayé, en attente. */
export async function invoicesByMonth() {
  const months = last12Months();
  const rows = await db.select({
    ym: sql<string>`to_char(${platformInvoice.dueAt}, 'YYYY-MM')`,
    billed: sql<number>`coalesce(sum(${platformInvoice.amountCents}) filter (where ${platformInvoice.status} <> 'avoir'), 0)`.mapWith(Number),
    paid: sql<number>`coalesce(sum(${platformInvoice.amountCents}) filter (where ${platformInvoice.status} = 'payee'), 0)`.mapWith(Number),
    unpaid: sql<number>`coalesce(sum(${platformInvoice.amountCents}) filter (where ${platformInvoice.status} = 'impayee'), 0)`.mapWith(Number),
    pending: sql<number>`coalesce(sum(${platformInvoice.amountCents}) filter (where ${platformInvoice.status} = 'en_attente'), 0)`.mapWith(Number),
    credits: sql<number>`coalesce(sum(${platformInvoice.amountCents}) filter (where ${platformInvoice.status} = 'avoir'), 0)`.mapWith(Number),
    n: sql<number>`count(*)`.mapWith(Number),
    orgs: sql<number>`count(distinct ${platformInvoice.organizationId})`.mapWith(Number),
  }).from(platformInvoice)
    .where(sql`${platformInvoice.dueAt} >= ${months[0] + "-01"}::date`)
    .groupBy(sql`1`);
  const by = new Map(rows.map((r) => [r.ym, r]));
  return months.map((ym) => ({ ...(by.get(ym) ?? { billed: 0, paid: 0, unpaid: 0, pending: 0, credits: 0, n: 0, orgs: 0 }), ym, label: moisCourt(ym) }));
}

export const pctDelta = (cur: number, prev: number) => (prev > 0 ? ((cur - prev) / prev) * 100 : cur > 0 ? 100 : 0);

/** Écart affichable : null si la base de comparaison est trop faible pour être parlante. */
export const safeDelta = (cur: number, prev: number, min = 20) => (prev >= min ? pctDelta(cur, prev) : null);

/** Libellé lisible d'une action d'audit (« document.generation_masse » → « Document : generation masse »). */
export function actionLabel(a: string): string {
  if (!/^[a-z0-9_]+\.[a-z0-9_.]+$/.test(a)) return a;
  const [head, ...rest] = a.split(".");
  return `${head!.charAt(0).toUpperCase()}${head!.slice(1)} : ${rest.join(" ").replace(/_/g, " ")}`;
}
export const looksLikeId = (s: string | null | undefined) => !!s && /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(s);
