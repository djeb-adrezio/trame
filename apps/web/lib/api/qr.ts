import "server-only";
import { env } from "@trame/env";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * QR d'émargement tournant : le code change toutes les 30 secondes.
 * Il est dérivé du jeton secret du cours (`course.qr_token`) : impossible à
 * deviner sans être en salle, vérifiable sans stockage côté serveur.
 */
export const QR_WINDOW_MS = 30_000;

export function qrWindow(at: number = Date.now()) {
  return Math.floor(at / QR_WINDOW_MS);
}

export function rotatingCode(courseToken: string, window: number): string {
  const h = createHmac("sha256", `${env.BETTER_AUTH_SECRET}:${courseToken}`).update(String(window)).digest();
  return String(h.readUInt32BE(0) % 10_000).padStart(4, "0");
}

/** Contenu encodé dans le QR affiché en salle (lien profond vers l'app). */
export function qrPayload(courseId: string, code: string) {
  return `trame://emargement?c=${encodeURIComponent(courseId)}&k=${code}`;
}

function same(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Vérifie un code pour l'instant `at` (tolérance : la fenêtre courante et les
 * 3 précédentes, soit environ 2 minutes, pour les réseaux lents).
 */
export function verifyRotatingCode(courseToken: string, code: string, at: number = Date.now()): boolean {
  const w = qrWindow(at);
  for (let k = 0; k <= 3; k++) if (same(rotatingCode(courseToken, w - k), code)) return true;
  return false;
}

/** Analyse le texte lu par l'appareil photo : lien trame://, URL web ou jeton brut. */
export function parseQr(text: string): { courseId?: string; code?: string; token?: string } {
  const t = text.trim();
  try {
    if (/^(trame|exp|https?):\/\//i.test(t)) {
      const u = new URL(t.replace(/^trame:\/\//i, "https://trame.local/"));
      const c = u.searchParams.get("c") ?? u.searchParams.get("cours") ?? undefined;
      const k = u.searchParams.get("k") ?? u.searchParams.get("code") ?? undefined;
      const token = u.searchParams.get("token") ?? u.searchParams.get("jeton") ?? undefined;
      return { courseId: c, code: k, token };
    }
    if (t.startsWith("{")) {
      const j = JSON.parse(t) as { courseId?: string; code?: string; token?: string };
      return { courseId: j.courseId, code: j.code, token: j.token };
    }
  } catch {
    /* contenu illisible : on le traite comme un jeton brut */
  }
  return { token: t };
}
