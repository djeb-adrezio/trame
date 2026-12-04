import type { ReactNode } from "react";
import { Crumbs } from "./nav-context";

/**
 * En-tête de page commun du back-office (/app) : fil d'Ariane, titre, sous-titre, actions.
 * Partagé avec les modules pédagogie et qualité. Le fil d'Ariane commence par la section
 * du menu (étape de la trame) et ses liens vers une liste en conservent les filtres.
 */
export function PageHeader(props: {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  breadcrumb?: { label: string; href?: string }[];
}) {
  const { title, subtitle, actions, breadcrumb } = props;
  return (
    <header className="col g8">
      {breadcrumb && breadcrumb.length > 0 ? <Crumbs items={breadcrumb} /> : null}
      <div className="page-h">
        <div className="col g4" style={{ minWidth: 0 }}>
          <h1 className="h1">{title}</h1>
          {subtitle ? <p className="muted">{subtitle}</p> : null}
        </div>
        {actions ? <div className="row g8 wrap">{actions}</div> : null}
      </div>
    </header>
  );
}
