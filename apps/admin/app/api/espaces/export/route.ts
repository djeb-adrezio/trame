import { and, db, eq, ilike, or, organization, sql, tenant } from "@trame/db";
import { audit } from "@/lib/audit";
import { HOSTING_LABEL, TYPE_LABEL, planLabel, statusLabel } from "@/lib/labels";
import { consoleForApi } from "@/lib/session";

export const dynamic = "force-dynamic";
type SQL = NonNullable<ReturnType<typeof and>>;

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  // Neutralise les formules (injection CSV) et échappe les guillemets.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[";\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
const eurosCsv = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/** Export CSV des espaces (filtres de la liste repris en paramètres). */
export async function GET(req: Request) {
  const ctx = await consoleForApi();
  if (!ctx) return Response.json({ error: "Accès refusé." }, { status: 401 });
  const u = new URL(req.url).searchParams;
  const conds: SQL[] = [];
  const statut = u.get("statut"), type = u.get("type"), plan = u.get("plan"), ville = u.get("ville"), heb = u.get("hebergement"), q = u.get("q")?.trim();
  if (statut) conds.push(eq(tenant.status, statut));
  if (type === "cfa") conds.push(sql`${tenant.type} in ('cfa', 'cfa_of')`);
  else if (type === "of") conds.push(sql`${tenant.type} in ('of', 'cfa_of')`);
  if (plan) conds.push(eq(tenant.plan, plan));
  if (ville) conds.push(eq(tenant.city, ville));
  if (heb) conds.push(eq(tenant.hosting, heb));
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    conds.push(or(ilike(organization.name, like), ilike(organization.slug, like), ilike(tenant.city, like), sql`replace(coalesce(${tenant.siret}, ''), ' ', '') ilike ${`%${q.replace(/\s/g, "")}%`}`)!);
  }
  const rows = await db.select({
    name: organization.name, slug: organization.slug, createdAt: organization.createdAt, t: tenant,
    learners: sql<number>`(select count(*) from learner l where l.organization_id = "tenant"."id")`.mapWith(Number),
    members: sql<number>`(select count(*) from member m where m.organization_id = "tenant"."id")`.mapWith(Number),
    owner: sql<string | null>`(select u.email from member m join "user" u on u.id = m.user_id where m.organization_id = "tenant"."id" and m.role = 'owner' limit 1)`,
  }).from(tenant).innerJoin(organization, eq(organization.id, tenant.id)).where(conds.length ? and(...conds) : undefined).orderBy(sql`lower(${organization.name})`);

  const head = ["Espace", "Adresse", "Type", "Offre", "Statut", "Hébergement", "Commune", "SIRET", "NDA", "UAI", "Contact", "Propriétaire", "Apprenants", "Quota apprenants", "Membres", "Sièges", "Quota Boost", "Revenu mensuel (€ HT)", "Santé", "Fin d’essai", "Modules", "Créé le"];
  const lines = rows.map((r) => [
    r.name, `${r.slug}.trame.re`, TYPE_LABEL[r.t.type] ?? r.t.type, planLabel(r.t.plan), statusLabel(r.t.status), HOSTING_LABEL[r.t.hosting] ?? r.t.hosting,
    r.t.city, r.t.siret, r.t.nda, r.t.uai, r.t.email, r.owner, r.learners, r.t.quotaLearners, r.members, r.t.quotaSeats, r.t.boostQuota,
    eurosCsv(r.t.mrrCents), r.t.healthScore, r.t.trialEndsAt ? r.t.trialEndsAt.toISOString().slice(0, 10) : "", (r.t.modules ?? []).join(" "), r.createdAt.toISOString().slice(0, 10),
  ].map(cell).join(";"));
  await audit(ctx, "Export CSV des espaces", { meta: { lignes: rows.length, filtres: Object.fromEntries(u) } });
  const day = new Date().toLocaleDateString("fr-CA", { timeZone: "Indian/Reunion" });
  return new Response(`﻿${[head.map(cell).join(";"), ...lines].join("\r\n")}\r\n`, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="trame-espaces-${day}.csv"`, "cache-control": "no-store" },
  });
}
