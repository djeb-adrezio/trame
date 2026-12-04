import { deviceTokenFrom, fail, ok, readJson } from "@/lib/desktop/http";
import { DesktopError, DEVICE_STATUS_MESSAGE, heartbeat, HEARTBEAT_SECONDS, loadDevice } from "@/lib/desktop/licence";
import { heartbeatSchema } from "@/lib/desktop/schemas";
import { PLANS } from "@trame/core";

/**
 * POST /api/desktop/heartbeat — signal de vie périodique d'un poste.
 * En-tête : `Authorization: Bearer <jeton de poste>`. Corps optionnel : { appVersion?, deviceName?, os? }.
 * Met à jour `lastSeenAt` et renvoie le statut du poste : actif | revoque | suspendu | expire.
 */
export async function POST(req: Request) {
  const body = await readJson(req, heartbeatSchema, 4 * 1024);
  if (!body.ok) return body.response;
  try {
    const device = await loadDevice(deviceTokenFrom(req));
    await heartbeat(device, body.data);
    const l = device.licence;
    return ok({
      ok: true,
      status: device.status,
      active: device.status === "actif",
      message: DEVICE_STATUS_MESSAGE[device.status],
      organization: device.org,
      device: device.activation ? { id: device.activation.id, name: body.data.deviceName ?? device.activation.deviceName } : null,
      licence: {
        plan: l.plan,
        planLabel: (PLANS as Record<string, { label: string }>)[l.plan]?.label ?? l.plan,
        expiresAt: l.expiresAt?.toISOString() ?? null,
      },
      heartbeatSeconds: HEARTBEAT_SECONDS,
      serverTime: new Date().toISOString(),
    });
  } catch (e) {
    if (e instanceof DesktopError) return fail(e.status, e.code, e.message, e.extra);
    console.error("[desktop/heartbeat]", e);
    return fail(500, "erreur_serveur", "Le serveur n'a pas pu vérifier la licence. Nouvel essai automatique plus tard.");
  }
}
