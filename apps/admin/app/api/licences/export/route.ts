import { asc, db, desc, eq, licence, organization } from "@trame/db";
import { dateCourte } from "@trame/core";
import { activeSeatsSql, displayStatus, licenceWhere, parseLicenceFilters } from "@/app/(console)/licences/query";
import { audit } from "@/lib/audit";
import { CHANNEL_LABEL, planLabel } from "@/lib/labels";
import { consoleForApi } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Cellule CSV (séparateur « ; ») : guillemets si besoin et neutralisation des formules. */
function cell(v: string | number | null | undefined): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Export CSV des licences, avec les mêmes filtres que la page /licences. */
export async function GET(req: Request) {
  const ctx = await consoleForApi();
  if (!ctx) return Response.json({ message: "Session console requise." }, { status: 401 });

  const f = parseLicenceFilters(new URL(req.url).searchParams);
  const now = new Date();
  const rows = await db.select({
    key: licence.key, orgName: organization.name, plan: licence.plan, seats: licence.seats, used: activeSeatsSql, maxActivations: licence.maxActivations,
    channel: licence.channel, batchLabel: licence.batchLabel, status: licence.status, autoCreateTenant: licence.autoCreateTenant,
    expiresAt: licence.expiresAt, createdAt: licence.createdAt,
  }).from(licence).leftJoin(organization, eq(organization.id, licence.organizationId))
    .where(licenceWhere(f, now)).orderBy(desc(licence.createdAt), asc(licence.key)).limit(10_000);

  const header = ["Clé", "Espace", "Plan", "Sièges", "Postes activés", "Postes max", "Canal", "Lot", "Statut", "Création automatique de l’espace", "Expire le", "Créée le"];
  const lines = rows.map((r) => [
    r.key, r.orgName ?? "", planLabel(r.plan), r.seats, r.used, r.maxActivations, r.channel ? CHANNEL_LABEL[r.channel] ?? r.channel : "", r.batchLabel ?? "",
    displayStatus(r, now).label, r.autoCreateTenant ? "Oui" : "Non", r.expiresAt ? dateCourte(r.expiresAt) : "", dateCourte(r.createdAt),
  ].map(cell).join(";"));
  const csv = "\uFEFF" + [header.map(cell).join(";"), ...lines].join("\r\n") + "\r\n";

  await audit(ctx, "Export des licences (CSV)", { target: f.lot || null, meta: { filtres: f, lignes: rows.length } });

  const stamp = new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10); // date de La Réunion (UTC+4)
  const slug = f.lot ? `-${f.lot.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase()}` : "";
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="licences${slug}-${stamp}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
