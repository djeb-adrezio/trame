import type { Metadata } from "next";
import { AuthScreen } from "@/lib/public/auth-ui";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Accès oublié", robots: { index: false } };

export default async function MotDePasseOubliePage({ searchParams }: { searchParams: Promise<{ email?: string }> }) {
  const { email } = await searchParams;
  return (
    <AuthScreen>
      <ForgotForm initialEmail={typeof email === "string" ? email.slice(0, 200) : ""} />
    </AuthScreen>
  );
}
