import { Logo, buttonClass } from "@trame/ui";
import { Compass } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page introuvable" };

/** Page 404 de la console. */
export default function NotFound() {
  return (
    <main className="col" style={{ minHeight: "100dvh", padding: 24, gap: 28, alignItems: "center", justifyContent: "center", textAlign: "center" }}>
      <Link href="/" aria-label="Vue d’ensemble de la console"><Logo tag="Console" inverse /></Link>
      <div className="card" style={{ maxWidth: 440, width: "100%", padding: 32 }}>
        <div className="col g12" style={{ alignItems: "center" }}>
          <span className="ic-box ic-soft"><Compass className="i" aria-hidden="true" /></span>
          <p className="eyebrow">Erreur 404</p>
          <h1 className="h2">Cette page est introuvable</h1>
          <p className="small muted">Le lien est peut-être incomplet, ou la page a été déplacée. Revenez à la vue d’ensemble de la console.</p>
          <div className="row g8" style={{ marginTop: 8, justifyContent: "center", flexWrap: "wrap" }}>
            <Link className={buttonClass("primary")} href="/">Vue d’ensemble</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
