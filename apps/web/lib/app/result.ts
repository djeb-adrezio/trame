/** Résultat standard d'une Server Action du back-office (affiché en toast). */
export type ActionResult<T = undefined> =
  | { ok: true; message?: string; redirect?: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

export const initialResult = null as ActionResult<unknown> | null;
