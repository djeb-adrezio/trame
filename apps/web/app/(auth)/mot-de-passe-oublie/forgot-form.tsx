"use client";
import { Button } from "@trame/ui";
import { KeyRound, Link2 } from "lucide-react";
import Link from "next/link";
import { useRef, useEffect, useState } from "react";
import { authClient, signIn } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/public/auth-ui";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function ForgotForm({ initialEmail }: { initialEmail: string }) {
  const [email, setEmail] = useState(initialEmail);
  const [busy, setBusy] = useState<null | "lien" | "reset">(null);
  const [sent, setSent] = useState<null | "lien" | "reset">(null);
  const [error, setError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (sent) headingRef.current?.focus(); }, [sent]);

  const clean = email.trim().toLowerCase();
  async function run(kind: "lien" | "reset") {
    if (!EMAIL_RE.test(clean)) { setError("Indiquez une adresse e-mail valide."); return; }
    setBusy(kind); setError(null);
    const { error: err } = kind === "lien"
      ? await signIn.magicLink({ email: clean, callbackURL: "/connexion/suite", errorCallbackURL: "/connexion" })
      : await authClient.requestPasswordReset({ email: clean, redirectTo: "/nouveau-mot-de-passe" });
    setBusy(null);
    if (err) { setError(authErrorMessage(err, "L'envoi a échoué. Réessayez dans un instant.")); return; }
    setSent(kind);
  }

  if (sent) {
    return (
      <div className="col g20">
        <div className="col g6">
          <h1 className="h1" tabIndex={-1} ref={headingRef} style={{ outline: "none" }}>{sent === "lien" ? "Lien envoyé" : "E-mail envoyé"}</h1>
          <p className="muted">
            {sent === "lien"
              ? <>Ouvrez l'e-mail « Votre lien de connexion trame » envoyé à <span className="strong" style={{ color: "var(--text)" }}>{clean}</span>, sur cet appareil. Le lien est valable 10 minutes et ne fonctionne qu'une fois.</>
              : <>Si un compte existe pour <span className="strong" style={{ color: "var(--text)" }}>{clean}</span>, vous allez recevoir un lien pour choisir un nouveau mot de passe. Il est valable 1 heure.</>}
          </p>
        </div>
        <p className="xs faint">Rien reçu après quelques minutes ? Vérifiez vos courriers indésirables, puis réessayez.</p>
        <div className="col g8">
          <Link className="btn btn-lg btn-block" href="/connexion">Retour à la connexion</Link>
          <button type="button" className="btn btn-ghost btn-sm" style={{ alignSelf: "center" }} onClick={() => setSent(null)}>Utiliser une autre adresse</button>
        </div>
      </div>
    );
  }

  return (
    <form className="col g20" onSubmit={(e) => { e.preventDefault(); run("lien"); }} noValidate>
      <div className="col g6">
        <h1 className="h1">Accès oublié ?</h1>
        <p className="muted">Recevez un lien de connexion immédiate, ou choisissez de redéfinir votre mot de passe.</p>
      </div>
      {error ? <div className="alert alert-rouge" role="alert">{error}</div> : null}
      <div className="field">
        <label className="label" htmlFor="m">Adresse e-mail</label>
        <input id="m" type="email" className="input input-lg" autoComplete="email" required autoFocus value={email}
          onChange={(e) => { setEmail(e.target.value); if (error) setError(null); }} placeholder="prenom.nom@exemple.re" />
      </div>
      <div className="col g8">
        <Button type="submit" variant="primary" size="lg" block icon={Link2} loading={busy === "lien"} disabled={!!busy}>Recevoir un lien de connexion</Button>
        <Button type="button" size="lg" block icon={KeyRound} loading={busy === "reset"} disabled={!!busy} onClick={() => run("reset")}>Redéfinir mon mot de passe</Button>
      </div>
      <Link className="small" href="/connexion" style={{ alignSelf: "center" }}>Retour à la connexion</Link>
    </form>
  );
}
