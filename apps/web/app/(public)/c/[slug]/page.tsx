import { pourcent } from "@trame/core";
import { Badge, Empty, cn } from "@trame/ui";
import { ChevronLeft, ChevronRight, Search, ShieldCheck, X, GraduationCap } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  aggregateIndicators, fundingLabel, getCentre, kindModes, levelLabel, listCatalogue, trackPageView, type CatalogueItem,
} from "@/lib/public/catalog";
import { absoluteUrl } from "@/lib/brand/assets";
import { DEFAULT_CATALOG_TITLE } from "@/lib/brand/shared";
import { CentrePage } from "@/lib/public/chrome";
import { AutoSubmitForm } from "@/lib/public/filters-form";
import { PublicBoost } from "@/lib/public/public-boost";
import { jourMoisAnnee, fromYmd, reunionYmd, addDays } from "@/lib/public/time";

type SP = Record<string, string | string[] | undefined>;
const PER_PAGE = 9;

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const centre = await getCentre(slug);
  if (!centre) return { title: "Catalogue introuvable" };
  const description = centre.tenant.tagline ?? centre.tenant.catalogIntro?.slice(0, 160) ?? `Catalogue des formations de ${centre.org.name} à La Réunion : alternance, formation continue, financements et pré-inscription en ligne.`;
  const banner = absoluteUrl(centre.tenant.bannerUrl);
  return {
    title: `Formations — ${centre.org.name}`,
    description,
    openGraph: { title: `Formations — ${centre.org.name}`, description, ...(banner ? { images: [banner] } : {}) },
  };
}

const arr = (v: string | string[] | undefined): string[] => (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean);
const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? v[0] ?? "" : v ?? "");
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function pitchOf(f: CatalogueItem): string {
  const blocks = f.programme.map((b) => b.title).filter(Boolean);
  if (!blocks.length) return f.subtitle ?? "";
  const lc = blocks.slice(0, 3).map((b, i) => (i === 0 ? b : b.charAt(0).toLowerCase() + b.slice(1)));
  const txt = lc.length > 1 ? `${lc.slice(0, -1).join(", ")} et ${lc[lc.length - 1]}` : lc[0]!;
  return `${txt}.`;
}

function seatsBadge(f: CatalogueItem) {
  if (!f.next) return <Badge tone="outline">{f.kind === "continue" ? "Prochaines dates à venir" : "Rentrée à venir"}</Badge>;
  const n = f.next.placesLeft;
  if (n === 0) return <Badge tone="roi">Liste d'attente</Badge>;
  if (n <= 3) return <Badge tone="rouge">Plus que {n} place{n > 1 ? "s" : ""}</Badge>;
  return <Badge>{n} places</Badge>;
}

