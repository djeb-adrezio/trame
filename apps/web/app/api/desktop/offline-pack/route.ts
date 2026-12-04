import { getSession } from "@/lib/session";
import { deviceTokenFrom, fail, ok } from "@/lib/desktop/http";
import { DesktopError, DEVICE_STATUS_MESSAGE, loadDevice } from "@/lib/desktop/licence";
import { buildOfflinePack, canTakeAttendance, roleInOrg } from "@/lib/desktop/offline";

/**
 * GET /api/desktop/offline-pack?jours=1..7 — cours à venir (dès aujourd'hui, heure de La Réunion)
 * et listes d'apprenants de l'espace du poste, pour l'émargement hors ligne.
 *
 * Double contrôle :
 * - session web (cookie Better Auth) d'un membre de l'équipe ou d'un formateur de l'espace ;
 * - jeton de poste actif (`Authorization: Bearer …` ou `X-Trame-Device`) rattaché au même espace.
 * Un formateur ne reçoit que ses propres cours.
 */
export async function GET(req: Request) {
  const session = await getSession();
  if (!session) return fail(401, "non_connecte", "Connectez-vous au back-office pour préparer l'émargement hors ligne.");

  try {
    const device = await loadDevice(deviceTokenFrom(req));
    if (device.status !== "actif") return fail(403, `poste_${device.status}`, DEVICE_STATUS_MESSAGE[device.status], { status: device.status });

    const role = await roleInOrg(session.user.id, device.token.org);
    if (!role) return fail(403, "autre_espace", "Votre compte n'est pas membre de l'espace auquel ce poste est rattaché.");
    if (!canTakeAttendance(role)) return fail(403, "role_insuffisant", "Seuls l'équipe du centre et les formateurs peuvent préparer l'émargement hors ligne.");

    const url = new URL(req.url);
    const days = Math.min(7, Math.max(1, Number.parseInt(url.searchParams.get("jours") ?? "1", 10) || 1));
    const pack = await buildOfflinePack(device, { userId: session.user.id, name: session.user.name, role }, days);
    return ok(pack);
  } catch (e) {
    if (e instanceof DesktopError) return fail(e.status, e.code, e.message, e.extra);
    console.error("[desktop/offline-pack]", e);
    return fail(500, "erreur_serveur", "Impossible de préparer le pack hors ligne pour le moment.");
  }
}
