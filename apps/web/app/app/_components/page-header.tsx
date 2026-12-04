import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

/**
 * En-tête de page commun du back-office (/app) : fil d'Ariane, titre, sous-titre, actions.
 * Partagé avec les modules pédagogie et qualité.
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
      {breadcrumb && breadcrumb.length > 0 ? (
        <nav aria-label="Fil d'Ariane" className="row g4 wrap small faint">
          {breadcrumb.map((b, i) => (
            <span key={`${b.label}-${i}`} className="row g4">
              {i > 0 ? <ChevronRight className="i i-sm" aria-hidden="true" /> : null}
              {b.href ? (
                <Link href={b.href} className="faint hover:text-text">{b.label}</Link>
              ) : (
                <span aria-current={i === breadcrumb.length - 1 ? "page" : undefined} className="muted">{b.label}</span>
              )}
            </span>
          ))}
        </nav>
      ) : null}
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
