import { COMMUNES_REUNION, DEFAULT_MODULES, MODULES, PLANS, euros, nombre } from "@trame/core";
import { env } from "@trame/env";
import { Badge } from "@trame/ui";
import { Check, Lock } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SitePage } from "@/lib/public/chrome";
import { isPaidPlan, TVA_DOM_PERCENT, type PaidPlan } from "@/lib/public/stripe";
import { CENTRE_TYPES } from "@/lib/public/tenants";
import { getOrgContext, getSession } from "@/lib/session";

export const metadata: Metadata = { title: "Souscrire un abonnement", robots: { index: false } };

type Props = { searchParams: Promise<Record<string, string | undefined>> };

const ERREURS: Record<string, string> = {
  champ: "Certaines informations sont manquantes ou invalides.",
  offre: "Choisissez l'offre Essentiel ou Pro.",
  stripe: "Le paiement en ligne est momentanément indisponible. Réessayez dans un instant ou écrivez à contact@trame.re.",
  limite: "Trop de tentatives depuis cet appareil. Réessayez dans quelques minutes.",
  connexion: "Connectez-vous pour faire évoluer l'offre de votre espace.",
  droits: "Seuls le propriétaire et la direction de l'espace peuvent changer d'offre.",
};
const CHAMPS: Record<string, string> = { centre: "le nom du centre", type: "le type de centre", ville: "la commune du siège", nom: "votre nom", email: "votre adresse e-mail" };

