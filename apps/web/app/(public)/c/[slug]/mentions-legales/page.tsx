import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { safeHttpUrl } from "@/lib/brand/shared";
import { getCentre } from "@/lib/public/catalog";
import { CentrePage, centreAddress, centreSocials } from "@/lib/public/chrome";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const centre = await getCentre(slug);
  return { title: centre ? `Mentions légales — ${centre.org.name}` : "Mentions légales" };
}

/** Mentions légales du catalogue public d'un centre (saisies dans Paramètres › Identité et personnalisation). */
export default async function CentreMentionsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const centre = await getCentre(slug);
  if (!centre) notFound();
  const t = centre.tenant;
  const website = safeHttpUrl(t.website);
  const socials = centreSocials(centre);
  const rows: Array<[string, ReactNode]> = [
    ["Nom", centre.org.name],
    ...(t.legalName && t.legalName !== centre.org.name ? [["Raison sociale", t.legalName] as [string, ReactNode]] : []),
    ["Adresse", centreAddress(centre) || "La Réunion"],
    ...(t.phone ? [["Téléphone", <a key="tel" href={`tel:${t.phone.replace(/\s/g, "")}`}>{t.phone}</a>] as [string, ReactNode]] : []),
    ...(t.email ? [["E-mail", <a key="mail" href={`mailto:${t.email}`}>{t.email}</a>] as [string, ReactNode]] : []),
    ...(website ? [["Site web", <a key="web" href={website} target="_blank" rel="noopener noreferrer">{website}</a>] as [string, ReactNode]] : []),
    ...(t.siret ? [["SIRET", t.siret] as [string, ReactNode]] : []),
    ...(t.nda ? [["Déclaration d'activité", `n° ${t.nda} (cet enregistrement ne vaut pas agrément de l'État)`] as [string, ReactNode]] : []),
    ...(t.uai && t.type !== "of" ? [["Code UAI", t.uai] as [string, ReactNode]] : []),
  ];
  return (
    <CentrePage centre={centre}>
      <article className="page-w col" style={{ maxWidth: 820, paddingBlock: "clamp(40px, 7vw, 72px) 72px", gap: 20 }}>
        <header className="col g10 anim-rise-lg" style={{ marginBottom: 8 }}>
          <span className="eyebrow">Informations légales</span>
          <h1 className="title-lg">Mentions légales</h1>
        </header>
        <section className="card card-lg reveal" aria-labelledby="editeur">
          <h2 id="editeur" className="h2">Éditeur du catalogue</h2>
          <dl className="col g8 small" style={{ margin: 0 }}>
            {rows.map(([k, v]) => (
              <div key={k}><dt className="strong">{k}</dt><dd className="muted" style={{ margin: 0 }}>{v}</dd></div>
            ))}
          </dl>
          {socials.length ? (
            <div className="row g6 wrap" aria-label="Réseaux sociaux">
              {socials.map((x) => <a key={x.label} className="chip" href={x.url} target="_blank" rel="noopener noreferrer">{x.label}</a>)}
            </div>
          ) : null}
        </section>
        {t.legalNotice?.trim() ? (
          <section className="card card-lg reveal" aria-labelledby="mentions">
            <h2 id="mentions" className="h2">Mentions</h2>
            <p className="small muted" style={{ whiteSpace: "pre-line" }}>{t.legalNotice.trim()}</p>
          </section>
        ) : null}
        <section className="card card-lg reveal" aria-labelledby="plateforme">
          <h2 id="plateforme" className="h2">Hébergement et données personnelles</h2>
          <p className="small muted">
            Ce catalogue est publié par {centre.org.name} sur la plateforme trame, qui en assure l'hébergement. Les conditions d'hébergement et le traitement des données personnelles sont décrits dans les{" "}
            <Link href="/mentions-legales">mentions légales de trame</Link>.
          </p>
        </section>
      </article>
    </CentrePage>
  );
}
