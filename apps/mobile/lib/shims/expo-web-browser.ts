/**
 * Module de repli pour `expo-web-browser` (non installé) : le client Better Auth
 * ne l'utilise que pour la connexion Google / Microsoft dans un navigateur intégré.
 * Pour l'activer : `npx expo install expo-web-browser` puis relancer Metro.
 */
const indisponible = () => {
  throw new Error("La connexion avec Google ou Microsoft n'est pas encore disponible dans l'application. Utilisez le code reçu par e-mail.");
};

export const openAuthSessionAsync = indisponible;
export const openBrowserAsync = indisponible;
export const dismissBrowser = () => undefined;
export const warmUpAsync = async () => undefined;
export const coolDownAsync = async () => undefined;
export const maybeCompleteAuthSession = () => ({ type: "failed" as const, message: "expo-web-browser absent" });
