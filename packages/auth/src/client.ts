"use client";
/**
 * Client Better Auth pour les apps React (web, admin, desktop).
 * Pour React Native, voir apps/mobile/lib/auth.ts (plugin expoClient).
 */
import {
  adminClient, emailOTPClient, magicLinkClient, organizationClient, twoFactorClient,
} from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { ac, platformAc, platformRoles, roles } from "./permissions";

export function createTrameAuthClient(baseURL?: string) {
  return createAuthClient({
    baseURL,
    plugins: [
      emailOTPClient(),
      magicLinkClient(),
      organizationClient({ ac, roles }),
      adminClient({ ac: platformAc, roles: platformRoles }),
      twoFactorClient(),
    ],
  });
}

export type TrameAuthClient = ReturnType<typeof createTrameAuthClient>;
