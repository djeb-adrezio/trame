import "server-only";
import type { z } from "zod";

/** En-têtes communs : réponses jamais mises en cache (jetons, statuts de licence). */
const NO_STORE = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } as const;

export function ok<T>(data: T, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

/** Erreur lisible par l'application de bureau : `code` stable + `message` en français. */
export function fail(status: number, code: string, message: string, extra?: Record<string, unknown>): Response {
  return Response.json({ ok: false, code, message, ...extra }, { status, headers: NO_STORE });
}

type Parsed<T> = { ok: true; data: T } | { ok: false; response: Response };

/** Lit et valide un corps JSON avec zod ; renvoie une 400 en français sinon. */
export async function readJson<S extends z.ZodType>(req: Request, schema: S, maxBytes = 512 * 1024): Promise<Parsed<z.infer<S>>> {
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > maxBytes) return { ok: false, response: fail(413, "trop_volumineux", "La requête est trop volumineuse.") };
  let raw: unknown;
  try {
    const text = await req.text();
    if (text.length > maxBytes) return { ok: false, response: fail(413, "trop_volumineux", "La requête est trop volumineuse.") };
    raw = text ? JSON.parse(text) : {};
  } catch {
    return { ok: false, response: fail(400, "json_invalide", "Le corps de la requête n'est pas un JSON valide.") };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return {
      ok: false,
      response: fail(400, "donnees_invalides", first?.message ?? "Données invalides.", {
        issues: parsed.error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message })),
      }),
    };
  }
  return { ok: true, data: parsed.data };
}

/** Jeton de poste : `Authorization: Bearer …` (ou `X-Trame-Device`). */
export function deviceTokenFrom(req: Request): string | null {
  const h = req.headers.get("authorization");
  if (h?.toLowerCase().startsWith("bearer ")) return h.slice(7).trim();
  return req.headers.get("x-trame-device")?.trim() || null;
}

export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/**
 * Limiteur très simple en mémoire (par instance) contre le balayage de clés.
 * Suffisant pour une instance ; derrière plusieurs instances, prévoir un stockage partagé.
 */
const buckets = new Map<string, { count: number; resetAt: number }>();
export function rateLimited(bucket: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(bucket);
  if (!b || b.resetAt < now) {
    buckets.set(bucket, { count: 1, resetAt: now + windowMs });
    if (buckets.size > 5000) for (const [k, v] of buckets) if (v.resetAt < now) buckets.delete(k);
    return false;
  }
  b.count++;
  return b.count > max;
}
