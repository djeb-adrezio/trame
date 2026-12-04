import { StickyBar } from "@trame/ui/app-motion";
import type { ReactNode } from "react";
import { Crumbs } from "./nav-context";

/**
 * En-tête de page commun du back-office (/app) : fil d'Ariane, gros titre, sous-titre, actions.
 * Partagé avec les modules pédagogie et qualité. Le fil d'Ariane commence par la section
 * du menu (étape de la trame) et ses liens vers une liste en conservent les filtres.
 *
 * Façon iOS : la barre « titre + actions » se colle sous la barre du haut au défilement,
 * devient translucide et réduit le titre (voir .page-bar dans motion-app.css). Les éléments
 * sont rendus à plat dans le contenu de la page pour que la barre reste collée sur toute sa hauteur.
 */
export function PageHeader(props: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  breadcrumb?: { label: string; href?: string }[];
  /** Sur-titre (date, contexte) affiché au-dessus du titre, à la place du fil d'Ariane. */
  eyebrow?: ReactNode;
}) {
  const { title, subtitle, actions, breadcrumb, eyebrow } = props;
  return (
    <>
      {eyebrow ? <span className="eyebrow page-crumbs">{eyebrow}</span> : breadcrumb && breadcrumb.length > 0 ? <div className="page-crumbs"><Crumbs items={breadcrumb} /></div> : null}
      <StickyBar>
        <header className="page-h items-center">
          <h1 className="h1 min-w-0">{title}</h1>
          {actions ? <div className="row g8 wrap">{actions}</div> : null}
        </header>
      </StickyBar>
      {subtitle ? <p className="muted page-sub">{subtitle}</p> : null}
    </>
  );
}
