import "server-only";
import { and, auditLog, eq, gte, ilike, isNull, or, sql } from "@trame/db";

type SQL = ReturnType<typeof sql>;

/** Filtres du journal d'audit, partagés par la page et l'export CSV. */
export type AuditFilters = {
  vue: "journal" | "connexions" | "acces";
  acteur: string; // "" | "auto" | libellé exact
  action: string;
  resultat: "" | "ok" | "bloque" | "erreur";
  espace: string;
  periode: "24h" | "7j" | "30j" | "90j" | "tout";
  q: string;
};

export const PERIODES: Record<AuditFilters["periode"], { label: string; ms: number | null }> = {
  "24h": { label: "24 heures", ms: 86_400_000 },
  "7j": { label: "7 jours", ms: 7 * 86_400_000 },
  "30j": { label: "30 jours", ms: 30 * 86_400_000 },
  "90j": { label: "90 jours", ms: 90 * 86_400_000 },
  tout: { label: "Tout l’historique", ms: null },
};

type Q = Record<string, string | string[] | undefined>;
const s = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

export function parseAuditFilters(p: Q | URLSearchParams): AuditFilters {
  const get = (k: string) => (p instanceof URLSearchParams ? p.get(k) ?? "" : s(p[k]));
  const vue = get("vue");
  const resultat = get("resultat");
  const periode = get("periode");
  return {
    vue: vue === "connexions" || vue === "acces" ? vue : "journal",
    acteur: get("acteur").slice(0, 120),
    action: get("action").slice(0, 200),
    resultat: resultat === "ok" || resultat === "bloque" || resultat === "erreur" ? resultat : "",
    espace: get("espace").slice(0, 80),
    periode: periode in PERIODES ? (periode as AuditFilters["periode"]) : "30j",
    q: get("q").trim().slice(0, 100),
  };
}

const escapeLike = (v: string) => `%${v.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;

export function auditWhere(f: AuditFilters): SQL | undefined {
  const conds: (SQL | undefined)[] = [];
  if (f.vue === "connexions") conds.push(or(ilike(auditLog.action, "%connexion%"), ilike(auditLog.action, "%session%"), ilike(auditLog.action, "%double facteur%")));
  if (f.vue === "acces") conds.push(or(ilike(auditLog.action, "%usurp%"), ilike(auditLog.action, "%accès support%"), ilike(auditLog.action, "%impersonat%")));
  if (f.acteur === "auto") conds.push(isNull(auditLog.actorUserId));
  else if (f.acteur) conds.push(eq(auditLog.actorLabel, f.acteur));
  if (f.action) conds.push(eq(auditLog.action, f.action));
  if (f.resultat) conds.push(eq(auditLog.result, f.resultat));
  if (f.espace) conds.push(eq(auditLog.organizationId, f.espace));
  const ms = PERIODES[f.periode].ms;
  if (ms) conds.push(gte(auditLog.createdAt, new Date(Date.now() - ms)));
  if (f.q) {
    const like = escapeLike(f.q);
    conds.push(or(ilike(auditLog.action, like), ilike(auditLog.target, like), ilike(auditLog.actorLabel, like), ilike(auditLog.ip, like), sql`${auditLog.meta}::text ilike ${like}`));
  }
  const list = conds.filter(Boolean) as SQL[];
  return list.length ? and(...list) : undefined;
}

/** Résumé compact des métadonnées d'une ligne d'audit. */
export function metaSummary(meta: unknown): string {
  if (!meta || typeof meta !== "object") return "";
  return Object.entries(meta as Record<string, unknown>)
    .filter(([, v]) => v !== null && v !== undefined && v !== "")
    .map(([k, v]) => `${k} : ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
    .join(" · ");
}
