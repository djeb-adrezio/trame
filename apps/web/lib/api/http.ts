import "server-only";
import { env } from "@trame/env";
import { NextResponse } from "next/server";
import { z } from "zod";

/**
 * Outils HTTP communs à l'API mobile (`/api/v1/*`).
 * Réponses JSON, codes HTTP explicites, messages d'erreur en français.
 */

export class ApiError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

const NO_STORE = { "Cache-Control": "no-store" };

export function ok<T>(data: T, status = 200) {
  return NextResponse.json(data, { status, headers: NO_STORE });
}

export function fail(status: number, message: string, details?: unknown) {
  return NextResponse.json({ error: message, ...(details ? { details } : {}) }, { status, headers: NO_STORE });
}

/** Origines autorisées à appeler l'API en écriture depuis un navigateur. */
function trustedOrigin(origin: string): boolean {
  const allowed = [env.WEB_URL, "http://localhost:3000", "http://127.0.0.1:3000"];
  if (allowed.includes(origin)) return true;
  return origin.startsWith("trame://") || origin.startsWith("exp://");
}

/**
 * Défense CSRF : l'app mobile n'envoie pas d'en-tête Origin ; un navigateur, si.
 * Toute requête d'écriture venant d'une origine inconnue est refusée.
 */
export function assertSafeOrigin(req: Request) {
  if (req.method === "GET" || req.method === "HEAD") return;
  const origin = req.headers.get("origin");
  if (origin && origin !== "null" && !trustedOrigin(origin)) {
    throw new ApiError(403, "Origine de la requête non autorisée.");
  }
}

function issues(error: z.ZodError) {
  return error.issues.map((i) => ({ champ: i.path.join(".") || null, message: i.message }));
}

/** Lit et valide le corps JSON. */
export async function readJson<S extends z.ZodType>(req: Request, schema: S): Promise<z.infer<S>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "Le corps de la requête doit être un JSON valide.");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new ApiError(422, first?.message && !first.message.startsWith("Invalid") ? first.message : "Certaines informations sont invalides.", issues(parsed.error));
  }
  return parsed.data;
}

/** Valide les paramètres de l'URL. */
export function readQuery<S extends z.ZodType>(req: Request, schema: S): z.infer<S> {
  const params = Object.fromEntries(new URL(req.url).searchParams.entries());
  const parsed = schema.safeParse(params);
  if (!parsed.success) throw new ApiError(400, "Paramètres de requête invalides.", issues(parsed.error));
  return parsed.data;
}

/** Enveloppe un gestionnaire : erreurs connues → JSON propre, inconnues → 500 sans fuite de détails. */
export function handle<A extends unknown[]>(fn: (req: Request, ...rest: A) => Promise<Response>) {
  return async (req: Request, ...rest: A): Promise<Response> => {
    try {
      assertSafeOrigin(req);
      return await fn(req, ...rest);
    } catch (e) {
      if (e instanceof ApiError) return fail(e.status, e.message, e.details);
      console.error(`[api/v1] ${req.method} ${new URL(req.url).pathname}`, e);
      return fail(500, "Une erreur interne est survenue. Réessayez dans un instant.");
    }
  };
}

export const notFound = (what = "Élément") => new ApiError(404, `${what} introuvable.`);
export const forbidden = (message = "Vous n'avez pas accès à cette ressource.") => new ApiError(403, message);
