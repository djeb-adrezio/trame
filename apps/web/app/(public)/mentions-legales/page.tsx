import type { Metadata } from "next";
import Link from "next/link";
import { SitePage } from "@/lib/public/chrome";

export const metadata: Metadata = { title: "Mentions légales et confidentialité" };

export default function MentionsLegalesPage() {
  return (
    <SitePage>
      <article className="page-w col" style={{ maxWidth: 820, paddingBlock: "clamp(40px, 7vw, 72px) 72px", gap: 20 }}>
        <header className="col g10 anim-rise-lg" style={{ marginBottom: 8 }}>
          <span className="eyebrow">Informations légales</span>
          <h1 className="title-lg">Mentions légales et confidentialité</h1>
          <p className="muted">Les éléments entre crochets sont complétés par l'éditeur avant la mise en production.</p>
        </header>

        <section className="card card-lg reveal" aria-labelledby="editeur">
          <h2 id="editeur" className="h2">Éditeur du service</h2>
          <dl className="col g8 small" style={{ margin: 0 }}>
            <div><dt className="strong">Service</dt><dd className="muted" style={{ margin: 0 }}>trame, logiciel de gestion pour centres de formation</dd></div>
            <div><dt className="strong">Raison sociale</dt><dd className="muted" style={{ margin: 0 }}>[RAISON SOCIALE] — [FORME JURIDIQUE] au capital de [MONTANT] €</dd></div>
            <div><dt className="strong">Siège</dt><dd className="muted" style={{ margin: 0 }}>[ADRESSE DU SIÈGE], 97400 Saint-Denis, La Réunion</dd></div>
            <div><dt className="strong">Immatriculation</dt><dd className="muted" style={{ margin: 0 }}>RCS de Saint-Denis [NUMÉRO] · SIRET [SIRET] · TVA intracommunautaire [NUMÉRO]</dd></div>
            <div><dt className="strong">Directeur de la publication</dt><dd className="muted" style={{ margin: 0 }}>[NOM DU DIRECTEUR DE LA PUBLICATION]</dd></div>
            <div><dt className="strong">Contact</dt><dd className="muted" style={{ margin: 0 }}><a href="mailto:contact@trame.re">contact@trame.re</a></dd></div>
          </dl>
        </section>

        <section className="card card-lg reveal" aria-labelledby="hebergement">
          <h2 id="hebergement" className="h2">Hébergement</h2>
          <p className="small muted">Application hébergée par [HÉBERGEUR APPLICATIF] ; base de données hébergée par [HÉBERGEUR DE DONNÉES] dans l'Union européenne. Adresses complètes : [ADRESSES DES HÉBERGEURS].</p>
        </section>

        <section className="card card-lg reveal" aria-labelledby="catalogues">
          <h2 id="catalogues" className="h2">Catalogues des centres de formation</h2>
          <p className="small muted">Les pages « /c/… » présentent l'offre d'un centre de formation client de trame. Le contenu (formations, tarifs, indicateurs de résultats, offres d'alternance) est publié sous la responsabilité de ce centre, dont les coordonnées figurent en bas de chaque page de son catalogue.</p>
        </section>

        <section id="donnees" className="card card-lg reveal" aria-labelledby="donnees-titre">
          <h2 id="donnees-titre" className="h2">Données personnelles</h2>
          <div className="col g10 small muted">
            <p><span className="strong" style={{ color: "var(--text)" }}>Responsables de traitement.</span> Pour une pré-inscription ou un parcours de formation, le responsable est le centre de formation concerné ; trame agit comme sous-traitant (article 28 du RGPD). Pour les comptes des centres clients et l'abonnement, le responsable est l'éditeur de trame.</p>
            <p><span className="strong" style={{ color: "var(--text)" }}>Finalités.</span> Étude des candidatures, gestion administrative et pédagogique des parcours, suivi de l'assiduité, contrats et financements, obligations de certification Qualiopi, facturation.</p>
            <p><span className="strong" style={{ color: "var(--text)" }}>Données sensibles.</span> Une éventuelle situation de handicap n'est communiquée qu'au référent handicap du centre, uniquement pour adapter le parcours.</p>
            <p><span className="strong" style={{ color: "var(--text)" }}>Durées de conservation.</span> Candidatures non retenues : 2 ans après le dernier contact. Dossiers de formation : durée légale applicable aux organismes de formation et aux contrats d'apprentissage.</p>
            <p><span className="strong" style={{ color: "var(--text)" }}>Vos droits.</span> Accès, rectification, effacement, limitation, opposition et portabilité : écrivez au centre concerné ou à <a href="mailto:contact@trame.re">contact@trame.re</a>. Vous pouvez saisir la CNIL (<a href="https://www.cnil.fr" rel="noopener" target="_blank">cnil.fr</a>).</p>
            <p><span className="strong" style={{ color: "var(--text)" }}>Assistant Boost.</span> Les suggestions de Boost sont produites par un modèle d'intelligence artificielle à partir des seules données de l'espace concerné ; aucune décision n'est prise sans validation humaine.</p>
          </div>
        </section>

        <section className="card card-lg reveal" aria-labelledby="cookies">
          <h2 id="cookies" className="h2">Cookies</h2>
          <p className="small muted">trame n'utilise que des cookies nécessaires au fonctionnement du service (session de connexion, préférence d'espace). Aucun cookie publicitaire ni de mesure d'audience tierce. Les visites des catalogues sont comptées de façon agrégée, sans identifiant personnel.</p>
        </section>

        <p className="small muted">Voir aussi la <Link href="/accessibilite">déclaration d'accessibilité</Link>.</p>
      </article>
    </SitePage>
  );
}
