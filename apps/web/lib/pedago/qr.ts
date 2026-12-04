import "server-only";
import { env } from "@trame/env";
import { createHmac, timingSafeEqual } from "node:crypto";
import QRCode from "qrcode";

/**
 * QR code d'émargement dynamique.
 * L'URL `/emargement/<qrToken>?t=<fenêtre>&s=<signature>` change toutes les 30 secondes :
 * une photo du QR envoyée à un absent expire vite. La signature (HMAC) empêche de
 * fabriquer une fenêtre valide. Une tolérance couvre le temps de connexion de l'apprenant.
 */
export const QR_WINDOW_MS = 30_000;
/** Nombre de fenêtres passées acceptées (≈ 5 minutes, le temps de se connecter si besoin). */
export const QR_TOLERANCE = 10;
/** L'émargement ouvre 15 minutes avant le début du cours et ferme à la fin. */
export const SIGN_OPENS_BEFORE_MS = 15 * 60_000;

export function qrWindow(now = Date.now()): number {
  return Math.floor(now / QR_WINDOW_MS);
}

function sign(qrToken: string, w: number): string {
  return createHmac("sha256", env.BETTER_AUTH_SECRET).update(`emargement:${qrToken}:${w}`).digest("base64url").slice(0, 22);
}

export function signedQrPath(qrToken: string, now = Date.now()): { path: string; expiresAt: number } {
  const w = qrWindow(now);
  return { path: `/emargement/${encodeURIComponent(qrToken)}?t=${w}&s=${sign(qrToken, w)}`, expiresAt: (w + 1) * QR_WINDOW_MS };
}

export type QrCheck = "ok" | "expire" | "invalide";

export function verifyQr(qrToken: string, t: string | undefined, s: string | undefined, now = Date.now()): QrCheck {
  if (!t || !s || !/^\d+$/.test(t)) return "invalide";
  const w = Number(t);
  const expected = Buffer.from(sign(qrToken, w));
  const given = Buffer.from(s);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "invalide";
  const cur = qrWindow(now);
  if (w > cur + 1) return "invalide";
  if (cur - w > QR_TOLERANCE) return "expire";
  return "ok";
}

export type SignWindow = "avant" | "ouvert" | "apres";

export function courseSignWindow(c: { startsAt: Date; endsAt: Date }, now = Date.now()): SignWindow {
  if (now < c.startsAt.getTime() - SIGN_OPENS_BEFORE_MS) return "avant";
  if (now > c.endsAt.getTime()) return "apres";
  return "ouvert";
}

export async function qrSvg(url: string): Promise<string> {
  return QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M", color: { dark: "#0A0A0B", light: "#FFFFFF" } });
}
