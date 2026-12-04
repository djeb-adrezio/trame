import "server-only";
/**
 * Filtres de la liste des licences, partagés par la page et l'export CSV
 * (/api/licences/export) pour que l'export contienne exactement la vue.
 */
import { and, eq, ilike, inArray, isNotNull, lt, ne, or, sql, licence, organization } from "@trame/db";
import { PLANS } from "@trame/core";
import { CHANNEL_LABEL, LICENCE_LABEL } from "@/lib/labels";

type SQL = NonNullable<ReturnType<typeof and>>;

export const STATUT_VIEWS = [
  { value: "", label: "Toutes" },
  { value: "liees", label: "Liées" },
  { value: "non_activee", label: "Non activées" },
  { value: "suspendue", label: "Suspendues" },
  { value: "fin", label: "Expirées / révoquées" },
] as const;

export type LicenceFilters = { statut: string; plan: string; canal: string; lot: string; q: string };

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined | null) => (typeof v === "string" ? v.trim() : "");

export function parseLicenceFilters(p: Params | URLSearchParams): LicenceFilters {
  const get = (k: string) => (p instanceof URLSearchParams ? one(p.get(k)) : one(p[k]));
  const statut = get("statut");
  const plan = get("plan");
  const canal = get("canal");
  return {
    statut: STATUT_VIEWS.some((s) => s.value === statut) ? statut : "",
    plan: plan in PLANS ? plan : "",
    canal: canal in CHANNEL_LABEL ? canal : "",
    lot: get("lot").slice(0, 120),
    q: get("q").slice(0, 80),
  };
}

/** Condition SQL des filtres (la requête doit joindre `organization`). */
export function licenceWhere(f: LicenceFilters, now = new Date()): SQL | undefined {
  const c: (SQL | undefined)[] = [];
  switch (f.statut) {
    case "liees": c.push(isNotNull(licence.organizationId), ne(licence.status, "revoquee")); break;
    case "non_activee": c.push(eq(licence.status, "non_activee")); break;
    case "suspendue": c.push(eq(licence.status, "suspendue")); break;
    case "fin": c.push(or(inArray(licence.status, ["revoquee", "expiree"]), lt(licence.expiresAt, now))); break;
  }
  if (f.plan) c.push(eq(licence.plan, f.plan));
  if (f.canal) c.push(eq(licence.channel, f.canal));
  if (f.lot) c.push(eq(licence.batchLabel, f.lot));
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, "\\$&")}%`;
    c.push(or(ilike(licence.key, like), ilike(licence.batchLabel, like), ilike(organization.name, like)));
  }
  const parts = c.filter(Boolean) as SQL[];
  return parts.length ? and(...parts) : undefined;
}

/** Nombre de postes desktop actifs (non révoqués) d'une licence. */
export const activeSeatsSql = sql<number>`(select count(*)::int from licence_activation a where a.licence_id = ${licence.id} and a.revoked_at is null)`;

export type DisplayStatus = { label: string; tone: "emeraude" | "roi" | "rouge" | "outline" | "mauve"; code: string };

/** Statut affiché : tient compte de la date d'expiration (une licence active dépassée est « Expirée »). */
export function displayStatus(l: { status: string; expiresAt: Date | null }, now = new Date()): DisplayStatus {
  const exp = l.expiresAt ? l.expiresAt.getTime() : null;
  if ((l.status === "active" || l.status === "non_activee") && exp !== null && exp < now.getTime()) return { code: "expiree", label: "Expirée", tone: "outline" };
  if (l.status === "active" && exp !== null && exp - now.getTime() < 30 * 86_400_000) {
    const d = Math.max(0, Math.ceil((exp - now.getTime()) / 86_400_000));
    return { code: "bientot", label: d <= 1 ? "Expire demain" : `Expire dans ${d} j`, tone: "roi" };
  }
  const tones: Record<string, DisplayStatus["tone"]> = { active: "emeraude", non_activee: "mauve", suspendue: "rouge", revoquee: "outline", expiree: "outline" };
  return { code: l.status, label: LICENCE_LABEL[l.status] ?? l.status, tone: tones[l.status] ?? "outline" };
}
