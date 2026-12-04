"use client";
import { Button } from "@trame/ui";
import Link from "next/link";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/public/auth-ui";
import { PasswordStrength, passwordScore } from "@/lib/public/password-strength";

export function ResetForm({ token }: { token: string }) {
  const [p1, setP1] = useState("");
  const [p2, setP2] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit() {
    if (p1.length < 8) { setError("Le mot de passe doit contenir au moins 8 caractères."); return; }
    if (passwordScore(p1) < 2) { setError("Ce mot de passe est trop simple : allongez-le ou mélangez lettres, chiffres et symboles."); return; }
    if (p1 !== p2) { setError("Les deux mots de passe ne sont pas identiques."); return; }
    setPending(true); setError(null);
    const { error: err } = await authClient.resetPassword({ newPassword: p1, token });
    setPending(false);
    if (err) { setError(authErrorMessage(err, "Le mot de passe n'a pas pu être enregistré.")); return; }
    setDone(true);
  }

  if (done) {
    return (
      <div className="col g20">
        <div className="col g6">
          <h1 className="h1">Mot de passe enregistré</h1>
          <p className="muted">Votre nouveau mot de passe est actif. Connectez-vous avec votre adresse e-mail et ce mot de passe.</p>
        </div>
        <Link className="btn btn-primary btn-lg btn-block" href="/connexion?methode=mot-de-passe">Me connecter</Link>
      </div>
    );
  }

  return (
    <form className="col g16" onSubmit={(e) => { e.preventDefault(); submit(); }} noValidate>
      <div className="col g6"><h1 className="h1">Nouveau mot de passe</h1><p className="muted">Choisissez un mot de passe que vous n'utilisez nulle part ailleurs.</p></div>
      {error ? <div className="alert alert-rouge" role="alert">{error}</div> : null}
      <div className="field">
        <label className="label" htmlFor="p1">Nouveau mot de passe</label>
        <input id="p1" className="input input-lg" type="password" autoComplete="new-password" required minLength={8} autoFocus value={p1}
          onChange={(e) => { setP1(e.target.value); if (error) setError(null); }} aria-describedby="p1-force" />
      </div>
      <PasswordStrength id="p1-force" value={p1} />
      <div className="field">
        <label className="label" htmlFor="p2">Confirmer</label>
        <input id="p2" className="input input-lg" type="password" autoComplete="new-password" required value={p2}
          onChange={(e) => { setP2(e.target.value); if (error) setError(null); }} />
      </div>
      <Button type="submit" variant="primary" size="lg" block loading={pending}>Enregistrer mon mot de passe</Button>
    </form>
  );
}
