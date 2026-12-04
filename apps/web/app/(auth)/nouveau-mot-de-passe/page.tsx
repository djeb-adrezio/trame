import type { Metadata } from "next";
import Link from "next/link";
import { AuthScreen } from "@/lib/public/auth-ui";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Nouveau mot de passe", robots: { index: false } };

export default async function NouveauMotDePassePage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  if (error || !token || typeof token !== "string") {
    return (
      <AuthScreen>
        <div className="col g6">
          <h1 className="h1">Lien expiré</h1>
          <p className="muted">Ce lien de réinitialisation n'est plus valable : il expire au bout d'une heure et ne sert qu'une fois. Demandez-en un nouveau.</p>
        </div>
        <Link className="btn btn-primary btn-lg btn-block" href="/mot-de-passe-oublie">Demander un nouveau lien</Link>
        <Link className="small" href="/connexion" style={{ alignSelf: "center" }}>Retour à la connexion</Link>
      </AuthScreen>
    );
  }
  return (
    <AuthScreen>
      <ResetForm token={token} />
    </AuthScreen>
  );
}
