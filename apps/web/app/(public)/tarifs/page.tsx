import { DEFAULT_MODULES, MODULES, PLANS, euros, nombre, type ModuleKey, type Plan } from "@trame/core";
import { Badge, cn } from "@trame/ui";
import { ArrowRight, Check, Minus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SitePage } from "@/lib/public/chrome";

export const metadata: Metadata = {
  title: "Tarifs",
  description: "Les offres de trame pour les CFA et organismes de formation de La Réunion : essai gratuit de 14 jours, Essentiel, Pro et Réseau. Prix HT, TVA DOM 8,5 %.",
};

const TVA_DOM = 0.085;
const ttc = (cents: number) => euros(Math.round(cents * (1 + TVA_DOM)), { decimals: true });

const ORDER: Plan[] = ["essai", "essentiel", "pro", "reseau"];
const PITCH: Record<Plan, string> = {
  essai: "Pour découvrir trame avec vos vraies données, pendant 14 jours.",
  essentiel: "Pour un organisme qui veut tout gérer au même endroit.",
  pro: "Pour les CFA et les centres multi-sites qui pilotent la qualité.",
  reseau: "Pour les réseaux et groupements : marque blanche, API, hébergement dédié.",
};

export default async function TarifsPage({ searchParams }: { searchParams: Promise<{ annule?: string }> }) {
  const { annule } = await searchParams;
  const allModules = Object.keys(MODULES) as ModuleKey[];
  return (
    <SitePage>
      <section style={{ background: "var(--bg)", borderBottom: "1px solid var(--line)" }}>
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "56px 24px 40px", display: "flex", flexDirection: "column", gap: 14, alignItems: "flex-start" }}>
          <span className="eyebrow">Tarifs</span>
          <h1 className="display" style={{ fontSize: "clamp(32px, 4.6vw, 52px)", lineHeight: 1.05, fontWeight: 600, maxWidth: 820 }}>Un abonnement simple, qui grandit avec votre centre.</h1>
          <p className="muted" style={{ fontSize: 17, maxWidth: 680 }}>Sans engagement de durée, résiliable à tout moment. Prix hors taxes ; la TVA applicable dans les départements d'outre-mer (8,5 %) est ajoutée à la facture.</p>
          {annule ? <div className="alert alert-roi" role="status" style={{ maxWidth: 680 }}>Paiement annulé : aucun montant n'a été prélevé. Vous pouvez choisir une offre quand vous le souhaitez.</div> : null}
        </div>
      </section>

      <section style={{ maxWidth: 1200, margin: "0 auto", padding: "40px 24px", width: "100%" }}>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", alignItems: "stretch" }}>
          {ORDER.map((k) => {
            const p = PLANS[k];
            const featured = k === "pro";
            return (
              <article key={k} className="card" style={{ gap: 16, ...(featured ? { borderColor: "var(--ink)", boxShadow: "var(--sh-2)" } : {}) }} aria-labelledby={`plan-${k}`}>
                <div className="row between">
                  <h2 id={`plan-${k}`} className="h3" style={{ fontSize: 17 }}>{p.label}</h2>
                  {featured ? <Badge tone="ink">Le plus choisi</Badge> : k === "essai" ? <Badge tone="emeraude">Gratuit</Badge> : null}
                </div>
                <p className="small muted" style={{ minHeight: 40 }}>{PITCH[k]}</p>
                <div className="col g2">
                  {k === "reseau" ? (
                    <span className="display" style={{ fontSize: 34, fontWeight: 600 }}>Sur devis</span>
                  ) : (
                    <>
                      <span className="display" style={{ fontSize: 34, fontWeight: 600 }}>{euros(p.priceCents)}<span className="small muted" style={{ fontFamily: "var(--font)", fontWeight: 500 }}> HT / mois</span></span>
                      <span className="xs faint">{k === "essai" ? "pendant 14 jours, sans carte bancaire" : `soit ${ttc(p.priceCents)} TTC (TVA DOM 8,5 %)`}</span>
                    </>
                  )}
                </div>
                {k === "essai" ? <Link className="btn btn-block" href="/essai">Créer mon espace d'essai</Link>
                  : k === "reseau" ? <a className="btn btn-block" href="mailto:contact@trame.re?subject=Offre%20R%C3%A9seau">Nous contacter</a>
                  : <Link className={cn("btn btn-block", featured && "btn-primary")} href={`/abonnement?plan=${k}`}>Choisir {p.label}<ArrowRight className="i i-sm" aria-hidden="true" /></Link>}
                <div className="hr" />
                <ul className="col g8 small" style={{ margin: 0, padding: 0, listStyle: "none" }}>
                  <li className="row g8"><Check className="i i-sm c-emeraude" aria-hidden="true" />{k === "reseau" ? "Apprenants illimités" : `Jusqu'à ${nombre(p.learners)} apprenants actifs`}</li>
                  <li className="row g8"><Check className="i i-sm c-emeraude" aria-hidden="true" />{k === "reseau" ? "Comptes équipe illimités" : `${p.seats} comptes équipe`}</li>
                  <li className="row g8"><Check className="i i-sm c-emeraude" aria-hidden="true" />{k === "reseau" ? "Boost à volonté (sur devis)" : `${nombre(p.boost)} demandes Boost / mois`}</li>
                  <li className="row g8"><Check className="i i-sm c-emeraude" aria-hidden="true" />{DEFAULT_MODULES[k].includes("desktop") ? `Logiciel pour ordinateur (${p.desktop} postes)` : "Web et application mobile"}</li>
                  <li className="row g8"><Check className="i i-sm c-emeraude" aria-hidden="true" />Portails apprenant, entreprise, formateur</li>
                </ul>
              </article>
            );
          })}
        </div>
      </section>

      <section style={{ maxWidth: 1200, margin: "0 auto", padding: "8px 24px 40px", width: "100%" }}>
        <div className="card card-flush">
          <div className="card-h" style={{ padding: "18px 20px" }}><h2 className="h3">Modules inclus</h2><span className="xs muted">Modules complémentaires disponibles sur demande</span></div>
          <div className="table-wrap">
            <table className="table">
              <caption className="sr-only">Modules inclus selon l'offre</caption>
              <thead><tr><th scope="col">Module</th>{ORDER.map((k) => <th key={k} scope="col" style={{ textAlign: "center" }}>{PLANS[k].label}</th>)}</tr></thead>
              <tbody>
                {allModules.map((m) => (
                  <tr key={m}>
                    <th scope="row" style={{ textTransform: "none", letterSpacing: 0, fontSize: 13.5, fontWeight: 500, color: "var(--text)", background: "transparent", borderBottom: "1px solid var(--line-2)" }}>{MODULES[m]}</th>
                    {ORDER.map((k) => (
                      <td key={k} style={{ textAlign: "center" }}>
                        {DEFAULT_MODULES[k].includes(m)
                          ? <Check className="i i-sm c-emeraude" aria-label="Inclus" />
                          : <Minus className="i i-sm faint" aria-label="Non inclus" />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <section style={{ maxWidth: 900, margin: "0 auto", padding: "8px 24px 64px", width: "100%" }} aria-labelledby="faq">
        <h2 id="faq" className="h2" style={{ marginBottom: 14 }}>Questions fréquentes</h2>
        <div className="card" style={{ gap: 0, padding: "4px 20px" }}>
          {[
            ["Comment fonctionne l'essai ?", "Vous créez votre espace en quelques minutes. Pendant 14 jours, toutes les fonctionnalités de l'offre Pro sont ouvertes. À la fin de l'essai, choisissez une offre : vos données sont conservées."],
            ["Comment se passe le paiement ?", "Par carte bancaire via Stripe, chaque mois. La facture mentionne la TVA DOM de 8,5 %. Le prélèvement SEPA et le virement sont possibles sur demande."],
            ["Puis-je changer d'offre ?", "Oui, à tout moment depuis la page Tarifs, en étant connecté avec un compte de direction. Le changement s'applique immédiatement."],
            ["Mes données sont-elles en sécurité ?", "Chaque centre dispose d'un espace isolé ; les accès sont chiffrés et journalisés. Vous pouvez exporter vos données à tout moment."],
            ["Proposez-vous un accompagnement ?", "Oui : reprise des données de votre ancien logiciel, formation de l'équipe et assistance en français, aux horaires de La Réunion."],
          ].map(([q, a]) => (
            <details key={q} className="list-item" style={{ display: "block", padding: "14px 0" }}>
              <summary className="strong" style={{ cursor: "pointer" }}>{q}</summary>
              <p className="small muted" style={{ marginTop: 8 }}>{a}</p>
            </details>
          ))}
        </div>
      </section>
    </SitePage>
  );
}
