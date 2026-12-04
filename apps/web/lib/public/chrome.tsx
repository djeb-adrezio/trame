import { initiales } from "@trame/core";
import { Logo, LogoMark, cn } from "@trame/ui";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { SOCIALS, brandVars, readableOn, safeHttpUrl } from "@/lib/brand/shared";
import { centreKind, type Centre } from "./catalog";

const container = { maxWidth: 1280, margin: "0 auto", padding: "0 24px", width: "100%" } as const;

/* ------------------------------------------------------------------ *
 * En-tête et pied de page du site trame (accueil, tarifs, pages légales)
 * ------------------------------------------------------------------ */
export function SiteHeader({ active }: { active?: "tarifs" | "accueil" }) {
  return (
    <header style={{ background: "color-mix(in srgb, var(--bg) 88%, transparent)", borderBottom: "1px solid var(--line)", position: "sticky", top: 0, zIndex: 20, backdropFilter: "saturate(1.4) blur(10px)" }}>
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 btn">Aller au contenu</a>
      <div style={{ ...container, minHeight: 64, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "10px 28px" }}>
        <Link href="/" aria-label="trame — accueil"><Logo /></Link>
        <nav className="row g4 wrap" aria-label="Navigation principale" style={{ flex: "1 1 auto" }}>
          <Link className="nav-item" href="/#fonctionnalites">Fonctionnalités</Link>
          <Link className="nav-item" href="/#le-fil">Le Fil</Link>
          <Link className={cn("nav-item", active === "tarifs" && "on")} href="/tarifs" aria-current={active === "tarifs" ? "page" : undefined}>Tarifs</Link>
          <Link className="nav-item" href="/c/lekol-pro">Catalogue de démo</Link>
        </nav>
        <div className="row g8">
          <Link className="btn btn-ghost" href="/connexion">Se connecter</Link>
          <Link className="btn btn-primary" href="/essai">Essai gratuit</Link>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer style={{ background: "var(--bg)", borderTop: "1px solid var(--line)" }}>
      <div style={{ ...container, padding: "40px 24px", display: "grid", gap: 28, gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))" }}>
        <div className="col g10">
          <Logo />
          <p className="small muted" style={{ maxWidth: 280 }}>Le fil conducteur de votre centre de formation. Conçu à La Réunion pour les CFA et les organismes de formation de l'île.</p>
        </div>
        <div className="col g6 small">
          <span className="eyebrow">Produit</span>
          <Link href="/#fonctionnalites">Fonctionnalités</Link>
          <Link href="/tarifs">Tarifs</Link>
          <Link href="/essai">Essai gratuit de 14 jours</Link>
          <Link href="/c/lekol-pro">Catalogue de démonstration</Link>
        </div>
        <div className="col g6 small">
          <span className="eyebrow">Accès</span>
          <Link href="/connexion">Se connecter</Link>
          <Link href="/espaces">Choisir un espace</Link>
          <Link href="/mot-de-passe-oublie">Accès oublié</Link>
        </div>
        <div className="col g6 small">
          <span className="eyebrow">Informations</span>
          <Link href="/mentions-legales">Mentions légales</Link>
          <Link href="/accessibilite">Accessibilité</Link>
          <a href="mailto:contact@trame.re">contact@trame.re</a>
        </div>
      </div>
      <div style={{ ...container, padding: "14px 24px 28px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }} className="xs faint">
        <span>© {new Date().getFullYear()} trame · Saint-Denis, La Réunion</span>
        <span>Heure de La Réunion (UTC+4) · Données hébergées en Europe</span>
      </div>
    </footer>
  );
}

/** Page simple du site (mentions légales, accessibilité…). */
export function SitePage({ children }: { children: ReactNode }) {
  return (
    <div className="t-root" style={{ minHeight: "100vh", background: "var(--bg-2)", display: "flex", flexDirection: "column" }}>
      <SiteHeader />
      <main id="contenu" style={{ flex: 1 }}>{children}</main>
      <SiteFooter />
    </div>
  );
}

/* ------------------------------------------------------------------ *
 * En-tête et pied de page du catalogue d'un centre (marque blanche)
 * ------------------------------------------------------------------ */

/** Logo du centre (image envoyée dans les paramètres) ou, à défaut, ses initiales sur la couleur de marque. */
export function CentreMark({ centre, size = 34 }: { centre: Centre; size?: number }) {
  if (centre.org.logo) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={centre.org.logo} alt="" className="brand-logo" style={{ height: size + 6, maxWidth: size * 5.5 }} />;
  }
  const color = centre.tenant.brandColor;
  return (
    <span className="avatar avatar-ink avatar-sq" style={{ width: size, height: size, ...(color ? { background: color, color: readableOn(color) } : {}) }} aria-hidden="true">
      {initiales(centre.org.name)}
    </span>
  );
}

/** Adresse postale du centre (la commune n'est pas répétée si l'adresse la contient déjà). */
export function centreAddress(centre: Centre): string {
  const t = centre.tenant;
  const hq = centre.sites.find((s) => s.isHeadquarters) ?? centre.sites[0];
  const street = t.address ?? hq?.address ?? "";
  const city = t.city ?? hq?.city ?? "";
  return street && city && street.toLowerCase().includes(city.toLowerCase()) ? street : [street, city].filter(Boolean).join(" — ");
}

/** Réseaux sociaux renseignés (liens http(s) uniquement). */
export function centreSocials(centre: Centre): Array<{ label: string; url: string }> {
  const s = centre.tenant.socials ?? {};
  return SOCIALS.flatMap((x) => {
    const url = safeHttpUrl(s[x.key]);
    return url ? [{ label: x.label, url }] : [];
  });
}

export function CentreHeader({ centre, active, cta }: { centre: Centre; active?: "catalogue" | "alternance"; cta?: { href: string; label: string } }) {
  const slug = centre.org.slug;
  const contact = centre.tenant.email ? `mailto:${centre.tenant.email}` : centre.tenant.phone ? `tel:${centre.tenant.phone.replace(/\s/g, "")}` : null;
  return (
    <header style={{ background: "var(--bg)", borderBottom: "1px solid var(--line)", width: "100%" }}>
      <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 btn">Aller au contenu</a>
      {centre.tenant.brandColor ? <div className="brand-bar" style={{ height: 3 }} aria-hidden="true" /> : null}
      <div style={{ ...container, minHeight: 72, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "12px 28px", paddingTop: 10, paddingBottom: 10 }}>
        <Link href={`/c/${slug}`} className="row g10" style={{ color: "var(--text)" }} aria-label={`${centre.org.name} — accueil du catalogue`}>
          <CentreMark centre={centre} />
          <span className="col" style={{ lineHeight: 1.15 }}><span className="strong" style={{ fontSize: 15 }}>{centre.org.name}</span><span className="xs faint">{centreKind(centre.tenant.type)}</span></span>
        </Link>
        <nav className="row g4 wrap" aria-label="Navigation du catalogue" style={{ flex: "1 1 auto" }}>
          <Link className={cn("nav-item", active === "catalogue" && "on")} href={`/c/${slug}`} aria-current={active === "catalogue" ? "page" : undefined}>Formations</Link>
          <Link className={cn("nav-item", active === "alternance" && "on")} href={`/c/${slug}/offres`} aria-current={active === "alternance" ? "page" : undefined}>Offres d'alternance</Link>
          <Link className="nav-item" href={`/c/${slug}/offres#employeurs`}>Entreprises</Link>
          {contact ? <a className="nav-item" href={contact}>Nous contacter</a> : null}
        </nav>
        <div className="row g8">
          <Link className="btn btn-ghost" href={`/connexion?espace=${encodeURIComponent(slug)}`}>Se connecter</Link>
          <Link className="btn btn-primary" href={cta?.href ?? `/c/${slug}#formations`}>{cta?.label ?? "Me pré-inscrire"}</Link>
        </div>
      </div>
    </header>
  );
}

const FOOTER_NOTICE_MAX = 280;

export function CentreFooter({ centre }: { centre: Centre }) {
  const t = centre.tenant;
  const slug = centre.org.slug;
  const address = centreAddress(centre);
  const website = safeHttpUrl(t.website);
  const socials = centreSocials(centre);
  const notice = t.legalNotice?.trim() ?? "";
  const longNotice = notice.length > FOOTER_NOTICE_MAX;
  const legal = t.legalName && t.legalName !== centre.org.name ? t.legalName : null;
  return (
    <footer style={{ background: "var(--bg)", borderTop: "1px solid var(--line)" }}>
      <div style={{ ...container, padding: "36px 24px", display: "grid", gap: 28, gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))" }}>
        <div className="col g8">
          <div className="row g10">
            <CentreMark centre={centre} size={30} />
            <span className="col" style={{ lineHeight: 1.2 }}><span className="strong">{centre.org.name}</span>{legal ? <span className="xs faint">{legal}</span> : null}</span>
          </div>
          <p className="small muted">
            {address || "La Réunion"}
            {t.phone || t.email ? <br /> : null}
            {t.phone ? <a href={`tel:${t.phone.replace(/\s/g, "")}`}>{t.phone}</a> : null}
            {t.phone && t.email ? " · " : null}
            {t.email ? <a href={`mailto:${t.email}`}>{t.email}</a> : null}
            {website ? <><br /><a href={website} target="_blank" rel="noopener noreferrer">{website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</a></> : null}
          </p>
          {centre.sites.length > 1 ? <p className="xs faint">Sites : {centre.sites.map((s) => s.city).join(", ")}</p> : null}
          {socials.length ? (
            <div className="row g6 wrap" aria-label="Réseaux sociaux">
              {socials.map((x) => <a key={x.label} className="chip" href={x.url} target="_blank" rel="noopener noreferrer">{x.label}</a>)}
            </div>
          ) : null}
        </div>
        <div className="col g6 small">
          <span className="eyebrow">Accessibilité</span>
          <p className="muted">
            {t.referents?.handicap ? <>Référent handicap : {t.referents.handicap}. </> : null}
            Nous adaptons les parcours et les épreuves à chaque situation de handicap.
          </p>
        </div>
        <div className="col g6 small">
          <span className="eyebrow">Informations légales</span>
          <Link href={`/c/${slug}/mentions-legales`}>Mentions légales</Link>
          <Link href="/accessibilite">Déclaration d'accessibilité</Link>
          {t.siret ? <span className="muted">SIRET {t.siret}</span> : null}
          {t.nda ? <span className="muted">Déclaration d'activité n° {t.nda}</span> : null}
          {t.uai && t.type !== "of" ? <span className="muted">UAI {t.uai}</span> : null}
        </div>
        <div className="col g6 small">
          <span className="eyebrow">Qualité</span>
          <p className="muted">
            {t.qualiopiExpiresAt
              ? "Organisme certifié Qualiopi au titre des actions de formation" + (t.type !== "of" ? " et des actions de formation par apprentissage." : ".")
              : "Démarche de certification Qualiopi en cours."}
          </p>
        </div>
      </div>
      {notice ? (
        <div style={{ ...container, padding: "0 24px 8px" }}>
          <p className="xs faint" style={{ whiteSpace: "pre-line", maxWidth: 900 }}>
            {longNotice ? `${notice.slice(0, FOOTER_NOTICE_MAX).replace(/\s+\S*$/, "")}… ` : notice}
            {longNotice ? <Link href={`/c/${slug}/mentions-legales`}>Lire les mentions légales</Link> : null}
          </p>
        </div>
      ) : null}
      <div style={{ ...container, padding: "14px 24px 28px", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }} className="xs faint">
        <span>© {new Date().getFullYear()} {t.legalName || centre.org.name}</span>
        <Link href="/" className="row g6" style={{ color: "var(--text-4)" }}>propulsé par <LogoMark size={14} /><span className="strong" style={{ color: "var(--text-2)" }}>trame</span></Link>
      </div>
    </footer>
  );
}

/** Coquille d'une page du catalogue public (couleur de marque appliquée aux boutons et aux filtres). */
export function CentrePage({ centre, active, cta, children }: { centre: Centre; active?: "catalogue" | "alternance"; cta?: { href: string; label: string }; children: ReactNode }) {
  const vars = brandVars(centre.tenant.brandColor);
  return (
    <div className={cn("t-root", vars["--brand"] && "centre-brand")} style={{ minHeight: "100vh", background: "var(--bg-2)", display: "flex", flexDirection: "column", ...vars } as CSSProperties}>
      <CentreHeader centre={centre} active={active} cta={cta} />
      <div id="contenu" style={{ flex: 1, display: "flex", flexDirection: "column" }}>{children}</div>
      <CentreFooter centre={centre} />
    </div>
  );
}
