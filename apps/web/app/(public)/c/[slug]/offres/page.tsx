import { depuis, initiales } from "@trame/core";
import { Badge, Empty } from "@trame/ui";
import { Briefcase, Search } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { COMMUNES_REUNION } from "@trame/core";
import { getCentre, listCatalogue, listOffers, trackPageView } from "@/lib/public/catalog";
import { CentrePage } from "@/lib/public/chrome";
import { AutoSubmitForm } from "@/lib/public/filters-form";
import { fromYmd, jourMoisAnnee } from "@/lib/public/time";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ q?: string; formation?: string; zone?: string; offre?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const centre = await getCentre(slug);
  return { title: centre ? `Offres d'alternance — ${centre.org.name}` : "Offres d'alternance" };
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const regionOf = (city: string | null | undefined) => COMMUNES_REUNION.find((c) => c.name === city)?.region ?? null;

export default async function OffresPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const sp = await searchParams;
  const centre = await getCentre(slug);
  if (!centre || centre.tenant.status === "suspendu") notFound();
  trackPageView(centre.org.id, `/c/${slug}/offres`, await headers());
  const base = `/c/${slug}/offres`;
  const [offers, formations] = await Promise.all([listOffers(centre.org.id), listCatalogue(centre.org.id)]);

  const q = (sp.q ?? "").trim();
  const filtered = offers.filter(({ o, c, f }) => {
    if (q && !norm([o.title, c.name, c.sector, o.city, f?.title].join(" ")).includes(norm(q))) return false;
    if (sp.formation && o.formationId !== sp.formation) return false;
    if (sp.zone && regionOf(o.city ?? c.city) !== sp.zone) return false;
    return true;
  });
  const cur = filtered.find((x) => x.o.id === sp.offre) ?? filtered[0] ?? null;
  const qs = (id: string) => { const p = new URLSearchParams(); if (q) p.set("q", q); if (sp.formation) p.set("formation", sp.formation); if (sp.zone) p.set("zone", sp.zone); p.set("offre", id); return `${base}?${p}`; };
  const contact = centre.tenant.email ? `mailto:${centre.tenant.email}?subject=${encodeURIComponent("Déposer une offre d'alternance")}` : centre.tenant.phone ? `tel:${centre.tenant.phone.replace(/\s/g, "")}` : null;

  return (
    <CentrePage centre={centre} active="alternance">
      <section style={{ background: "var(--bg)", borderBottom: "1px solid var(--line)" }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "40px 24px 28px", display: "flex", flexDirection: "column", gap: 18 }}>
          <div className="col g8" style={{ maxWidth: 720 }}>
            <span className="eyebrow">Entreprises partenaires</span>
            <h1 className="display" style={{ fontSize: "clamp(30px, 4vw, 44px)", lineHeight: 1.08, fontWeight: 600 }}>Les entreprises de l'île qui recrutent en alternance</h1>
            <p className="muted">Chaque offre est liée à une formation du centre. Pré-inscrivez-vous à la formation : l'équipe relations entreprises vous met en relation avec l'employeur.</p>
          </div>
          <AutoSubmitForm action={base} className="row g10 wrap" ariaLabel="Rechercher une offre">
            <div className="input-wrap" style={{ flex: "2 1 260px" }}>
              <Search className="i" aria-hidden="true" />
              <label htmlFor="oq" className="sr-only">Rechercher une offre</label>
              <input id="oq" name="q" type="search" className="input" defaultValue={q} placeholder="Poste, entreprise, mot-clé" />
            </div>
            <label className="sr-only" htmlFor="of">Formation</label>
            <select id="of" name="formation" className="select" style={{ flex: "1 1 200px" }} defaultValue={sp.formation ?? ""}>
              <option value="">Toutes les formations</option>
              {formations.filter((f) => f.kind !== "continue").map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
            </select>
            <label className="sr-only" htmlFor="oz">Zone</label>
            <select id="oz" name="zone" className="select" style={{ flex: "1 1 160px" }} defaultValue={sp.zone ?? ""}>
              <option value="">Toute l'île</option><option value="Nord">Nord</option><option value="Ouest">Ouest</option><option value="Sud">Sud</option><option value="Est">Est</option>
            </select>
            <button className="btn btn-primary" type="submit">Rechercher</button>
          </AutoSubmitForm>
        </div>
      </section>

      <div style={{ maxWidth: 1280, width: "100%", margin: "0 auto", padding: "24px 24px 56px", display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
        {filtered.length ? (
          <>
            <div style={{ flex: "1 1 380px", maxWidth: 480, display: "flex", flexDirection: "column", gap: 10 }}>
              <p className="small muted"><span className="strong" style={{ color: "var(--text)" }}>{filtered.length} offre{filtered.length > 1 ? "s" : ""}</span> ouvertes</p>
              {filtered.map(({ o, c, f }) => (
                <Link key={o.id} href={qs(o.id)} scroll={false} className="card card-tight" aria-current={cur?.o.id === o.id ? "true" : undefined}
                  style={{ color: "inherit", outline: cur?.o.id === o.id ? "2px solid var(--ink)" : "none", outlineOffset: -1 }}>
                  <div className="row g12" style={{ alignItems: "flex-start" }}>
                    <span className="avatar avatar-sq" aria-hidden="true">{initiales(c.name)}</span>
                    <div className="col g4 grow">
                      <span className="strong">{o.title}</span>
                      <span className="small muted">{c.name} · {o.city ?? c.city ?? "La Réunion"}</span>
                      <div className="row g6 wrap" style={{ marginTop: 4 }}>
                        {f ? <Badge tone="outline">{f.title}</Badge> : null}
                        {o.startDate ? <Badge>Début {jourMoisAnnee(fromYmd(o.startDate))}</Badge> : null}
                      </div>
                    </div>
                    <span className="xs faint">{depuis(o.createdAt)}</span>
                  </div>
                </Link>
              ))}
            </div>
            {cur ? (
              <article className="card" style={{ flex: "999 1 480px", minWidth: 0, position: "sticky", top: 16, gap: 18 }} aria-labelledby="offre-titre">
                <div className="row g12">
                  <span className="avatar avatar-lg avatar-sq" aria-hidden="true">{initiales(cur.c.name)}</span>
                  <div className="col g2"><h2 className="h2" id="offre-titre">{cur.o.title}</h2><span className="muted">{cur.c.name} · {cur.o.city ?? cur.c.city ?? "La Réunion"}</span></div>
                </div>
                <div className="grid cols-auto-s" style={{ gap: 10 }}>
                  <div className="card-sunk col g2"><span className="xs faint">Formation associée</span><span className="small strong">{cur.f?.title ?? "—"}</span></div>
                  <div className="card-sunk col g2"><span className="xs faint">Début du contrat</span><span className="small strong">{cur.o.startDate ? jourMoisAnnee(fromYmd(cur.o.startDate)) : "À définir"}</span></div>
                  <div className="card-sunk col g2"><span className="xs faint">Rythme</span><span className="small strong">{cur.f?.rhythm ?? "Selon la formation"}</span></div>
                  <div className="card-sunk col g2"><span className="xs faint">Rémunération</span><span className="small strong">Selon le barème de l'apprentissage</span></div>
                </div>
                <div className="col g8">
                  <h3 className="h3">L'entreprise</h3>
                  <p className="muted">{cur.c.name}{cur.c.sector ? `, secteur ${cur.c.sector.toLowerCase()}` : ""}, {cur.c.city ? `à ${cur.c.city}` : "à La Réunion"}.</p>
                </div>
                <div className="col g8">
                  <h3 className="h3">Le poste</h3>
                  <p className="muted">{cur.o.description ?? "Contactez le centre pour en savoir plus sur les missions."}</p>
                </div>
                <div className="row g10 wrap">
                  {cur.f ? <Link className="btn btn-primary btn-lg" href={`/c/${slug}/${cur.f.slug}/inscription`}>Candidater via la formation</Link> : null}
                  {cur.f ? <Link className="btn btn-lg" href={`/c/${slug}/${cur.f.slug}`}>Voir la formation</Link> : null}
                </div>
                <p className="xs faint">Déjà candidat(e) ? Signalez votre intérêt pour cette offre depuis votre <Link href={`/connexion?espace=${encodeURIComponent(slug)}&retour=${encodeURIComponent("/portail/candidat/offres")}`}>espace candidat</Link>.</p>
              </article>
            ) : null}
          </>
        ) : (
          <div style={{ flex: 1 }}><Empty icon={Briefcase} title="Aucune offre ne correspond" action={<Link className="btn btn-sm" href={base}>Voir toutes les offres</Link>}>De nouvelles offres arrivent chaque semaine : revenez bientôt ou pré-inscrivez-vous à une formation pour être accompagné(e).</Empty></div>
        )}
      </div>

      <section id="employeurs" style={{ background: "var(--bg)", borderTop: "1px solid var(--line)" }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "40px 24px", display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center", justifyContent: "space-between" }}>
          <div className="col g6" style={{ maxWidth: 620 }}>
            <span className="eyebrow">Employeurs</span>
            <h2 className="h2">Déposez une offre d'alternance</h2>
            <p className="muted">Nous présélectionnons les candidats, préparons le contrat d'apprentissage et le transmettons à votre OPCO. Vous signez en ligne et suivez votre apprenti depuis l'espace entreprise.</p>
          </div>
          <div className="row g8 wrap">
            {contact ? <a className="btn btn-primary btn-lg" href={contact}>Contacter le service entreprises</a> : null}
            <Link className="btn btn-lg" href={`/connexion?espace=${encodeURIComponent(slug)}&retour=${encodeURIComponent("/portail/entreprise")}`}>Espace entreprise</Link>
          </div>
        </div>
      </section>
    </CentrePage>
  );
}
