import { auditLog, db, desc, eq, organization } from "@trame/db";
import { dateHeure } from "@trame/core";
import { audit } from "@/lib/audit";
import { consoleForApi } from "@/lib/session";
import { auditWhere, metaSummary, parseAuditFilters } from "../query";

export const dynamic = "force-dynamic";
const MAX_ROWS = 10_000;

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralise les formules (injection CSV) et échappe les guillemets.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

/** Export CSV du journal d'audit, avec les mêmes filtres que la page. */
export async function GET(req: Request) {
  const ctx = await consoleForApi();
  if (!ctx) return new Response("Accès refusé : reconnectez-vous à la console.", { status: 401, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const f = parseAuditFilters(new URL(req.url).searchParams);
  const rows = await db
    .select({
      createdAt: auditLog.createdAt, actorUserId: auditLog.actorUserId, actorLabel: auditLog.actorLabel, action: auditLog.action, target: auditLog.target,
      orgName: organization.name, ip: auditLog.ip, result: auditLog.result, meta: auditLog.meta,
    })
    .from(auditLog).leftJoin(organization, eq(organization.id, auditLog.organizationId))
    .where(auditWhere(f)).orderBy(desc(auditLog.createdAt)).limit(MAX_ROWS);

  const RESULT: Record<string, string> = { ok: "Réussi", bloque: "Bloqué", erreur: "Erreur" };
  const lines = [
    ["Date (heure de La Réunion)", "Acteur", "Action", "Cible", "Espace", "Adresse IP", "Résultat", "Détails"].map(cell).join(";"),
    ...rows.map((r) => [
      dateHeure(r.createdAt), r.actorUserId ? r.actorLabel : `Automatisation${r.actorLabel && r.actorLabel !== "Automatisation" ? ` · ${r.actorLabel}` : ""}`, r.action, r.target, r.orgName, r.ip,
      RESULT[r.result] ?? r.result, metaSummary(r.meta),
    ].map(cell).join(";")),
  ];

  await audit(ctx, "Export du journal d'audit", { meta: { lignes: rows.length, filtres: { ...f } } });
  const stamp = new Date().toISOString().slice(0, 10);
  const BOM = String.fromCharCode(0xfeff); // pour qu'Excel lise l'UTF-8
  return new Response(`${BOM}${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="journal-audit-trame-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
