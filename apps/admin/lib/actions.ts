import "server-only";
import { consoleForApi, can, type Capability, type ConsoleCtx } from "./session";
import { audit } from "./audit";

/** Résultat standard d'une Server Action de la console (affiché en toast). */
export type ActionResult<T = undefined> =
  | { ok: true; message: string; data?: T }
  | { ok: false; error: string; fields?: Record<string, string> };

export const ok = <T = undefined>(message: string, data?: T): ActionResult<T> => ({ ok: true, message, data });
export const fail = (error: string, fields?: Record<string, string>): ActionResult<never> => ({ ok: false, error, fields });

/**
 * Garde commune des Server Actions : session console complète (2FA)
 * et capacité requise. Le rôle support est en lecture seule, sauf
 * tickets et usurpation d'identité.
 */
export async function guard(cap: Capability = "write"): Promise<{ ctx: ConsoleCtx } | { denied: ActionResult<never> }> {
  const ctx = await consoleForApi();
  if (!ctx) return { denied: fail("Votre session a expiré. Reconnectez-vous à la console.") };
  if (!can(ctx.role, cap)) {
    await audit(ctx, "Action refusée (droits insuffisants)", { result: "bloque", meta: { capability: cap } });
    return { denied: fail("Votre rôle (support) ne permet pas cette action : la console est en lecture seule pour vous.") };
  }
  return { ctx };
}

export function errorMessage(e: unknown): string {
  if (e && typeof e === "object" && "body" in e) {
    const body = (e as { body?: { message?: string } }).body;
    if (body?.message) return body.message;
  }
  return e instanceof Error ? e.message : "Erreur inattendue.";
}
