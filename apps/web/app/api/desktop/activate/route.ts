import { clientIp, fail, ok, rateLimited, readJson } from "@/lib/desktop/http";
import { activateDevice, DesktopError, HEARTBEAT_SECONDS } from "@/lib/desktop/licence";
import { activateSchema } from "@/lib/desktop/schemas";

/**
 * POST /api/desktop/activate — active un poste avec une clé de licence.
 *
 * Corps : { key, deviceId, deviceName, os?, appVersion?, organization? }
 * - vérifie la licence (statut, expiration, nombre maximal de postes) ;
 * - crée ou met à jour `licence_activation` (un même appareil ne compte qu'une fois) ;
 * - crée l'espace si la clé le prévoit (`autoCreateTenant`) et qu'aucun espace n'y est rattaché ;
 * - renvoie le nom de l'espace et un jeton de poste signé (HMAC).
 */
export async function POST(req: Request) {
  const ip = clientIp(req);
  if (rateLimited(`activate:${ip}`, 10, 60_000)) {
    return fail(429, "trop_de_tentatives", "Trop de tentatives d'activation. Patientez une minute avant de réessayer.");
  }
  const body = await readJson(req, activateSchema, 16 * 1024);
  if (!body.ok) return body.response;

  try {
    const r = await activateDevice(body.data, ip);
    return ok({
      ok: true,
      token: r.token,
      activationId: r.activationId,
      reactivated: r.reactivated,
      organization: r.organization,
      licence: r.licence,
      heartbeatSeconds: HEARTBEAT_SECONDS,
      message: r.organization.created
        ? `Espace « ${r.organization.name} » créé et poste activé.`
        : r.reactivated ? `Poste réactivé sur l'espace « ${r.organization.name} ».` : `Poste activé sur l'espace « ${r.organization.name} ».`,
    }, r.organization.created ? 201 : 200);
  } catch (e) {
    if (e instanceof DesktopError) return fail(e.status, e.code, e.message, e.extra);
    console.error("[desktop/activate]", e);
    return fail(500, "erreur_serveur", "L'activation a échoué à cause d'une erreur du serveur. Réessayez dans quelques instants.");
  }
}
