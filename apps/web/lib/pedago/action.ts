import "server-only";
import { auditLog, db } from "@trame/db";
import { orgForApi, type OrgContext } from "@/lib/session";

/** Résultat standard des Server Actions du module pédagogie. */
export type ActionState = {
  ok: boolean;
  message: string;
  /** Conflit détecté : le formulaire propose d'enregistrer malgré tout. */
  conflict?: boolean;
  /** Données renvoyées au client (ex. texte rédigé par Boost). */
  data?: unknown;
  /** Horodatage, pour que deux résultats identiques déclenchent bien un nouveau toast. */
  at?: number;
} | null;

export function ok(message: string, extra: Partial<NonNullable<ActionState>> = {}): ActionState {
  return { ok: true, message, at: Date.now(), ...extra };
}
export function fail(message: string, extra: Partial<NonNullable<ActionState>> = {}): ActionState {
  return { ok: false, message, at: Date.now(), ...extra };
}

/**
 * Exécute une action réservée à l'équipe de l'espace courant.
 * Refuse les espaces suspendus ou en lecture seule et convertit les erreurs en message lisible.
 */
export async function asStaff(fn: (ctx: OrgContext) => Promise<ActionState>): Promise<ActionState> {
  const ctx = await orgForApi("staff");
  if (!ctx) return fail("Votre session a expiré ou vous n'avez pas accès à cette action. Reconnectez-vous.");
  if (ctx.tenant.status === "suspendu") return fail("Cet espace est suspendu.");
  if (ctx.tenant.status === "lecture_seule") return fail("Cet espace est en lecture seule : aucune modification n'est possible.");
  try {
    return await fn(ctx);
  } catch (e) {
    console.error("[pedago] action en échec", e);
    return fail("Une erreur est survenue. Réessayez dans un instant.");
  }
}

/** Journal d'audit de l'espace (actions sensibles : PV, publication…). */
export async function audit(ctx: OrgContext, action: string, target?: string, meta?: Record<string, unknown>) {
  try {
    await db.insert(auditLog).values({ organizationId: ctx.org.id, actorUserId: ctx.user.id, actorLabel: ctx.user.name, action, target, meta });
  } catch (e) {
    console.warn("[pedago] audit impossible", (e as Error).message);
  }
}

/* ---------- Lecture de formulaires ---------- */

export function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}
export function optStr(fd: FormData, key: string): string | null {
  return str(fd, key) || null;
}
export function bool(fd: FormData, key: string): boolean {
  const v = fd.get(key);
  return v === "on" || v === "true" || v === "1";
}
/** Nombre au format français (« 12,5 ») ; null si vide ou invalide. */
export function num(v: string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(",", ".");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}
