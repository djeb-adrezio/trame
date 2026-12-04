import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { canPostpone2fa, consoleRoleOf, getSession, secondFactorState } from "@/lib/session";
import { LoginForm } from "../login-form";
import { TwoFactorSetup } from "./setup";

export const metadata: Metadata = { title: "Double facteur" };

export default async function DoubleFacteurPage() {
  const s = await getSession();
  if (!s) redirect("/connexion");
  if (!consoleRoleOf(s.user as { email: string; role?: string | null })) redirect("/connexion?erreur=acces");
  const state = await secondFactorState(s.session.id, s.user.id);
  if (state === "ok") redirect("/");
  if (state === "verify") return <LoginForm initialStep="totp" initialEmail={s.user.email} />;
  return <TwoFactorSetup email={s.user.email} canPostpone={canPostpone2fa()} />;
}
