import "server-only";
import { ZodError } from "zod";
import { ActionError } from "./ctx";
import type { ActionResult } from "./result";

/**
 * Enveloppe une Server Action : transforme les erreurs connues en message lisible
 * (jamais de trace technique côté client).
 */
export async function safe<T = undefined>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    // Les redirections et notFound() de Next doivent remonter.
    if (e && typeof e === "object" && "digest" in e && typeof (e as { digest?: unknown }).digest === "string" && /NEXT_(REDIRECT|NOT_FOUND|HTTP_ERROR)/.test((e as { digest: string }).digest)) throw e;
    if (e instanceof ActionError) return { ok: false, error: e.message };
    if (e instanceof ZodError) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of e.issues) {
        const k = issue.path.join(".");
        if (k && !fieldErrors[k]) fieldErrors[k] = issue.message;
      }
      return { ok: false, error: e.issues[0]?.message ?? "Formulaire invalide.", fieldErrors };
    }
    console.error("[app] action en échec", e);
    return { ok: false, error: "Une erreur inattendue est survenue. Réessayez dans un instant." };
  }
}

/** Lecture typée d'un FormData. */
export function str(fd: FormData, key: string): string {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
}
export function optStr(fd: FormData, key: string): string | null {
  const v = str(fd, key);
  return v === "" ? null : v;
}
export function optInt(fd: FormData, key: string): number | null {
  const v = str(fd, key).replace(/\s/g, "").replace(",", ".");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n) : null;
}
/** Montant saisi en euros (« 1 250,50 ») → centimes. */
export function optCents(fd: FormData, key: string): number | null {
  const v = str(fd, key).replace(/[\s €]/g, "").replace(",", ".");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}
export function bool(fd: FormData, key: string): boolean {
  const v = fd.get(key);
  return v === "on" || v === "true" || v === "1";
}
