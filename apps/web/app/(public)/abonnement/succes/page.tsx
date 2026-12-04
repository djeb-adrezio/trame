import { PLANS, euros } from "@trame/core";
import { Badge } from "@trame/ui";
import { CheckCircle2, Clock } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { SitePage } from "@/lib/public/chrome";
import { isCheckoutPaid, provisionFromCheckout, stripe, type ProvisionResult } from "@/lib/public/stripe";
import { getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Abonnement confirmé", robots: { index: false } };
export const dynamic = "force-dynamic";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <SitePage>
      <div style={{ maxWidth: 640, margin: "0 auto", padding: "56px 24px 72px", width: "100%" }}>
        <div className="card" style={{ gap: 18, padding: 32, boxShadow: "var(--sh-2)" }}>{children}</div>
      </div>
    </SitePage>
  );
}

export default async function AbonnementSuccesPage({ searchParams }: { searchParams: Promise<{ session_id?: string }> }) {
  const { session_id: id } = await searchParams;
  const s = stripe();
  if (!s || !id || !/^cs_[A-Za-z0-9_]{10,200}$/.test(id)) {
    return (
      <Shell>
        <h1 className="h1">Lien de confirmation invalide</h1>
        <p className="muted">Nous ne retrouvons pas ce paiement. Si vous avez été débité, écrivez à <a href="mailto:contact@trame.re">contact@trame.re</a> en indiquant l'adresse utilisée.</p>
        <Link className="btn" href="/tarifs">Retour aux tarifs</Link>
      </Shell>
    );
  }

  let cs;
  try {
    cs = await s.checkout.sessions.retrieve(id);
  } catch {
    return (
      <Shell>
        <h1 className="h1">Paiement introuvable</h1>
        <p className="muted">Stripe ne reconnaît pas cette session de paiement. Si vous avez été débité, écrivez à <a href="mailto:contact@trame.re">contact@trame.re</a>.</p>
        <Link className="btn" href="/tarifs">Retour aux tarifs</Link>
      </Shell>
    );
  }

  if (!isCheckoutPaid(cs)) {
    const open = cs.status === "open";
    return (
      <Shell>
        <span className="ic-box ic-soft-roi" aria-hidden="true" style={{ width: 44, height: 44 }}><Clock className="i" /></span>
        <h1 className="h1">{open ? "Paiement non finalisé" : "Paiement en cours de confirmation"}</h1>
        <p className="muted">{open
          ? "Le paiement n'a pas été validé : aucun montant n'a été prélevé. Vous pouvez reprendre la souscription."
          : "Votre banque n'a pas encore confirmé le paiement. Cette page se mettra à jour dès la confirmation ; vous recevrez aussi un e-mail."}</p>
        <div className="row g8 wrap">
          {open && cs.url ? <a className="btn btn-primary" href={cs.url}>Reprendre le paiement</a> : <a className="btn btn-primary" href={`/abonnement/succes?session_id=${encodeURIComponent(id)}`}>Actualiser</a>}
          <Link className="btn" href="/tarifs">Retour aux tarifs</Link>
        </div>
      </Shell>
    );
  }

  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  let r: ProvisionResult;
  try {
    r = await provisionFromCheckout(cs, ip);
  } catch (e) {
    console.error("[trame:stripe] succès", e);
    return (
      <Shell>
        <h1 className="h1">Paiement reçu, espace en préparation</h1>
        <p className="muted">Votre paiement est bien confirmé, mais l'ouverture de l'espace a rencontré un problème. Notre équipe a été alertée ; réessayez dans un instant ou écrivez à <a href="mailto:contact@trame.re">contact@trame.re</a> avec la référence <span className="mono">{cs.id.slice(-10)}</span>.</p>
        <a className="btn btn-primary" href={`/abonnement/succes?session_id=${encodeURIComponent(id)}`}>Réessayer</a>
      </Shell>
    );
  }

  const session = await getSession();
  const same = !!session && session.user.email.toLowerCase() === r.email;
  const suite = `/connexion/suite?espace=${encodeURIComponent(r.slug)}&retour=${encodeURIComponent("/app")}`;
  let linkSent = false;
  if (!same && !r.already) {
    try {
      await auth.api.signInMagicLink({ body: { email: r.email, callbackURL: suite }, headers: h });
      linkSent = true;
    } catch (e) {
      console.error("[trame:stripe] lien magique", e);
    }
  }
  const p = PLANS[r.plan];

  return (
    <Shell>
      <span className="ic-box ic-soft-emeraude" aria-hidden="true" style={{ width: 44, height: 44 }}><CheckCircle2 className="i c-emeraude" /></span>
      <div className="col g6">
        <h1 className="h1">{r.created ? `L'espace ${r.name} est prêt` : `${r.name} passe à l'offre ${p.label}`}</h1>
        <p className="muted">Merci ! Votre abonnement trame {p.label} est actif. La facture est envoyée à <span className="strong" style={{ color: "var(--text)" }}>{cs.customer_details?.email ?? r.email}</span>.</p>
      </div>
      <div className="card-sunk col g6">
        <div className="row between"><span className="small muted">Offre</span><Badge tone="ink">{p.label}</Badge></div>
        <div className="row between"><span className="small muted">Montant payé</span><span className="strong">{euros(cs.amount_total ?? 0, { decimals: true })} TTC / mois</span></div>
        <div className="row between"><span className="small muted">Espace</span><span className="strong">{r.name}</span></div>
      </div>
      {same ? (
        <a className="btn btn-primary btn-lg btn-block" href={suite}>Ouvrir mon espace</a>
      ) : (
        <>
          <p className="small muted">{linkSent || r.already
            ? <>Nous avons envoyé un lien de connexion à <span className="strong" style={{ color: "var(--text)" }}>{r.email}</span>. Il est valable 10 minutes ; vous pouvez aussi vous connecter avec un code reçu par e-mail.</>
            : <>Connectez-vous avec <span className="strong" style={{ color: "var(--text)" }}>{r.email}</span> : vous recevrez un code à 6 chiffres par e-mail.</>}</p>
          <Link className="btn btn-primary btn-lg btn-block" href={`/connexion?${new URLSearchParams({ email: r.email, espace: r.slug, retour: "/app" })}`}>Me connecter</Link>
        </>
      )}
    </Shell>
  );
}
