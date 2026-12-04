import { enabledSocialProviders } from "@trame/auth";
import { initiales } from "@trame/core";
import { Avatar, Logo } from "@trame/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { getCentre } from "@/lib/public/catalog";
import { safeRetour } from "@/lib/public/redirect";
import { getSession } from "@/lib/session";
import { LoginForm, SignedInCard } from "./login-form";

export const metadata: Metadata = { title: "Connexion", robots: { index: false } };

type Props = { searchParams: Promise<{ retour?: string; espace?: string; erreur?: string; error?: string; email?: string; methode?: string }> };

const ERREURS: Record<string, string> = {
  lien: "Ce lien de connexion n'est plus valable (il expire après 10 minutes et ne sert qu'une fois). Demandez-en un nouveau.",
  INVALID_TOKEN: "Ce lien de connexion n'est plus valable. Demandez-en un nouveau.",
  EXPIRED_TOKEN: "Ce lien de connexion a expiré. Demandez-en un nouveau.",
  social: "La connexion avec ce fournisseur n'a pas abouti. Réessayez ou utilisez un code reçu par e-mail.",
  access_denied: "Vous avez annulé la connexion avec ce fournisseur.",
  session: "Votre session a expiré. Connectez-vous à nouveau.",
};

export default async function ConnexionPage({ searchParams }: Props) {
  const sp = await searchParams;
  const retour = safeRetour(sp.retour);
  const slug = sp.espace && /^[a-z0-9-]{2,60}$/.test(sp.espace) ? sp.espace : null;
  const [session, centre] = await Promise.all([getSession(), slug ? getCentre(slug) : Promise.resolve(null)]);
  const social = enabledSocialProviders();
  const errKey = sp.erreur ?? sp.error;
  const initialError = errKey ? ERREURS[errKey] ?? ERREURS.social : undefined;

  const suite = new URLSearchParams();
  if (retour) suite.set("retour", retour);
  if (centre) suite.set("espace", centre.org.slug);
  const suiteUrl = `/connexion/suite${suite.size ? `?${suite}` : ""}`;

  return (
    <div className="t-root" style={{ minHeight: "100vh", display: "flex", flexWrap: "wrap", background: "var(--bg)" }}>
      <aside className="theme-dark t-root" style={{ flex: "1 1 420px", minHeight: 280, padding: 40, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 32, background: "#0A0A0B" }}>
        <Link href="/" aria-label="trame, accueil" style={{ color: "inherit", alignSelf: "flex-start" }}><Logo inverse size={34} /></Link>
        <div className="col g20" style={{ maxWidth: 460 }}>
          <p className="display" style={{ fontSize: "clamp(30px, 3.4vw, 44px)", lineHeight: 1.08, fontWeight: 600 }}>Le fil conducteur de votre centre de formation.</p>
          <p style={{ color: "var(--text-3)" }}>Candidatures, contrats, planning, émargement, notes, examens et Qualiopi : tout se suit au même endroit, du premier contact au diplôme.</p>
          <div className="fil login-fil" aria-hidden="true" style={{ marginTop: 8 }}>
            {(["done", "done", "done", "now", "todo", "todo"] as const).map((s, i) => (
              <div key={i} className={`fil-step ${s}`} style={{ minWidth: 0 }}>
                <span className="fil-node">{s === "done" ? <svg className="i" viewBox="0 0 24 24"><path d="M20 6 9 17l-5-5" /></svg> : null}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="xs" style={{ color: "var(--text-4)" }}>Hébergé en France · Données chiffrées · Conforme RGPD</p>
      </aside>

      <main style={{ flex: "1 1 480px", display: "flex", alignItems: "center", justifyContent: "center", padding: "40px 24px" }}>
        <div style={{ width: "100%", maxWidth: 400, display: "flex", flexDirection: "column", gap: 22 }}>
          {centre ? (
            <div className="row g10">
              <span className="avatar avatar-ink avatar-sq" style={{ width: 36, height: 36 }} aria-hidden="true">{initiales(centre.org.name)}</span>
              <div className="col"><span className="strong">{centre.org.name}</span><span className="xs faint">{centre.tenant.city ? `${centre.tenant.city} · ` : ""}espace sur trame</span></div>
            </div>
          ) : null}
          {session ? (
            <SignedInCard name={session.user.name} email={session.user.email} continueUrl={suiteUrl}>
              <Avatar name={session.user.name || session.user.email} size="lg" />
            </SignedInCard>
          ) : (
            <LoginForm
              suiteUrl={suiteUrl}
              social={social}
              initialError={initialError}
              initialEmail={typeof sp.email === "string" ? sp.email.slice(0, 200) : ""}
              initialMethod={sp.methode === "mot-de-passe" ? "pwd" : "otp"}
              loginPath={`/connexion${(() => { const q = new URLSearchParams(); if (retour) q.set("retour", retour); if (centre) q.set("espace", centre.org.slug); return q.size ? `?${q}` : ""; })()}`}
            />
          )}
        </div>
      </main>
    </div>
  );
}
