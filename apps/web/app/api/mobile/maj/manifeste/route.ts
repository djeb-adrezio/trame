import type { NextRequest } from "next/server";
import { latestManifest, multipartManifest, negotiate, signManifest, UpstreamError, type Platform } from "@/lib/mobile/maj";

/**
 * GET /api/mobile/maj/manifeste — serveur de mises à jour de l'app mobile (protocole Expo Updates v1).
 *
 * Interrogé par `expo-updates` (URL `updates.url` de `apps/mobile/app.json`) avec les en-têtes
 * `expo-protocol-version`, `expo-platform`, `expo-runtime-version` et `expo-current-update-id`.
 * - Mise à jour disponible : 200, manifeste en `multipart/mixed` (ou JSON selon `accept`).
 * - Rien à servir (aucune release, ou le téléphone a déjà la dernière) : 204 sans corps.
 * Pour essayer à la main : `?platform=android&runtime-version=0.1.0`.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const protocol = req.headers.get("expo-protocol-version") ?? "0";
  const platform = (req.headers.get("expo-platform") ?? q.get("platform") ?? "").toLowerCase();
  const runtimeVersion = (req.headers.get("expo-runtime-version") ?? q.get("runtime-version") ?? "").trim();

  const base: Record<string, string> = {
    "expo-protocol-version": protocol === "1" ? "1" : "0",
    "expo-sfv-version": "0",
    "cache-control": "private, max-age=0",
    "x-content-type-options": "nosniff",
  };
  const error = (status: number, message: string) => Response.json({ erreur: message }, { status, headers: base });

  if (protocol !== "0" && protocol !== "1") return error(400, "Version du protocole Expo Updates non prise en charge.");
  if (platform !== "ios" && platform !== "android") return error(400, "En-tête expo-platform manquant ou invalide (ios ou android).");
  if (!runtimeVersion || runtimeVersion.length > 64 || !/^[0-9A-Za-z._-]+$/.test(runtimeVersion)) return error(400, "En-tête expo-runtime-version manquant ou invalide.");

  const type = negotiate(req.headers.get("accept"));
  if (!type) return error(406, "Format de réponse non pris en charge.");

  let manifest;
  try {
    manifest = await latestManifest(runtimeVersion, platform as Platform);
  } catch (e) {
    if (e instanceof UpstreamError) {
      console.error(`[mises à jour mobiles] ${e.message}`);
      return Response.json({ erreur: "Serveur de mises à jour momentanément indisponible." }, { status: 503, headers: { ...base, "retry-after": "300" } });
    }
    throw e;
  }

  // Rien de plus récent : 204 sans corps. En protocole 0 (anciens clients), on sert toujours
  // le manifeste courant, que le client reconnaît lui-même comme déjà installé.
  const current = req.headers.get("expo-current-update-id")?.toLowerCase();
  if (!manifest || (protocol === "1" && current === manifest.id)) {
    return new Response(null, { status: 204, headers: base });
  }

  const body = JSON.stringify(manifest);
  const signature = req.headers.get("expo-expect-signature") ? signManifest(body) : null;

  if (type === "multipart/mixed") {
    const multipart = multipartManifest(body, signature);
    return new Response(multipart.body, { status: 200, headers: { ...base, "content-type": multipart.contentType } });
  }
  return new Response(body, {
    status: 200,
    headers: { ...base, "content-type": `${type}; charset=utf-8`, ...(signature ? { "expo-signature": signature } : {}) },
  });
}
