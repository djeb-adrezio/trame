import { euros, FUNDINGS, initiales, pourcent } from "@trame/core";
import { Alert, Badge } from "@trame/ui";
import { Accessibility, Award, Calendar, Check, Clock, Download, Euro, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fundingLabel, getCentre, getFormationBySlug, kindModes, levelLong, listCatalogue, listOffers, trackPageView } from "@/lib/public/catalog";
import { CentrePage } from "@/lib/public/chrome";
import { PublicBoost } from "@/lib/public/public-boost";
import { SessionPicker, type PickerSession } from "@/lib/public/session-picker";
import { fromYmd, jourMoisAnnee } from "@/lib/public/time";

type Params = { params: Promise<{ slug: string; formation: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug, formation } = await params;
  const centre = await getCentre(slug);
  const f = centre ? await getFormationBySlug(centre.org.id, formation) : null;
  if (!centre || !f) return { title: "Formation introuvable" };
  return { title: `${f.title} — ${centre.org.name}`, description: `${f.title} à La Réunion : programme, prérequis, délais d'accès, tarifs, financements, résultats et prochaines sessions.` };
}

const cleanObjective = (s: string) => { const t = s.replace(/^Être capable de\s*:\s*/i, ""); return t.charAt(0).toUpperCase() + t.slice(1); };

