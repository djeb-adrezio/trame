import "server-only";
import { env } from "@trame/env";

export const NEON_API = "https://console.neon.tech/api/v2/projects";
export const NEON_REGION = "aws-eu-central-1";

export type NeonProvision =
  | { ok: true; simulated: true; request: Record<string, unknown> }
  | { ok: true; simulated: false; projectId: string; request: Record<string, unknown> }
  | { ok: false; error: string; request: Record<string, unknown> };

/**
 * Mode simulation : actif hors production, ou sans clé NEON_API_KEY.
 * La création d'un projet Neon est une ressource payante : en simulation,
 * la requête est construite et journalisée mais jamais envoyée.
 */
export const neonSimulation = () => !env.isProduction || !env.NEON_API_KEY;

/** Crée un projet Neon dédié à un espace (région Francfort, la plus proche de l'UE continentale). */
export async function provisionNeonProject(slug: string, opts: { simulate?: boolean } = {}): Promise<NeonProvision> {
  const payload = { project: { name: `trame-${slug}`.slice(0, 60), region_id: NEON_REGION, pg_version: 17 } };
  const request = { method: "POST", url: NEON_API, headers: { authorization: "Bearer ••••", "content-type": "application/json" }, body: payload };
  if (opts.simulate ?? neonSimulation()) return { ok: true, simulated: true, request };
  const key = env.NEON_API_KEY;
  if (!key) return { ok: false, error: "NEON_API_KEY n’est pas configurée.", request };
  try {
    const res = await fetch(NEON_API, {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20_000),
    });
    const json = (await res.json().catch(() => null)) as { project?: { id?: string }; message?: string } | null;
    if (!res.ok || !json?.project?.id) return { ok: false, error: json?.message ?? `Neon a répondu ${res.status}.`, request };
    return { ok: true, simulated: false, projectId: json.project.id, request };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Neon injoignable.", request };
  }
}
