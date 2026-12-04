import type { Metadata } from "next";
import Link from "next/link";
import { SitePage } from "@/lib/public/chrome";

export const metadata: Metadata = { title: "Accessibilité" };

export default function AccessibilitePage() {
  return (
    <SitePage>
      <article className="page-w col" style={{ maxWidth: 820, paddingBlock: "clamp(40px, 7vw, 72px) 72px", gap: 20 }}>
        <header className="col g10 anim-rise-lg" style={{ marginBottom: 8 }}>
          <span className="eyebrow">Déclaration d'accessibilité</span>
          <h1 className="title-lg">Accessibilité</h1>
          <p className="muted">trame s'engage à rendre ses services accessibles à toutes et à tous, conformément à l'article 47 de la loi n° 2005-102 du 11 février 2005 et au référentiel général d'amélioration de l'accessibilité (RGAA 4.1).</p>
        </header>

        <section className="card card-lg reveal" aria-labelledby="etat">
          <h2 id="etat" className="h2">État de conformité</h2>
          <p className="small muted">Le site public, les catalogues des centres et les portails sont <span className="strong" style={{ color: "var(--text)" }}>partiellement conformes</span> au RGAA 4.1. Aucun audit externe n'a encore été réalisé : la date et le taux de conformité seront publiés ici à l'issue de l'audit prévu le [DATE DE L'AUDIT].</p>
        </section>

        <section className="card card-lg reveal" aria-labelledby="mesures">
          <h2 id="mesures" className="h2">Ce que nous faisons déjà</h2>
          <ul className="col g8 small muted" style={{ margin: 0, paddingLeft: 18 }}>
            <li>Navigation complète au clavier, avec un focus toujours visible.</li>
            <li>Contrastes de couleurs conformes au niveau AA ; l'information n'est jamais portée par la seule couleur.</li>
            <li>Formulaires étiquetés, erreurs annoncées et rattachées aux champs concernés.</li>
            <li>Animations désactivées lorsque le système demande de réduire les mouvements.</li>
            <li>Textes agrandissables jusqu'à 200 % sans perte de contenu.</li>
            <li>Code de connexion à 6 chiffres compatible avec le remplissage automatique et le collage.</li>
          </ul>
        </section>

        <section className="card card-lg reveal" aria-labelledby="limites">
          <h2 id="limites" className="h2">Contenus non accessibles connus</h2>
          <ul className="col g8 small muted" style={{ margin: 0, paddingLeft: 18 }}>
            <li>Certains documents PDF générés (programmes, attestations) ne sont pas encore balisés pour les lecteurs d'écran ; une version texte est disponible sur demande.</li>
            <li>Les pièces déposées par les candidats et les entreprises sont publiées telles quelles.</li>
          </ul>
        </section>

        <section className="card card-lg reveal" aria-labelledby="handicap">
          <h2 id="handicap" className="h2">Formation et situation de handicap</h2>
          <p className="small muted">Chaque centre de formation dispose d'un référent handicap, indiqué sur la fiche de chaque formation, dans la rubrique « Accessibilité ». Il étudie avec vous les adaptations possibles du parcours, des examens et du poste en entreprise.</p>
        </section>

        <section className="card card-lg reveal" aria-labelledby="contact">
          <h2 id="contact" className="h2">Signaler un problème</h2>
          <p className="small muted">Si vous ne parvenez pas à accéder à un contenu ou à un service, écrivez-nous à <a href="mailto:accessibilite@trame.re">accessibilite@trame.re</a> : nous vous proposerons une alternative accessible sous 5 jours ouvrés.</p>
          <p className="small muted">Sans réponse satisfaisante, vous pouvez saisir le Défenseur des droits (<a href="https://www.defenseurdesdroits.fr" rel="noopener" target="_blank">defenseurdesdroits.fr</a>) ou l'un de ses délégués à La Réunion.</p>
        </section>

        <p className="small muted">Voir aussi les <Link href="/mentions-legales">mentions légales</Link>.</p>
      </article>
    </SitePage>
  );
}
