import { Logo, buttonClass } from "@trame/ui";
import { Compass } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Page introuvable" };

/** Page 404 de l'app web. */
export default function NotFound() {
  return (
    <main className="t-root ios ios-bg auth-screen" style={{ gap: 28, textAlign: "center" }}>
      <Link href="/" aria-label="Accueil trame" className="tap anim-fade" style={{ borderRadius: 10 }}><Logo /></Link>
      <div className="glass-card auth-card anim-rise-lg" style={{ maxWidth: 440 }}>
        <div className="col g12" style={{ alignItems: "center" }}>
          <span className="ic-box ic-soft anim-pop anim-d2" style={{ width: 52, height: 52, borderRadius: 16 }}><Compass className="i" aria-hidden="true" /></span>
          <p className="eyebrow">Erreur 404</p>
          <h1 className="title-md">Cette page est introuvable</h1>
          <p className="small muted">Le lien est peut-être incomplet, ou la page a été déplacée. Vérifiez l'adresse ou revenez à l'accueil.</p>
          <div className="row g8" style={{ marginTop: 8, justifyContent: "center", flexWrap: "wrap" }}>
            <Link className={buttonClass("primary", "lg")} href="/">Retour à l'accueil</Link>
            <Link className={buttonClass("default", "lg")} href="/connexion">Se connecter</Link>
          </div>
        </div>
      </div>
    </main>
  );
}
