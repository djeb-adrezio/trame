import { ok } from "@/lib/desktop/http";

/**
 * GET /api/desktop/ping — sonde de connectivité de l'application de bureau.
 * Sert aussi à vérifier, au premier lancement, que l'adresse saisie est bien un serveur trame.
 */
export function GET() {
  return ok({ ok: true, service: "trame", api: 1, serverTime: new Date().toISOString() });
}

export function HEAD() {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}
