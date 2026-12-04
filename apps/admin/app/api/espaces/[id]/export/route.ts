import { db, eq, inArray, licence, licenceActivation, member, organization, schema, tenant, user } from "@trame/db";
import { audit } from "@/lib/audit";
import { consoleForApi } from "@/lib/session";

export const dynamic = "force-dynamic";

/** Tables exclues : jetons techniques, sans valeur pour le client. */
const SKIP = new Set(["push_token"]);
const NAME = Symbol.for("drizzle:Name");

/**
 * Export JSON complet d'un espace (portabilité RGPD, réversibilité) :
 * toutes les tables portant `organization_id`, plus les comptes membres
 * (sans secrets) et les licences avec leurs activations.
 */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await consoleForApi();
  if (!ctx) return Response.json({ error: "Accès refusé." }, { status: 401 });
  if (ctx.role !== "superadmin") return Response.json({ error: "Export réservé aux super administrateurs." }, { status: 403 });
  const { id } = await params;
  const [org] = await db.select().from(organization).where(eq(organization.id, id)).limit(1);
  if (!org) return Response.json({ error: "Espace introuvable." }, { status: 404 });

  const data: Record<string, unknown[]> = {};
  const counts: Record<string, number> = {};
  for (const value of Object.values(schema)) {
    if (!value || typeof value !== "object" || !(NAME in value)) continue;
    const t = value as unknown as Record<string | symbol, unknown>;
    const name = t[NAME] as string;
    const col = t.organizationId;
    if (!col || SKIP.has(name) || name === "licence") continue;
    const rows: unknown[] = await db.select().from(value as never).where(eq(col as typeof tenant.id, id));
    if (rows.length) { data[name] = rows; counts[name] = rows.length; }
  }
  const [t] = await db.select().from(tenant).where(eq(tenant.id, id)).limit(1);
  const members = await db.select({ role: member.role, depuis: member.createdAt, id: user.id, nom: user.name, email: user.email, telephone: user.phone, emailVerifie: user.emailVerified, creeLe: user.createdAt })
    .from(member).innerJoin(user, eq(user.id, member.userId)).where(eq(member.organizationId, id));
  const lics = await db.select().from(licence).where(eq(licence.organizationId, id));
  const acts = lics.length ? await db.select().from(licenceActivation).where(inArray(licenceActivation.licenceId, lics.map((l) => l.id))) : [];
  delete data.member;

  const payload = {
    format: "trame.export-espace", version: 1, genereLe: new Date().toISOString(), generePar: ctx.user.email,
    espace: { ...org, parametres: t ?? null },
    membres: members,
    licences: lics.map((l) => ({ ...l, activations: acts.filter((a) => a.licenceId === l.id) })),
    donnees: data,
  };
  await audit(ctx, "Export JSON des données d’un espace", { organizationId: id, target: org.name, meta: { tables: counts, membres: members.length } });
  const body = JSON.stringify(payload, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2);
  return new Response(body, {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="trame-${org.slug}-${new Date().toLocaleDateString("fr-CA", { timeZone: "Indian/Reunion" })}.json"`,
      "cache-control": "no-store",
    },
  });
}