export default async function AbonnementPage({ searchParams }: Props) {
  const sp = await searchParams;
  const plan: PaidPlan = isPaidPlan(sp.plan) ? sp.plan : "pro";
  const p = PLANS[plan];
  const tva = Math.round(p.priceCents * TVA_DOM_PERCENT / 100);
  const [session, ctx] = await Promise.all([getSession(), getOrgContext()]);
  const canUpgrade = !!ctx && (ctx.role === "owner" || ctx.role === "direction");
  const stripeReady = !!env.STRIPE_SECRET_KEY;
  const error = sp.erreur ? `${ERREURS[sp.erreur] ?? ERREURS.champ}${sp.erreur === "champ" && sp.champ && CHAMPS[sp.champ] ? ` Vérifiez ${CHAMPS[sp.champ]}.` : ""}` : null;
  const regions = ["Nord", "Est", "Ouest", "Sud"];

  return (
    <SitePage>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "40px 24px 64px", width: "100%", display: "flex", flexDirection: "column", gap: 24 }}>
        <div className="col g8">
          <Link className="small" href="/tarifs">← Toutes les offres</Link>
          <h1 className="h1">Souscrire à trame {p.label}</h1>
          <p className="muted">Abonnement mensuel sans engagement, payé par carte bancaire via Stripe. Résiliable à tout moment.</p>
        </div>

        <div className="seg" role="group" aria-label="Offre" style={{ alignSelf: "flex-start" }}>
          {(["essentiel", "pro"] as const).map((k) => (
            <Link key={k} href={`/abonnement?plan=${k}`} aria-current={k === plan ? "true" : undefined}
              style={{ display: "inline-flex", alignItems: "center", height: 32, padding: "0 14px", borderRadius: 7, fontSize: 13, fontWeight: 500,
                color: k === plan ? "var(--text)" : "var(--text-3)", background: k === plan ? "var(--bg)" : "transparent", boxShadow: k === plan ? "var(--sh-1)" : "none" }}>
              {PLANS[k].label} · {euros(PLANS[k].priceCents)} HT
            </Link>
          ))}
        </div>

        {error ? <div className="alert alert-rouge" role="alert">{error}{sp.erreur === "connexion" ? <> <Link href={`/connexion?retour=${encodeURIComponent(`/abonnement?plan=${plan}`)}`}>Me connecter</Link></> : null}</div> : null}
        {!stripeReady ? <div className="alert alert-roi" role="status">Le paiement en ligne n'est pas configuré sur cet environnement. Écrivez à <a href="mailto:contact@trame.re">contact@trame.re</a> pour souscrire.</div> : null}
        {stripeReady && env.stripeTestMode ? <div className="alert" role="status"><span><Badge tone="mauve">Mode test</Badge> Paiements de démonstration Stripe : aucune carte réelle n'est débitée.</span></div> : null}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
          <div className="col g16" style={{ flex: "999 1 480px", minWidth: 0 }}>
            {canUpgrade ? (
              <form method="post" action="/api/stripe/checkout" className="card" style={{ gap: 14 }}>
                <input type="hidden" name="plan" value={plan} />
                <input type="hidden" name="mode" value="upgrade" />
                <div className="row between wrap g8">
                  <h2 className="h3">Faire évoluer {ctx!.org.name}</h2>
                  <Badge tone={ctx!.tenant.status === "essai" ? "mauve" : "outline"}>Offre actuelle : {PLANS[ctx!.tenant.plan as keyof typeof PLANS]?.label ?? ctx!.tenant.plan}</Badge>
                </div>
                <p className="small muted">L'offre {p.label} s'applique à votre espace dès le paiement confirmé. Vos données, vos comptes et vos réglages sont conservés.</p>
                <button className="btn btn-primary btn-lg" type="submit" disabled={!stripeReady}><Lock className="i i-sm" aria-hidden="true" />Payer et passer à l'offre {p.label}</button>
              </form>
            ) : null}

            <form method="post" action="/api/stripe/checkout" className="card" style={{ gap: 16 }}>
              <input type="hidden" name="plan" value={plan} />
              <input type="hidden" name="mode" value="nouveau" />
              <div className="col g4">
                <h2 className="h3">{canUpgrade ? "Ou créer un nouvel espace" : "Votre centre"}</h2>
                <p className="small muted">L'espace est créé automatiquement dès le paiement confirmé{session ? `, et rattaché à votre compte ${session.user.email}` : " : vous recevez aussitôt un lien de connexion par e-mail"}.</p>
              </div>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
                <div className="field">
                  <label className="label" htmlFor="a-centre">Nom du centre</label>
                  <input id="a-centre" name="centre" className="input" required minLength={2} maxLength={80} autoComplete="organization" defaultValue={sp.centre ?? ""} aria-invalid={sp.champ === "centre" || undefined} />
                </div>
                <div className="field">
                  <label className="label" htmlFor="a-ville">Commune du siège</label>
                  <select id="a-ville" name="ville" className="select" required defaultValue={sp.ville ?? ""} aria-invalid={sp.champ === "ville" || undefined}>
                    <option value="">Choisir une commune</option>
                    {regions.map((r) => <optgroup key={r} label={r}>{COMMUNES_REUNION.filter((c) => c.region === r).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}</optgroup>)}
                  </select>
                </div>
                <div className="field">
                  <label className="label" htmlFor="a-type">Type de centre</label>
                  <select id="a-type" name="type" className="select" required defaultValue={sp.type ?? ""} aria-invalid={sp.champ === "type" || undefined}>
                    <option value="">Choisir</option>
                    {CENTRE_TYPES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
                  </select>
                </div>
                {session ? null : (
                  <>
                    <div className="field">
                      <label className="label" htmlFor="a-nom">Votre nom</label>
                      <input id="a-nom" name="nom" className="input" required minLength={2} autoComplete="name" defaultValue={sp.nom ?? ""} aria-invalid={sp.champ === "nom" || undefined} />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor="a-email">Adresse e-mail</label>
                      <input id="a-email" name="email" type="email" className="input" required autoComplete="email" defaultValue={sp.email ?? ""} aria-invalid={sp.champ === "email" || undefined} />
                      <span className="hint">Le compte propriétaire de l'espace, et l'adresse des factures.</span>
                    </div>
                  </>
                )}
              </div>
              <button className="btn btn-primary btn-lg" type="submit" disabled={!stripeReady}><Lock className="i i-sm" aria-hidden="true" />Continuer vers le paiement sécurisé</button>
              <p className="xs faint">Vous allez être redirigé vers Stripe. En continuant, vous acceptez les <Link href="/mentions-legales">conditions d'utilisation</Link>. {session ? null : <>Déjà client ? <Link href={`/connexion?retour=${encodeURIComponent(`/abonnement?plan=${plan}`)}`}>Connectez-vous</Link> pour faire évoluer votre espace.</>}</p>
            </form>
          </div>

          <aside className="card" style={{ flex: "1 1 300px", gap: 14, position: "sticky", top: 16 }} aria-label="Récapitulatif">
            <span className="eyebrow">Récapitulatif</span>
            <div className="row between"><span className="strong">trame {p.label}</span><span>{euros(p.priceCents, { decimals: true })} HT</span></div>
            <div className="row between small muted"><span>TVA DOM ({String(TVA_DOM_PERCENT).replace(".", ",")} %)</span><span>{euros(tva, { decimals: true })}</span></div>
            <div className="hr" />
            <div className="row between"><span className="strong">Total par mois</span><span className="strong">{euros(p.priceCents + tva, { decimals: true })} TTC</span></div>
            <ul className="col g6 small" style={{ listStyle: "none", margin: 0, padding: 0 }}>
              <li className="row g8"><Check className="i i-sm c-emeraude" aria-hidden="true" />Jusqu'à {nombre(p.learners)} apprenants, {p.seats} comptes équipe</li>
              <li className="row g8"><Check className="i i-sm c-emeraude" aria-hidden="true" />{nombre(p.boost)} demandes Boost par mois</li>
              {DEFAULT_MODULES[plan].slice(0, 6).map((m) => <li key={m} className="row g8"><Check className="i i-sm c-emeraude" aria-hidden="true" />{MODULES[m]}</li>)}
            </ul>
            <p className="xs faint">Facture mensuelle envoyée par e-mail. Résiliation à tout moment, effective à la fin du mois payé.</p>
          </aside>
        </div>
      </div>
    </SitePage>
  );
}
