"use client";
import { createTrameAuthClient } from "@trame/auth/client";

/** Client d'authentification (même origine : /api/auth). */
export const authClient = createTrameAuthClient();
export const { signIn, signOut, signUp, useSession, emailOtp, organization } = authClient;