export default async function FichePage({ params }: Params) {
  const { slug, formation: fslug } = await params;
  const centre = await getCentre(slug);
  if (!centre || centre.tenant.status === "suspendu") notFound();
  const f = await getFormationBySlug(centre.org.id, fslug);
  if (!f) notFound();
  trackPageView(centre.org.id, `/c/${slug}/${fslug}`, await headers());

  const base = `/c/${slug}`;
  const offers = await listOffers(centre.org.id, f.id);
  const others = (await listCatalogue(centre.org.id)).filter((x) => x.id !== f.id && x.domain === f.domain).slice(0, 2);
  const apprentissage = f.kind !== "continue";
  const continue_ = f.kind !== "apprentissage";
  const ind = f.indicators ?? {};
  const referent = centre.tenant.referents?.handicap;
  const shortTitle = f.title.length > 40 ? f.title.split(" ").slice(0, 3).join(" ") + "…" : f.title;

  const facts: Array<{ k: string; v: string; icon: typeof Clock }> = [
    { k: "Durée", v: [f.durationLabel, f.durationHours ? `${f.durationHours} h` : null].filter(Boolean).join(" · ") || "—", icon: Clock },
    { k: "Rythme", v: f.rhythm ?? "—", icon: Calendar },
    { k: f.cities.length > 1 ? "Sites" : "Site", v: f.cities.join(", ") || centre.tenant.city || "—", icon: MapPin },
    { k: apprentissage ? "Coût pour l'apprenti" : "Tarif", v: apprentissage ? "Gratuit, rémunéré" : f.priceCents ? `${euros(f.priceCents)} TTC` : f.priceLabel ?? "Nous consulter", icon: Euro },
    ...(f.certifier ? [{ k: "Certificateur", v: f.certifier, icon: Award }] : []),
  ];

  const sessions: PickerSession[] = f.sessions.map((s, i) => ({
    id: s.id,
    label: `${i === 0 ? "Prochaine rentrée" : "Rentrée"} ${jourMoisAnnee(fromYmd(s.startDate))}`,
    sub: `${s.city ?? centre.tenant.city ?? "La Réunion"} · jusqu'au ${jourMoisAnnee(fromYmd(s.endDate))}`,
    badge: s.placesLeft === 0 ? "Liste d'attente" : s.placesLeft <= 3 ? `Plus que ${s.placesLeft}` : `${s.placesLeft} places`,
    tone: s.placesLeft === 0 ? "roi" : s.placesLeft <= 3 ? "rouge" : "",
  }));

  const results: Array<[string, number | undefined, string]> = [
    ["Taux de réussite", ind.reussite, "à l'examen"],
    ["Satisfaction", ind.satisfaction, "apprenants en fin de parcours"],
    ["Insertion à 6 mois", ind.insertion, "emploi ou poursuite d'études"],
    ["Taux d'abandon", ind.abandon, "en cours de parcours"],
  ];
  const steps = [
    { t: "Pré-inscription en ligne", d: "10 minutes, depuis votre téléphone" },
    { t: "Étude de votre dossier", d: "Pièces justificatives et positionnement" },
    { t: "Entretien de motivation", d: "Sur site ou en visio" },
    { t: apprentissage ? "Admission & contrat" : "Admission & financement", d: apprentissage ? "Nous vous aidons à trouver votre entreprise" : "Nous montons le dossier de financement avec vous" },
  ];

  return (
    <CentrePage centre={centre} active="catalogue" cta={{ href: `${base}/${f.slug}/inscription`, label: "Me pré-inscrire" }}>
      <section style={{ background: "var(--bg)", borderBottom: "1px solid var(--line)" }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "28px 24px 36px", display: "flex", flexDirection: "column", gap: 18 }}>
          <nav className="row g6 small muted wrap" aria-label="Fil d'Ariane">
            <Link href={base}>Formations</Link><span aria-hidden="true">/</span>
            <Link href={`${base}?domaine=${encodeURIComponent(f.domain)}`}>{f.domain}</Link><span aria-hidden="true">/</span>
            <span style={{ color: "var(--text)" }} aria-current="page">{shortTitle}</span>
          </nav>
          <div className="row g6 wrap">
            {levelLong(f.level) ? <Badge tone="ink">{levelLong(f.level)}</Badge> : <Badge tone="ink">Formation courte</Badge>}
            {kindModes(f.kind).map((m) => <Badge key={m} tone="outline">{m}</Badge>)}
            {f.rncpCode ? <Badge tone="outline">Inscrit au RNCP · {f.rncpCode}</Badge> : null}
            {f.fundings.includes("cpf") ? <Badge tone="roi">Éligible CPF</Badge> : null}
          </div>
          <h1 className="display" style={{ fontSize: "clamp(30px, 4vw, 46px)", lineHeight: 1.08, fontWeight: 600, maxWidth: 880 }}>{f.title}</h1>
          {f.audience ? <p className="muted" style={{ fontSize: 16.5, maxWidth: 760 }}>Pour qui ? {f.audience}.</p> : null}
          <div className="grid cols-auto-s" style={{ maxWidth: 980, gap: 12 }}>
            {facts.map((x) => (
              <div key={x.k} className="card-sunk col g4">
                <span className="row g6 xs faint"><x.icon className="i i-sm" aria-hidden="true" />{x.k}</span>
                <span className="strong small">{x.v}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      <div style={{ maxWidth: 1280, width: "100%", margin: "0 auto", padding: "0 24px", position: "sticky", top: 0, zIndex: 2, background: "var(--bg-2)" }}>
        <nav className="tabs" aria-label="Sections de la fiche">
          <a className="tab" href="#objectifs">Objectifs</a>
          <a className="tab" href="#programme">Programme</a>
          <a className="tab" href="#admission">Admission</a>
          <a className="tab" href="#financement">Tarifs &amp; financements</a>
          <a className="tab" href="#resultats">Résultats</a>
          <a className="tab" href="#debouches">Débouchés</a>
          {offers.length ? <a className="tab" href="#offres">Offres d'alternance</a> : null}
        </nav>
      </div>

      <div style={{ maxWidth: 1280, width: "100%", margin: "0 auto", padding: "28px 24px 56px", display: "flex", flexWrap: "wrap-reverse", gap: 28, alignItems: "flex-start" }}>
        <main style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
          <section id="objectifs" className="card" style={{ scrollMarginTop: 56 }}>
            <h2 className="h2">Objectifs de la formation</h2>
            <p className="muted">À l'issue du parcours, vous serez capable de :</p>
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(min(280px, 100%), 1fr))" }}>
              {f.objectives.map((g) => (
                <li key={g} className="row g10" style={{ alignItems: "flex-start" }}>
                  <span className="ic-box ic-ink" style={{ width: 24, height: 24, borderRadius: 7 }}><Check className="i i-sm" aria-hidden="true" /></span>
                  <span>{cleanObjective(g)}</span>
                </li>
              ))}
            </ul>
          </section>

          <section id="programme" className="card" style={{ scrollMarginTop: 56 }}>
            <div className="card-h">
              <h2 className="h2">Programme par blocs de compétences</h2>
              <a className="btn btn-sm" href={`${base}/${f.slug}/programme`} target="_blank" rel="noopener"><Download className="i i-sm" aria-hidden="true" />Programme détaillé (PDF)</a>
            </div>
            <div className="col">
              {f.programme.map((b, i) => (
                <details key={b.title} className="list-item" style={{ display: "block" }} open={i === 0}>
                  <summary className="row between g12" style={{ cursor: "pointer" }}>
                    <span className="row g12"><span className="badge badge-outline num">B{i + 1}</span><span className="strong">{b.title}</span></span>
                    <span className="small faint">{b.hours ? `${b.hours} h` : "Bloc professionnel"}</span>
                  </summary>
                  {b.skills?.length ? (
                    <ul className="small muted" style={{ margin: "8px 0 0", paddingLeft: 74 }}>
                      {b.skills.map((s) => <li key={s}>{s}</li>)}
                    </ul>
                  ) : null}
                </details>
              ))}
            </div>
            <div className="card-sunk small muted">
              {f.methods ? <>Modalités pédagogiques : {f.methods} </> : null}
              {f.evaluationMethods ? <>Modalités d'évaluation : {f.evaluationMethods}</> : null}
            </div>
          </section>

          <section id="admission" className="card" style={{ scrollMarginTop: 56 }}>
            <h2 className="h2">Prérequis &amp; admission</h2>
            <div className="split">
              <div className="col g10">
                <span className="eyebrow">Prérequis</span>
                <p className="muted">{f.prerequisites ?? "Aucun prérequis."}</p>
                {f.audience ? <><span className="eyebrow">Public</span><p className="muted">{f.audience}</p></> : null}
              </div>
              <div className="col g10">
                <span className="eyebrow">Délais d'accès</span>
                <p className="muted">{f.accessDelay ?? "Nous consulter."} Réponse à votre candidature après l'entretien de motivation.</p>
              </div>
            </div>
            <div className="col g10">
              <span className="eyebrow">Les étapes de votre admission</span>
              <ol className="grid cols-auto-s" style={{ margin: 0, padding: 0, listStyle: "none", gap: 10 }}>
                {steps.map((s, i) => (
                  <li key={s.t} className="card-sunk col g6"><span className="avatar avatar-ink" style={{ width: 24, height: 24 }}>{i + 1}</span><span className="strong small">{s.t}</span><span className="xs muted">{s.d}</span></li>
                ))}
              </ol>
            </div>
            <Alert tone="roi" icon={Accessibility} title="Accessibilité et handicap">
              {f.accessibility ?? "Nos locaux sont accessibles aux personnes à mobilité réduite."}{" "}
              {referent ? <>Notre référent handicap, {referent}, étudie avec vous les aménagements du parcours et des épreuves.</> : null}
              {centre.tenant.email ? <> Contact : <a href={`mailto:${centre.tenant.email}`}>{centre.tenant.email}</a>.</> : null}
            </Alert>
          </section>

          <section id="financement" className="card" style={{ scrollMarginTop: 56 }}>
            <h2 className="h2">Tarifs &amp; financements</h2>
            <div className="grid cols-auto">
              {apprentissage ? (
                <div className="card-sunk col g8">
                  <Badge tone="ink" className="self-start">Apprentissage</Badge>
                  <span className="display" style={{ fontSize: 26, fontWeight: 600 }}>0 € pour vous</span>
                  <p className="small muted">Le coût est pris en charge par l'OPCO de votre employeur. Vous êtes salarié(e) et rémunéré(e) pendant toute la formation.</p>
                </div>
              ) : null}
              {continue_ ? (
                <div className="card-sunk col g8">
                  <Badge tone="outline" className="self-start">Formation continue</Badge>
                  <span className="display" style={{ fontSize: 26, fontWeight: 600 }}>{f.priceCents ? `${euros(f.priceCents)} TTC` : f.priceLabel ?? "Sur devis"}</span>
                  <p className="small muted">Finançable selon votre situation : {f.fundings.filter((x) => !["apprentissage", "opco"].includes(x)).map(fundingLabel).join(", ") || "plan de développement des compétences de votre employeur"}.</p>
                </div>
              ) : null}
              {apprentissage ? (
                <div className="card-sunk col g8">
                  <Badge tone="roi" className="self-start">Pour l'employeur</Badge>
                  <span className="display" style={{ fontSize: 26, fontWeight: 600 }}>Aide à l'embauche</span>
                  <p className="small muted">L'État aide au recrutement d'un apprenti selon les montants en vigueur. Notre équipe prépare le contrat et le dépôt auprès de l'OPCO.</p>
                </div>
              ) : null}
            </div>
            {f.priceLabel && apprentissage ? <p className="small muted">{f.priceLabel}.</p> : null}
            <div className="col g8">
              <span className="eyebrow">Financements possibles</span>
              <div className="row g6 wrap">{f.fundings.map((x) => <Badge key={x} tone="roi">{(FUNDINGS as Record<string, string>)[x] ?? fundingLabel(x)}</Badge>)}</div>
            </div>
          </section>

          <section id="resultats" className="card" style={{ scrollMarginTop: 56 }}>
            <div className="card-h">
              <h2 className="h2">Indicateurs de résultats</h2>
              <span className="xs faint">{ind.annee ? `Promotion ${ind.annee}` : "Première promotion en cours"}</span>
            </div>
            {results.some(([, v]) => v != null) ? (
              <div className="grid cols-auto-s">
                {results.filter(([, v]) => v != null).map(([k, v, s]) => (
                  <div key={k} className="kpi card-sunk"><span className="kpi-label">{k}</span><span className="kpi-value">{pourcent((v as number) / 100)}</span><span className="kpi-foot">{s}</span></div>
                ))}
              </div>
            ) : <p className="small muted">Les indicateurs seront publiés à l'issue de la première session.</p>}
            <p className="xs faint">Indicateurs publiés conformément au référentiel national qualité (Qualiopi, indicateur 2).</p>
          </section>

          <section id="debouches" className="card" style={{ scrollMarginTop: 56 }}>
            <h2 className="h2">Débouchés &amp; poursuite d'études</h2>
            <p className="muted">{f.outcomes ?? "Insertion professionnelle directe ou poursuite d'études."}</p>
            {others.length ? (
              <p className="small muted">Dans le même domaine : {others.map((o, i) => <span key={o.id}>{i ? ", " : ""}<Link href={`${base}/${o.slug}`}>{o.title}</Link></span>)}.</p>
            ) : null}
          </section>

          {offers.length ? (
            <section id="offres" className="card" style={{ scrollMarginTop: 56 }}>
              <div className="card-h">
                <h2 className="h2">Entreprises qui recrutent pour cette formation</h2>
                <Link className="btn btn-sm" href={`${base}/offres`}>Toutes les offres</Link>
              </div>
              <div className="grid cols-auto">
                {offers.slice(0, 6).map(({ o, c }) => (
                  <Link key={o.id} className="card-sunk col g6" href={`${base}/offres?offre=${o.id}`} style={{ color: "var(--text)" }}>
                    <span className="row g8"><span className="avatar avatar-sq" aria-hidden="true">{initiales(c.name)}</span><span className="strong small">{c.name}</span></span>
                    <span className="small">{o.title}</span>
                    <span className="row g6 xs faint"><MapPin className="i i-sm" aria-hidden="true" />{o.city ?? c.city ?? "La Réunion"}</span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}
        </main>

        <aside style={{ flex: "1 1 320px", maxWidth: 400, display: "flex", flexDirection: "column", gap: 16, position: "sticky", top: 56 }} aria-label="Sessions et inscription">
          <div className="card" style={{ boxShadow: "var(--sh-2)" }}>
            <h2 className="h3">Prochaines sessions</h2>
            <SessionPicker sessions={sessions} href={`${base}/${f.slug}/inscription`} />
            <a className="btn btn-block" href={`${base}/${f.slug}/programme`} target="_blank" rel="noopener"><Download className="i i-sm" aria-hidden="true" />Télécharger le programme</a>
            <p className="xs faint" style={{ textAlign: "center" }}>Pré-inscription gratuite et sans engagement.</p>
          </div>
          {centre.tenant.phone || centre.tenant.email ? (
            <div className="card card-tight row g12" style={{ flexDirection: "row", alignItems: "center" }}>
              <span className="ic-box ic-soft"><Phone className="i" aria-hidden="true" /></span>
              <div className="col g2 grow">
                <span className="strong small">Une question ?</span>
                <span className="xs muted">L'équipe d'admission vous répond du lundi au vendredi.</span>
              </div>
              <a className="btn btn-sm" href={centre.tenant.phone ? `tel:${centre.tenant.phone.replace(/\s/g, "")}` : `mailto:${centre.tenant.email}`}>{centre.tenant.phone ? "Appeler" : "Écrire"}</a>
            </div>
          ) : null}
          <PublicBoost
            slug={slug}
            formation={f.slug}
            layout="stack"
            title="Boost répond à vos questions"
            intro="Posez votre question sur cette formation : prérequis, rythme, financement…"
            chips={[apprentissage ? "Puis-je la suivre si je travaille déjà ?" : "Puis-je utiliser mon CPF ?", "Qui paie ma formation ?"]}
          />
        </aside>
      </div>
    </CentrePage>
  );
}
