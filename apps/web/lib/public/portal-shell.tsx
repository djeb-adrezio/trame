import "server-only";
import { initiales } from "@trame/core";
import { count, db, eq, member } from "@trame/db";
import { LogoMark, cn } from "@trame/ui";
import { ChevronsUpDown, Zap } from "lucide-react";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { brandVars, readableOn } from "@/lib/brand/shared";
import type { OrgContext } from "@/lib/session";
import { PortalNav, SignOutButton, type PortalKey } from "./portal-nav";

const ROLE_BADGE: Record<PortalKey, string> = { apprenant: "Apprenant", entreprise: "Entreprise", formateur: "Formateur", candidat: "Candidat" };

/**
 * Coquille des portails : barre latérale (maquette PortalSide) + zone de contenu.
 * `subtitle` : ligne sous le nom (« BTS NDRC · 1re année », « Maître d'apprentissage »…).
 */
export async function PortalShell({ portal, ctx, subtitle, counts, boostHref, children }: {
  portal: PortalKey; ctx: OrgContext; subtitle?: string; counts?: Record<string, number>; boostHref?: string; children: ReactNode;
}) {
  const [{ n }] = await db.select({ n: count() }).from(member).where(eq(member.userId, ctx.user.id));
  const multi = Number(n) > 1;
  // Identité de l'espace (Paramètres › Identité et personnalisation) : logo, logo carré, couleur.
  const logo = ctx.org.logo;
  const square = ctx.tenant.iconUrl ?? null;
  const color = ctx.tenant.brandColor;
  const vars = brandVars(color);
  const orgMark = square ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={square} alt="" width={28} height={28} style={{ width: 28, height: 28, objectFit: "contain", borderRadius: 6, flex: "none" }} />
  ) : (
    <span className="avatar avatar-ink avatar-sq" style={{ width: 28, height: 28, ...(color ? { background: color, color: readableOn(color) } : {}) }} aria-hidden="true">{initiales(ctx.org.name)}</span>
  );
  const homeLink = logo ? (
    <Link href={`/portail/${portal}`} aria-label={`${ctx.org.name} — accueil du portail`} className="tap" style={{ minWidth: 0, borderRadius: 8 }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logo} alt={ctx.org.name} className="brand-logo" style={{ height: 30, maxWidth: 140 }} />
    </Link>
  ) : (
    <Link className="logo tap" href={`/portail/${portal}`} aria-label="trame — accueil du portail" style={{ borderRadius: 8 }}>
      <LogoMark size={26} />
      <span className="logo-word" style={{ fontSize: 17 }}>trame</span>
    </Link>
  );
  return (
    <div className={cn("t-root shell ios ios-bg portal", vars["--brand"] && "centre-brand")} style={vars as CSSProperties}>
      {/* Téléphone : barre translucide collante avec le menu en pastilles défilantes */}
      <header className="glass-bar portal-mbar" aria-label="Navigation du portail">
        <div className="portal-mbar-in">
          {homeLink}
          <span className="badge badge-outline">{ROLE_BADGE[portal]}</span>
          <span className="grow" />
          {multi ? (
            <Link className="btn btn-ghost btn-icon btn-sm" href="/espaces" aria-label={`Changer d'espace (${ctx.org.name})`} title="Changer d'espace">
              <ChevronsUpDown className="i i-sm" aria-hidden="true" />
            </Link>
          ) : null}
          {boostHref ? (
            <Link className="btn btn-soft-mauve btn-icon btn-sm" href={boostHref} aria-label="Boost, votre assistant IA" title="Boost">
              <Zap className="i i-sm" aria-hidden="true" />
            </Link>
          ) : null}
          <span className="avatar" title={`${ctx.user.name}${subtitle ? ` · ${subtitle}` : ""}`} aria-hidden="true">{initiales(ctx.user.name)}</span>
          <SignOutButton />
        </div>
        <PortalNav portal={portal} counts={counts} variant="bar" />
      </header>
      <aside className="side md:sticky md:top-0 md:h-screen md:overflow-y-auto" aria-label="Navigation du portail">
        <div className="row between g8" style={{ padding: "0 6px 10px" }}>
          {logo ? (
            <Link href={`/portail/${portal}`} aria-label={`${ctx.org.name} — accueil du portail`} style={{ minWidth: 0 }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logo} alt={ctx.org.name} className="brand-logo" style={{ height: 34, maxWidth: 150 }} />
            </Link>
          ) : (
            <Link className="logo" href={`/portail/${portal}`} aria-label="trame — accueil du portail">
              <LogoMark size={28} />
              <span className="logo-word" style={{ fontSize: 18 }}>trame</span>
            </Link>
          )}
          <span className="badge badge-outline">{ROLE_BADGE[portal]}</span>
        </div>
        {multi ? (
          <Link className="card card-tight row g10 tap" href="/espaces" style={{ padding: 10, color: "var(--text)", flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
            {orgMark}
            <span className="col grow" style={{ lineHeight: 1.2, minWidth: 0 }}><span className="strong small truncate">{ctx.org.name}</span><span className="xs faint">Changer d'espace</span></span>
            <ChevronsUpDown className="i i-sm" aria-hidden="true" />
          </Link>
        ) : (
          <div className="card card-tight row g10" style={{ padding: 10, flexDirection: "row", alignItems: "center", marginBottom: 6 }}>
            {orgMark}
            <span className="col grow" style={{ lineHeight: 1.2, minWidth: 0 }}><span className="strong small truncate">{ctx.org.name}</span><span className="xs faint">Votre centre de formation</span></span>
          </div>
        )}
        <PortalNav portal={portal} counts={counts} />
        <div style={{ marginTop: "auto", display: "flex", flexDirection: "column", gap: 8, paddingTop: 16 }}>
          {boostHref ? (
            <Link className="boost tap" href={boostHref} style={{ padding: 12, flexDirection: "row", alignItems: "center", gap: 10, color: "var(--mauve-2)" }}>
              <span className="boost-mark"><Zap className="i" aria-hidden="true" /></span>
              <span className="col" style={{ lineHeight: 1.25 }}><span className="strong small">Boost</span><span className="xs">Votre assistant IA</span></span>
            </Link>
          ) : null}
          <div className="row g10" style={{ padding: "8px 6px" }}>
            <span className="avatar" aria-hidden="true">{initiales(ctx.user.name)}</span>
            <span className="col grow" style={{ lineHeight: 1.25, minWidth: 0 }}>
              <span className="strong small truncate">{ctx.user.name}</span>
              <span className="xs faint truncate">{subtitle ?? ctx.user.email}</span>
            </span>
            <SignOutButton />
          </div>
        </div>
      </aside>
      <div className="main">
        <main className="content" id="contenu">{children}</main>
      </div>
    </div>
  );
}
