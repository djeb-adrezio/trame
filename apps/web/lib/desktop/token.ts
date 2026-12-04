import "server-only";
import { env } from "@trame/env";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Jetons signés de l'application de bureau (HMAC-SHA256, clé dérivée de BETTER_AUTH_SECRET).
 *
 * Format : `trm1.<charge utile base64url>.<signature base64url>`
 *
 * - jeton de POSTE (`device`) : remis à l'activation, conservé par le poste, présenté à
 *   chaque heartbeat et à chaque synchronisation. Pas d'expiration : la révocation est
 *   vérifiée en base à chaque usage (licence_activation.revoked_at, statut de la licence).
 * - jeton de PACK (`pack`) : remis avec le pack hors ligne ; il fige ce que l'utilisateur
 *   connecté avait le droit d'émarger (espace, poste, période, restriction « ses cours »
 *   pour un formateur) pour la synchronisation différée, quand la session web n'est plus là.
 */

const PREFIX = "trm1";

export type DeviceTokenPayload = {
  typ: "device";
  /** licence_activation.id */
  aid: string;
  /** licence.id */
  lid: string;
  /** organization.id de l'espace du poste */
  org: string;
  /** identifiant stable de l'appareil */
  did: string;
  iat: number;
};

export type PackTokenPayload = {
  typ: "pack";
  org: string;
  aid: string;
  /** utilisateur connecté au moment de la préparation du pack */
  uid: string;
  /** période couverte par le pack (ISO), bornes des cours émargeables */
  from: string;
  to: string;
  /** formateur : uniquement les cours dont il est l'intervenant */
  own: boolean;
  iat: number;
  exp: number;
};

type Payload = DeviceTokenPayload | PackTokenPayload;

function key(): Buffer {
  // Clé dédiée : on ne signe jamais directement avec le secret de Better Auth.
  return createHmac("sha256", env.BETTER_AUTH_SECRET).update("trame:desktop-token:v1").digest();
}

function sign(data: string): string {
  return createHmac("sha256", key()).update(data).digest("base64url");
}

export function signToken(payload: Payload): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const data = `${PREFIX}.${body}`;
  return `${data}.${sign(data)}`;
}

type Verified<T> = { ok: true; payload: T } | { ok: false; reason: "invalide" | "expire" };

function verify<T extends Payload>(token: string | null | undefined, typ: T["typ"]): Verified<T> {
  if (!token || token.length > 4096) return { ok: false, reason: "invalide" };
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== PREFIX) return { ok: false, reason: "invalide" };
  const [prefix, body, sig] = parts as [string, string, string];
  const expected = Buffer.from(sign(`${prefix}.${body}`), "utf8");
  const given = Buffer.from(sig, "utf8");
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "invalide" };
  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
    if (payload?.typ !== typ) return { ok: false, reason: "invalide" };
    if ("exp" in payload && typeof payload.exp === "number" && payload.exp * 1000 < Date.now()) return { ok: false, reason: "expire" };
    return { ok: true, payload };
  } catch {
    return { ok: false, reason: "invalide" };
  }
}

export const verifyDeviceToken = (token: string | null | undefined) => verify<DeviceTokenPayload>(token, "device");
export const verifyPackToken = (token: string | null | undefined) => verify<PackTokenPayload>(token, "pack");

export const nowSeconds = () => Math.floor(Date.now() / 1000);