export default async function CataloguePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<SP> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const centre = await getCentre(slug);
  if (!centre) notFound();
  if (centre.tenant.status === "suspendu") {
    return (
      <CentrePage centre={centre}>
        <div style={{ maxWidth: 720, margin: "64px auto", padding: "0 24px", width: "100%" }}>
          <Empty icon={GraduationCap} title="Catalogue momentanément indisponible">Le catalogue de {centre.org.name} n'est pas accessible pour le moment. Contactez directement le centre pour toute question.</Empty>
        </div>
      </CentrePage>
    );
  }
  trackPageView(centre.org.id, `/c/${slug}`, await headers(), one(sp.utm_source) || null);

  const all = await listCatalogue(centre.org.id);
  const base = `/c/${slug}`;

  // Filtres
  const q = one(sp.q).trim();
  const fDomaine = arr(sp.domaine);
  const fNiveau = arr(sp.niveau);
  const fModalite = arr(sp.modalite);
  const fFinancement = arr(sp.financement);
  const fSite = arr(sp.site);
  const debut = one(sp.debut);
  const tri = one(sp.tri) || "prochaine";
  const page = Math.max(1, parseInt(one(sp.page) || "1", 10) || 1);

  const today = reunionYmd();
  const in3m = reunionYmd(addDays(new Date(), 92));
  const matches = (f: CatalogueItem) => {
    if (q) {
      const hay = norm([f.title, f.subtitle, f.domain, f.rncpCode, f.certifier, f.programme.map((b) => b.title).join(" ")].join(" "));
      if (!norm(q).split(/\s+/).every((w) => hay.includes(w))) return false;
    }
    if (fDomaine.length && !fDomaine.includes(f.domain)) return false;
    if (fNiveau.length && !fNiveau.includes(f.level ? String(f.level) : "aucun")) return false;
    if (fModalite.length) {
      const modes = [f.kind !== "continue" ? "alternance" : null, f.kind !== "apprentissage" ? "continue" : null];
      if (!fModalite.some((m) => modes.includes(m))) return false;
    }
    if (fFinancement.length && !fFinancement.some((x) => f.fundings.includes(x))) return false;
    if (fSite.length && !fSite.some((c) => f.cities.includes(c))) return false;
    if (debut === "3m" && !f.sessions.some((s) => s.startDate >= today && s.startDate <= in3m)) return false;
    if (debut === "septembre" && !f.sessions.some((s) => s.startDate.slice(5, 7) === "09")) return false;
    return true;
  };
  const filtered = all.filter(matches).sort((a, b) => {
    if (tri === "titre") return a.title.localeCompare(b.title, "fr");
    if (tri === "duree") return (a.durationHours ?? 0) - (b.durationHours ?? 0);
    return (a.next?.startDate ?? "9999").localeCompare(b.next?.startDate ?? "9999");
  });
  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const current = Math.min(page, pages);
  const shown = filtered.slice((current - 1) * PER_PAGE, current * PER_PAGE);

  // Facettes (sur tout le catalogue)
  const facet = (values: string[]) => {
    const m = new Map<string, number>();
    for (const v of values) m.set(v, (m.get(v) ?? 0) + 1);
    return m;
  };
  const domaines = facet(all.map((f) => f.domain));
  const niveaux = facet(all.map((f) => (f.level ? String(f.level) : "aucun")));
  const modalites = facet(all.flatMap((f) => [f.kind !== "continue" ? "alternance" : null, f.kind !== "apprentissage" ? "continue" : null].filter(Boolean) as string[]));
  const financements = facet(all.flatMap((f) => f.fundings));
  const sites = facet(all.flatMap((f) => f.cities));
  const groups: Array<{ key: string; title: string; values: Map<string, number>; selected: string[]; label: (v: string) => string }> = [
    { key: "domaine", title: "Domaine", values: domaines, selected: fDomaine, label: (v) => v },
    { key: "niveau", title: "Niveau visé", values: niveaux, selected: fNiveau, label: (v) => (v === "aucun" ? "Sans niveau (certifiante courte)" : `Niveau ${v}`) },
    { key: "modalite", title: "Modalité", values: modalites, selected: fModalite, label: (v) => (v === "alternance" ? "Alternance" : "Formation continue") },
    { key: "financement", title: "Financement", values: financements, selected: fFinancement, label: fundingLabel },
    { key: "site", title: "Site", values: sites, selected: fSite, label: (v) => v },
  ];

  // URL helpers
  const current_qs = new URLSearchParams();
  for (const [k, v] of Object.entries(sp)) for (const x of arr(v)) if (k !== "page" && k !== "utm_source") current_qs.append(k, x);
  const hrefWith = (mut: (p: URLSearchParams) => void) => {
    const p = new URLSearchParams(current_qs);
    mut(p);
    const s = p.toString();
    return s ? `${base}?${s}` : base;
  };
  const toggle = (key: string, value: string) => hrefWith((p) => {
    const vals = p.getAll(key);
    p.delete(key);
    if (vals.includes(value)) vals.filter((x) => x !== value).forEach((x) => p.append(key, x));
    else [...vals, value].forEach((x) => p.append(key, x));
  });
  const pageHref = (n: number) => { const p = new URLSearchParams(current_qs); if (n > 1) p.set("page", String(n)); const s = p.toString(); return s ? `${base}?${s}` : base; };

  const quick: Array<{ label: string; key: string; value: string }> = [
    { label: "Alternance", key: "modalite", value: "alternance" },
    { label: "Formation continue", key: "modalite", value: "continue" },
    { label: "Éligible CPF", key: "financement", value: "cpf" },
    { label: "Démarre dans les 3 mois", key: "debut", value: "3m" },
  ];
  const activeChips = [
    ...groups.flatMap((g) => g.selected.map((v) => ({ label: g.label(v), href: toggle(g.key, v) }))),
    ...(debut ? [{ label: debut === "3m" ? "Démarre dans les 3 mois" : "Rentrée de septembre", href: hrefWith((p) => p.delete("debut")) }] : []),
    ...(q ? [{ label: `« ${q} »`, href: hrefWith((p) => p.delete("q")) }] : []),
  ];
  const ind = aggregateIndicators(all);
  const anyCpf = all.some((f) => f.fundings.includes("cpf"));

  return (
    <CentrePage centre={centre} active="catalogue">
      {centre.tenant.bannerUrl ? (
        <div
          role="img"
          aria-label={`Bannière de ${centre.org.name}`}
          style={{ height: "clamp(150px, 22vw, 300px)", backgroundImage: `url("${centre.tenant.bannerUrl.replace(/"/g, "%22")}")`, backgroundSize: "cover", backgroundPosition: "center", borderBottom: "1px solid var(--line)" }}
        />
      ) : null}
      <section style={{ background: "var(--bg)", borderBottom: "1px solid var(--line)" }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: centre.tenant.bannerUrl ? "40px 24px 40px" : "56px 24px 40px", display: "flex", flexDirection: "column", gap: 22 }}>
          <div className="row g8 wrap">
            {centre.tenant.qualiopiExpiresAt ? <span className="badge badge-outline"><ShieldCheck className="i i-sm" aria-hidden="true" />Certifié Qualiopi</span> : null}
            <span className="badge badge-outline">{centre.sites.length > 1 ? `${centre.sites.length} sites à La Réunion` : `${centre.tenant.city ?? "La Réunion"}`}</span>
            <span className="badge badge-outline">{all.length} formation{all.length > 1 ? "s" : ""}</span>
          </div>
          <h1 className="display" style={{ fontSize: "clamp(34px, 5vw, 56px)", lineHeight: 1.04, fontWeight: 600, maxWidth: 820 }}>{centre.tenant.catalogTitle?.trim() || DEFAULT_CATALOG_TITLE}</h1>
          <p className="muted" style={{ fontSize: 17, maxWidth: 640 }}>{centre.tenant.tagline ? `${centre.tenant.tagline.replace(/[.!?…\s]+$/, "")}. ` : ""}Comparez les parcours, vérifiez vos financements et pré-inscrivez-vous en quelques minutes.</p>
          {centre.tenant.catalogIntro?.trim() ? (
            <p className="muted" style={{ fontSize: 15, maxWidth: 760, whiteSpace: "pre-line", marginTop: -8 }}>{centre.tenant.catalogIntro.trim()}</p>
          ) : null}
          <form action={base} method="get" className="card" style={{ padding: 10, flexDirection: "row", flexWrap: "wrap", gap: 10, alignItems: "center", boxShadow: "var(--sh-2)", maxWidth: 980 }} role="search">
            <div className="input-wrap grow" style={{ minWidth: 240 }}>
              <Search className="i" aria-hidden="true" />
              <label htmlFor="q" className="sr-only">Rechercher une formation</label>
              <input id="q" name="q" type="search" defaultValue={q} className="input input-lg" style={{ border: 0 }} placeholder="Métier, diplôme, compétence… ex. « commerce », « BTS »" />
            </div>
            {sites.size > 1 ? (
              <>
                <div className="vr" />
                <label htmlFor="site-hero" className="sr-only">Site</label>
                <select id="site-hero" name="site" className="select input-lg" style={{ border: 0, width: 210 }} defaultValue={fSite[0] ?? ""}>
                  <option value="">Tous les sites</option>
                  {[...sites.keys()].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </>
            ) : null}
            <button className="btn btn-primary btn-lg" type="submit">Rechercher</button>
          </form>
          <div className="row g8 wrap" aria-label="Filtres rapides">
            {quick.filter((c) => c.value !== "cpf" || anyCpf).map((c) => {
              const on = c.key === "debut" ? debut === c.value : arr(sp[c.key]).includes(c.value);
              const href = c.key === "debut" ? hrefWith((p) => (on ? p.delete("debut") : p.set("debut", c.value))) : toggle(c.key, c.value);
              return <Link key={c.label} className={cn("chip", on && "on")} href={href} scroll={false} aria-pressed={on}>{c.label}</Link>;
            })}
          </div>
        </div>
      </section>

      {ind.reussite != null ? (
        <section aria-labelledby="resultats-titre" style={{ background: "var(--bg)", borderBottom: "1px solid var(--line)" }}>
          <div style={{ maxWidth: 1280, margin: "0 auto", padding: "22px 24px", display: "flex", flexWrap: "wrap", gap: "14px 32px", alignItems: "center" }}>
            <div className="col g2" style={{ minWidth: 200 }}>
              <h2 id="resultats-titre" className="h3">Nos résultats{ind.annee ? ` ${ind.annee}` : ""}</h2>
              <span className="xs faint">Moyenne des {ind.n} formations publiées · détail sur chaque fiche</span>
            </div>
            <dl className="row g32 wrap" style={{ margin: 0 }}>
              {[
                ["Taux de réussite", ind.reussite, "aux examens"],
                ["Satisfaction", ind.satisfaction, "des apprenants"],
                ["Insertion à 6 mois", ind.insertion, "emploi ou poursuite"],
                ["Taux d'abandon", ind.abandon, "en cours de parcours"],
              ].filter(([, v]) => v != null).map(([k, v, s]) => (
                <div key={k as string} className="col">
                  <dt className="xs faint">{k}</dt>
                  <dd className="display num" style={{ margin: 0, fontSize: 24, fontWeight: 600 }}>{pourcent((v as number) / 100)}</dd>
                  <span className="xs muted">{s}</span>
                </div>
              ))}
            </dl>
          </div>
        </section>
      ) : null}

      <div id="formations" style={{ maxWidth: 1280, width: "100%", margin: "0 auto", padding: "32px 24px 56px", display: "flex", flexWrap: "wrap", gap: 28, alignItems: "flex-start" }}>
        <aside style={{ flex: "1 1 260px", maxWidth: 300, display: "flex", flexDirection: "column", gap: 22 }} aria-label="Filtres">
          <div className="row between">
            <h2 className="h3">Filtres</h2>
            {activeChips.length ? <Link className="btn btn-ghost btn-sm" href={base} scroll={false}>Réinitialiser</Link> : null}
          </div>
          <AutoSubmitForm action={base} className="col g20" ariaLabel="Filtrer les formations">
            {q ? <input type="hidden" name="q" value={q} /> : null}
            {groups.filter((g) => g.values.size > 0).map((g) => (
              <fieldset key={g.key} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
                <legend className="eyebrow" style={{ marginBottom: 10 }}>{g.title}</legend>
                {[...g.values.entries()].sort((a, b) => (g.key === "niveau" ? a[0].localeCompare(b[0]) : b[1] - a[1])).map(([v, n]) => (
                  <label key={v} className="check row between" style={{ width: "100%" }}>
                    <span className="row g8"><input type="checkbox" name={g.key} value={v} defaultChecked={g.selected.includes(v)} />{g.label(v)}</span>
                    <span className="faint xs num">{n}</span>
                  </label>
                ))}
              </fieldset>
            ))}
            <div className="field">
              <label className="eyebrow" htmlFor="debut">Démarrage</label>
              <select id="debut" name="debut" className="select" defaultValue={debut}>
                <option value="">Toutes les dates</option>
                <option value="3m">Dans les 3 prochains mois</option>
                <option value="septembre">Rentrée de septembre</option>
              </select>
            </div>
            <input type="hidden" name="tri" value={tri} />
            <noscript><button className="btn btn-primary btn-block" type="submit">Appliquer les filtres</button></noscript>
          </AutoSubmitForm>
        </aside>

        <main style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 20 }}>
          <PublicBoost
            slug={slug}
            title="Quelle formation pour moi ?"
            intro="Décrivez votre situation : Boost vous propose les parcours et les financements adaptés."
            chips={["Je suis demandeur d'emploi", "Je cherche une alternance après le bac"]}
          />
          <div className="row between wrap g12">
            <p className="muted" aria-live="polite"><span className="strong" style={{ color: "var(--text)" }}>{filtered.length} formation{filtered.length > 1 ? "s" : ""}</span> {filtered.length > 1 ? "correspondent" : "correspond"} à vos critères</p>
            <AutoSubmitForm action={base} className="row g8" ariaLabel="Trier">
              {[...current_qs.entries()].filter(([k]) => k !== "tri").map(([k, v], i) => <input key={`${k}-${i}`} type="hidden" name={k} value={v} />)}
              <label className="small muted" htmlFor="tri">Trier par</label>
              <select id="tri" name="tri" className="select" style={{ width: 200, height: 34 }} defaultValue={tri}>
                <option value="prochaine">Prochaine session</option>
                <option value="titre">Ordre alphabétique</option>
                <option value="duree">Durée</option>
              </select>
              <noscript><button className="btn btn-sm" type="submit">Trier</button></noscript>
            </AutoSubmitForm>
          </div>
          {activeChips.length ? (
            <div className="row g8 wrap" aria-label="Filtres actifs">
              {activeChips.map((c) => (
                <Link key={c.label} className="chip on" href={c.href} scroll={false} aria-label={`Retirer le filtre ${c.label}`}>{c.label}<X className="i i-sm" aria-hidden="true" /></Link>
              ))}
            </div>
          ) : null}

          {shown.length ? (
            <div className="grid cols-auto-l">
              {shown.map((f) => (
                <article key={f.id} className="card" style={{ gap: 14 }}>
                  <div className="row between g8">
                    <span className="eyebrow">{f.domain}</span>
                    {seatsBadge(f)}
                  </div>
                  <div className="col g6">
                    <h3 className="h2" style={{ fontSize: 19 }}><Link href={`${base}/${f.slug}`} style={{ color: "var(--text)" }}>{f.title}</Link></h3>
                    <p className="small muted">{pitchOf(f)}</p>
                  </div>
                  <div className="row g6 wrap">
                    {levelLabel(f.level) ? <Badge tone="ink">{levelLabel(f.level)}</Badge> : <Badge tone="ink">Certifiante courte</Badge>}
                    {kindModes(f.kind).map((m) => <Badge key={m} tone="outline">{m}</Badge>)}
                  </div>
                  <div className="hr" />
                  <dl style={{ margin: 0, display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
                    <div><dt className="xs faint">Prochaine session</dt><dd className="small strong" style={{ margin: "2px 0 0" }}>{f.next ? jourMoisAnnee(fromYmd(f.next.startDate)) : "À venir"}</dd></div>
                    <div><dt className="xs faint">Durée</dt><dd className="small strong" style={{ margin: "2px 0 0" }}>{f.durationLabel ?? (f.durationHours ? `${f.durationHours} h` : "—")}</dd></div>
                    <div><dt className="xs faint">Site</dt><dd className="small strong" style={{ margin: "2px 0 0" }}>{f.next?.city ?? f.cities[0] ?? "—"}</dd></div>
                  </dl>
                  <div className="row between wrap g8">
                    <div className="row g6 wrap">{f.fundings.filter((x) => x !== "apprentissage").slice(0, 3).map((x) => <Badge key={x} tone="roi">{fundingLabel(x)}</Badge>)}</div>
                    <Link className="btn btn-sm" href={`${base}/${f.slug}`} aria-label={`Voir la formation ${f.title}`}>Voir la formation<ChevronRight className="i i-sm" aria-hidden="true" /></Link>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <Empty icon={Search} title="Aucune formation ne correspond" action={<Link className="btn btn-sm" href={base}>Voir toutes les formations</Link>}>
              Élargissez vos critères ou demandez conseil à Boost juste au-dessus.
            </Empty>
          )}

          {pages > 1 ? (
            <nav className="row center g6" aria-label="Pagination">
              {current > 1 ? <Link className="btn btn-sm btn-icon" href={pageHref(current - 1)} aria-label="Page précédente"><ChevronLeft className="i i-sm" aria-hidden="true" /></Link> : <span className="btn btn-sm btn-icon" aria-disabled="true"><ChevronLeft className="i i-sm" aria-hidden="true" /></span>}
              {Array.from({ length: pages }, (_, i) => i + 1).map((n) => (
                <Link key={n} className={cn("btn btn-sm", n === current && "btn-primary")} href={pageHref(n)} aria-current={n === current ? "page" : undefined}>{n}</Link>
              ))}
              {current < pages ? <Link className="btn btn-sm btn-icon" href={pageHref(current + 1)} aria-label="Page suivante"><ChevronRight className="i i-sm" aria-hidden="true" /></Link> : <span className="btn btn-sm btn-icon" aria-disabled="true"><ChevronRight className="i i-sm" aria-hidden="true" /></span>}
            </nav>
          ) : null}
        </main>
      </div>

      <section style={{ background: "var(--ink)", color: "var(--on-ink)" }}>
        <div style={{ maxWidth: 1280, margin: "0 auto", padding: "40px 24px", display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center", justifyContent: "space-between" }}>
          <div className="col g6" style={{ maxWidth: 640 }}>
            <h2 className="h2">Vous êtes une entreprise et vous recrutez un alternant ?</h2>
            <p style={{ opacity: 0.75 }}>Nos chargés de relations entreprises vous présentent des candidats déjà positionnés et s'occupent du contrat avec votre OPCO.</p>
          </div>
          <Link className="btn btn-lg" href={`${base}/offres`} style={{ background: "#fff", color: "#0A0A0B", borderColor: "#fff" }}>Voir les offres d'alternance</Link>
        </div>
      </section>
    </CentrePage>
  );
}
