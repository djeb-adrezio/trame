import { dateCourte } from "@trame/core";
import { db, desc, eq, invoice, learner } from "@trame/db";
import { INVOICE_STATUSES, PAYER_TYPES } from "@/lib/app/facturation-labels";
import { invoiceConditions, isOverdue, todayYmd } from "@/lib/app/facturation";
import { orgForApi } from "@/lib/session";

/** Export CSV des factures de l'espace (séparateur « ; », UTF-8 avec BOM, lisible par Excel). */
export async function GET(req: Request) {
  const ctx = await orgForApi("staff");
  if (!ctx) return new Response("Accès refusé.", { status: 401, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  if (!(ctx.tenant.modules ?? []).includes("facturation")) return new Response("Module Facturation non activé.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const url = new URL(req.url);
  const f = { q: url.searchParams.get("q") ?? undefined, statut: url.searchParams.get("statut") ?? undefined, payeur: url.searchParams.get("payeur") ?? undefined, annee: url.searchParams.get("annee") ?? undefined };
  const rows = await db.select({ i: invoice, firstName: learner.firstName, lastName: learner.lastName })
    .from(invoice).leftJoin(learner, eq(learner.id, invoice.learnerId))
    .where(invoiceConditions(ctx.org.id, f))
    .orderBy(desc(invoice.number)).limit(20000);
  const today = todayYmd();
  const cell = (v: string | number | null | undefined) => {
    const s = v == null ? "" : String(v);
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const amount = (c: number) => (c / 100).toFixed(2).replace(".", ",");
  const header = ["Numéro", "Statut", "Type de financeur", "Financeur", "Objet", "Apprenant", "Montant TTC (€)", "Date d'émission", "Échéance", "Date de paiement"];
  const lines = rows.map(({ i, firstName, lastName }) => {
    const st = isOverdue(i, today) ? "en_retard" : i.status;
    return [
      i.number, INVOICE_STATUSES[st as keyof typeof INVOICE_STATUSES] ?? st, PAYER_TYPES[i.payerType as keyof typeof PAYER_TYPES] ?? i.payerType,
      i.payerName, i.label, [firstName, lastName].filter(Boolean).join(" "), amount(i.amountCents),
      i.issuedAt ? dateCourte(i.issuedAt) : "", i.dueAt ? dateCourte(i.dueAt) : "", i.paidAt ? dateCourte(i.paidAt) : "",
    ].map(cell).join(";");
  });
  const csv = "﻿" + [header.map(cell).join(";"), ...lines].join("\r\n") + "\r\n";
  const slug = ctx.org.slug.replace(/[^a-z0-9-]/gi, "");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="factures-${slug}-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
