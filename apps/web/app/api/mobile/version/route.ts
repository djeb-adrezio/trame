import { env } from "@trame/env";
import { connection } from "next/server";

/**
 * GET /api/mobile/version — garde-fou des mises à jour « over the air ».
 *
 * Une mise à jour OTA ne livre que le JavaScript et les assets. Quand le code natif change
 * (nouveau module, permission, version d'Expo), il faut une nouvelle installation : on augmente
 * alors `version` dans `apps/mobile/app.json` et on règle `MOBILE_VERSION_MINIMALE` sur cette version.
 * Les téléphones dont le binaire est plus ancien affichent « Une nouvelle version de l'application
 * est nécessaire », avec un lien vers `telechargement`.
 */
export async function GET() {
  // Lu à chaque requête (et non figé au build) : la variable se change sans recompiler.
  await connection();
  return Response.json(
    { versionMinimale: env.MOBILE_VERSION_MINIMALE, telechargement: env.MOBILE_PAGE_TELECHARGEMENT },
    { headers: { "cache-control": "public, max-age=300, s-maxage=300", "x-content-type-options": "nosniff" } },
  );
}
