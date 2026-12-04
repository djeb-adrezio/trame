/**
 * Client Better Auth pour React Native.
 * - `expoClient` stocke les cookies de session dans le trousseau (expo-secure-store)
 *   et les renvoie à chaque appel ; le serveur web a déjà le plugin `expo()` actif.
 * - Le préfixe des cookies est « trame » (voir packages/auth : advanced.cookiePrefix).
 */
import { expoClient } from "@better-auth/expo/client";
import { emailOTPClient, organizationClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";
import { API_URL } from "./config";

export const authClient = createAuthClient({
  baseURL: API_URL,
  basePath: "/api/auth",
  plugins: [
    expoClient({
      scheme: "trame",
      storagePrefix: "trame",
      cookiePrefix: "trame",
      storage: SecureStore,
    }),
    emailOTPClient(),
    organizationClient(),
  ],
});

export const { useSession, signOut } = authClient;

/** Cookie de session à joindre aux appels de l'API mobile (`/api/v1/*`). */
export async function sessionCookie(): Promise<string> {
  try {
    return (await authClient.getCookie()) ?? "";
  } catch {
    return "";
  }
}
