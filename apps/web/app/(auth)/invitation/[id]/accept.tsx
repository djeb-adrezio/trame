"use client";
import { Button } from "@trame/ui";
import Link from "next/link";
import { useState } from "react";
import { authClient, organization } from "@/lib/auth-client";
import { authErrorMessage } from "@/lib/public/auth-ui";

export function AcceptInvitation({ invitationId, orgName, slug }: { invitationId: string; orgName: string; slug: string }) {
  const [busy, setBusy] = useState<null | "accept" | "reject">(null);
  const [error, setError] = useState<string | null>(null);
  const [rejected, setRejected] = useState(false);

  async function accept() {
    setBusy("accept"); setError(null);
    const { error: err } = await organization.acceptInvitation({ invitationId });
    if (err) { setBusy(null); setError(authErrorMessage(err, "L'invitation n'a pas pu être acceptée.")); return; }
    // L'étape de connexion choisit l'espace et renvoie vers l'accueil du rôle.
    window.location.assign(`/connexion/suite?espace=${encodeURIComponent(slug)}`);
  }

  async function reject() {
    setBusy("reject"); setError(null);
    const { error: err } = await organization.rejectInvitation({ invitationId });
    setBusy(null);
    if (err) { setError(authErrorMessage(err, "L'invitation n'a pas pu être refusée.")); return; }
    setRejected(true);
  }

  if (rejected) {
    return (
      <div className="col g12">
        <div className="alert" role="status">Invitation refusée. {orgName} n'aura pas accès à votre compte.</div>
        <Link className="btn btn-lg btn-block" href="/espaces">Mes espaces</Link>
      </div>
    );
  }

  return (
    <div className="col g10">
      {error ? <div className="alert alert-rouge" role="alert">{error}</div> : null}
      <Button type="button" variant="primary" size="lg" block loading={busy === "accept"} disabled={!!busy} onClick={accept}>Accepter et rejoindre {orgName}</Button>
      <Button type="button" variant="ghost" size="lg" block loading={busy === "reject"} disabled={!!busy} onClick={reject}>Refuser l'invitation</Button>
    </div>
  );
}

export function SwitchAccount({ href }: { href: string }) {
  const [pending, setPending] = useState(false);
  return (
    <Button type="button" variant="primary" size="lg" block loading={pending}
      onClick={async () => { setPending(true); await authClient.signOut(); window.location.assign(href); }}>
      Changer de compte
    </Button>
  );
}
