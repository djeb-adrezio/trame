"use client";

import { Logo, buttonClass } from "@trame/ui";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

/** Erreur inattendue dans une page : message clair et bouton pour réessayer. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="t-root ios ios-bg auth-screen" style={{ gap: 28, textAlign: "center" }}>
      <Link href="/" aria-label="Accueil trame" className="tap anim-fade" style={{ borderRadius: 10 }}><Logo /></Link>
      <div className="glass-card auth-card anim-rise-lg" style={{ maxWidth: 460 }}>
        <div className="col g12" style={{ alignItems: "center" }}>
          <span className="ic-box ic-soft-rouge anim-pop anim-d2" style={{ width: 52, height: 52, borderRadius: 16 }}><AlertTriangle className="i" aria-hidden="true" /></span>
          <h1 className="title-md">Un problème est survenu</h1>
          <p className="small muted">La page n'a pas pu s'afficher. Réessayez dans un instant ; si le problème persiste, contactez le support en indiquant la référence ci-dessous.</p>
          {error.digest ? <code className="xs mono muted">Référence : {error.digest}</code> : null}
          <div className="row g8" style={{ marginTop: 8, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" className={buttonClass("primary", "lg")} onClick={reset}>Réessayer</button>
            <Link className={buttonClass("default", "lg")} href="/">Retour à l'accueil</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
