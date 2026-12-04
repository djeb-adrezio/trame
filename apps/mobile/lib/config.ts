import Constants from "expo-constants";

/**
 * Adresse de l'API (l'app web trame, qui sert `/api/auth/*` et `/api/v1/*`).
 *
 * Par défaut : http://localhost:3000 — fonctionne sur le simulateur iOS et dans le navigateur.
 * Sur un téléphone physique ou l'émulateur Android, `localhost` désigne l'appareil lui-même :
 * définissez `EXPO_PUBLIC_API_URL` avec l'IP de votre ordinateur sur le réseau local, par exemple
 *   EXPO_PUBLIC_API_URL=http://192.168.1.20:3000 pnpm --filter mobile start
 * (IP visible avec `ipconfig` sous Windows, `ipconfig getifaddr en0` sous macOS).
 * Émulateur Android : http://10.0.2.2:3000.
 *
 * À défaut, l'app tente de déduire l'IP de l'ordinateur à partir de l'adresse du serveur Metro.
 */
function guessFromMetro(): string | null {
  const host = Constants.expoConfig?.hostUri ?? (Constants as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } }).manifest2?.extra?.expoGo?.debuggerHost;
  const ip = host?.split(":")[0];
  if (!ip || ip === "localhost" || ip === "127.0.0.1") return null;
  return `http://${ip}:3000`;
}

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || guessFromMetro() || "http://localhost:3000").replace(/\/$/, "");

/** Centre dont le catalogue public est présenté avant connexion. */
export const CATALOGUE_SLUG =
  process.env.EXPO_PUBLIC_CATALOGUE_SLUG || ((Constants.expoConfig?.extra as { catalogueSlug?: string } | undefined)?.catalogueSlug ?? "lekol-pro");
