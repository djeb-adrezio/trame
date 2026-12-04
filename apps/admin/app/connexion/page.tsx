import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { REFUS_ACCES } from "@/lib/login";
import { consoleRoleOf, getSession, secondFactorState } from "@/lib/session";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion" };

export default async function ConnexionPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const s = await getSession();
  if (s && consoleRoleOf(s.user as { email: string; role?: string | null })) {
    const state = await secondFactorState(s.session.id, s.user.id);
    redirect(state === "ok" ? "/" : "/connexion/double-facteur");
  }
  const error = sp.erreur === "acces" ? REFUS_ACCES : sp.erreur === "session" ? "Votre session a expiré. Reconnectez-vous." : undefined;
  return <LoginForm initialError={error} />;
}
