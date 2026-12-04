"use client";

import { Logo, buttonClass } from "@trame/ui";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";

/** Erreur inattendue dans une page : message clair et bouton pour réessayer. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="col" style={{ minHeight: "100dvh", padding: 24, gap: 28, alignItems: "center", justifyContent: "center", textAlign: "center" }}>
      <Link href="/" aria-label="Vue d’ensemble de la console"><Logo tag="Console" inverse /></Link>
      <div className="card" style={{ maxWidth: 460, width: "100%", padding: 32 }}>
        <div className="col g12" style={{ alignItems: "center" }}>
          <span className="ic-box ic-soft-rouge"><AlertTriangle className="i" aria-hidden="true" /></span>
          <h1 className="h2">Un problème est survenu</h1>
          <p className="small muted">La page n'a pas pu s'afficher. Réessayez dans un instant ; si le problème persiste, contactez le support en indiquant la référence ci-dessous.</p>
          {error.digest ? <code className="xs mono muted">Référence : {error.digest}</code> : null}
          <div className="row g8" style={{ marginTop: 8, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" className={buttonClass("primary")} onClick={reset}>Réessayer</button>
            <Link className={buttonClass("default")} href="/">Vue d’ensemble</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
