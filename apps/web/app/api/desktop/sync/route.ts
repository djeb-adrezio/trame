import { deviceTokenFrom, fail, ok, readJson } from "@/lib/desktop/http";
import { DesktopError, DEVICE_STATUS_MESSAGE, loadDevice } from "@/lib/desktop/licence";
import { syncAttendance } from "@/lib/desktop/offline";
import { syncSchema } from "@/lib/desktop/schemas";
import { verifyPackToken } from "@/lib/desktop/token";

/**
 * POST /api/desktop/sync — envoie en lot les émargements saisis hors ligne.
 *
 * En-tête : `Authorization: Bearer <jeton de poste>`.
 * Corps : { packToken, records: [{ clientId, courseId, learnerId, status, signedAt, method?, justification? }] }
 *
 * Les lignes sont écrites dans `attendance` avec `syncedFromOffline = true`.
 * Dédoublonnage : une ligne par (cours, apprenant) ; l'envoi est rejouable sans effet de bord ;
 * une signature faite par l'apprenant (QR code, signature) n'est jamais écrasée.
 */
export async function POST(req: Request) {
  const body = await readJson(req, syncSchema, 1024 * 1024);
  if (!body.ok) return body.response;
  try {
    const device = await loadDevice(deviceTokenFrom(req));
    if (device.status !== "actif") return fail(403, `poste_${device.status}`, DEVICE_STATUS_MESSAGE[device.status], { status: device.status });

    const pack = verifyPackToken(body.data.packToken);
    if (!pack.ok) {
      return pack.reason === "expire"
        ? fail(410, "pack_expire", "Le pack hors ligne a expiré. Reconnectez-vous au back-office pour saisir ces émargements en ligne.")
        : fail(400, "pack_invalide", "Le jeton du pack hors ligne est invalide.");
    }
    if (pack.payload.org !== device.token.org || pack.payload.aid !== device.token.aid) {
      return fail(403, "pack_autre_poste", "Ce pack hors ligne a été préparé pour un autre poste ou un autre espace.");
    }

    const r = await syncAttendance(device, pack.payload, body.data.records);
    const done = r.counts.cree + r.counts.mis_a_jour;
    return ok({
      ...r,
      message: done
        ? `${done} émargement${done > 1 ? "s" : ""} synchronisé${done > 1 ? "s" : ""}.`
        : "Aucun changement : les émargements étaient déjà à jour.",
    });
  } catch (e) {
    if (e instanceof DesktopError) return fail(e.status, e.code, e.message, e.extra);
    console.error("[desktop/sync]", e);
    return fail(500, "erreur_serveur", "La synchronisation a échoué à cause d'une erreur du serveur. Elle sera retentée automatiquement.");
  }
}
