import { FIL_STEPS, PLANS, QUALIOPI_CRITERIA, euros } from "@trame/core";
import { Badge, BoostMark, Fil } from "@trame/ui";
import {
  ArrowRight, Award, BookOpen, Briefcase, CalendarDays, Check, ClipboardCheck, CloudLightning, FileSignature, GraduationCap, Laptop,
  MapPinned, Megaphone, QrCode, ShieldCheck, Smartphone, Users, WifiOff, Zap, type LucideIcon,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter, SiteHeader } from "@/lib/public/chrome";
import { HomeMotion } from "@/lib/public/home-motion";

export const metadata: Metadata = {
  title: { absolute: "trame — le fil conducteur de votre centre de formation" },
  description: "Logiciel de gestion pour CFA et organismes de formation à La Réunion : catalogue et pré-inscriptions, recrutement, contrats OPCO, planning, émargement, notes, examens et Qualiopi, sur un seul fil.",
};

const W = { maxWidth: 1200, margin: "0 auto", padding: "0 24px", width: "100%" } as const;

const FEATURES: Array<{ icon: LucideIcon; title: string; text: string; tag: string }> = [
  { icon: Megaphone, title: "Catalogue & pré-inscriptions", text: "Un catalogue public à vos couleurs, conforme Qualiopi (délais, tarifs, accessibilité, résultats). Chaque pré-inscription arrive directement sur Le Fil.", tag: "Indicateurs 1 et 2" },
  { icon: Users, title: "Recrutement & admission", text: "Dossiers, pièces, tests de positionnement et entretiens. Boost résume chaque candidature et repère les dossiers incomplets.", tag: "Recrutement" },
  { icon: FileSignature, title: "Contrats & OPCO", text: "CERFA FA13 pré-rempli, signatures en ligne, dépôt et suivi de prise en charge, NPEC et facturation des échéances.", tag: "Apprentissage" },
  { icon: CalendarDays, title: "Planning & émargement", text: "Planning des sessions et des salles, émargement par QR code ou signature, même sans réseau. Absences signalées à l'employeur.", tag: "Hors ligne" },
  { icon: Award, title: "Évaluations & examens", text: "Notes, bulletins avec appréciations, livret d'apprentissage, jurys et procès-verbaux de session, relevés de notes.", tag: "Certification" },
  { icon: ShieldCheck, title: "Qualiopi en continu", text: "Les 32 indicateurs suivis au fil de l'eau : chaque émargement, enquête ou contrat devient une preuve, prête pour l'audit.", tag: "32 indicateurs" },
];

const REUNION: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: CloudLightning, title: "Alertes cycloniques", text: "Pré-alerte, alerte orange ou rouge : bascule en distanciel ou report des cours, et tout le monde est prévenu." },
  { icon: WifiOff, title: "Réseau irrégulier", text: "L'émargement fonctionne hors ligne et se synchronise dès que le réseau revient, dans les Hauts comme en entreprise." },
  { icon: MapPinned, title: "Multi-sites", text: "Nord, Sud, Est, Ouest : sites, salles et plannings séparés, une seule vision pour la direction." },
  { icon: Briefcase, title: "Financeurs du territoire", text: "OPCO, CPF, Région Réunion, France Travail, Agefiph : chaque parcours garde la trace de son financement." },
];

const PORTALS: Array<{ icon: LucideIcon; title: string; text: string }> = [
  { icon: GraduationCap, title: "Apprenants", text: "Planning, notes, absences et justificatifs, documents, messages et Boost pour répondre à leurs questions." },
  { icon: Briefcase, title: "Entreprises", text: "Apprentis suivis, assiduité, livret à signer, évaluations en entreprise, contrats et factures." },
  { icon: ClipboardCheck, title: "Formateurs", text: "Cours du jour, appel en quelques secondes, saisie des notes et suivi de leurs groupes." },
  { icon: BookOpen, title: "Candidats", text: "Avancement de leur dossier sur Le Fil, pièces à déposer, entretien prévu, offres d'alternance." },
];

const QUALIOPI_BARS = [96, 91, 88, 94, 82, 90, 85];

export default function Home() {
  const plans = (["essentiel", "pro"] as const).map((k) => ({ key: k, ...PLANS[k] }));
  return (
    <div className="t-root" style={{ background: "var(--bg)", minHeight: "100vh" }}>
      <style>{`
        @media (prefers-reduced-motion: no-preference) {
          .hero-in { animation: heroIn .8s cubic-bezier(.2,.7,.2,1) both; }
          .hero-in-2 { animation-delay: .08s } .hero-in-3 { animation-delay: .16s } .hero-in-4 { animation-delay: .24s } .hero-in-5 { animation-delay: .32s }
          @keyframes heroIn { from { opacity: 0; transform: translateY(14px) } to { opacity: 1; transform: none } }
        }
        .home-grid-bg { background-image: linear-gradient(var(--line-2) 1px, transparent 1px), linear-gradient(90deg, var(--line-2) 1px, transparent 1px); background-size: 48px 48px; }
      `}</style>
      <HomeMotion />
      <SiteHeader active="accueil" />

      <main id="contenu">
        {/* ------------------------------------------------ Accueil */}
        <section className="home-grid-bg" style={{ borderBottom: "1px solid var(--line)" }}>
          <div style={{ ...W, padding: "72px 24px 64px", display: "flex", flexWrap: "wrap", gap: 48, alignItems: "center" }}>
            <div style={{ flex: "1 1 460px", display: "flex", flexDirection: "column", gap: 22 }}>
              <span className="badge badge-outline hero-in" style={{ alignSelf: "flex-start", background: "var(--bg)" }}><MapPinned className="i i-sm" aria-hidden="true" />Conçu à La Réunion pour les CFA et organismes de formation</span>
              <h1 className="display hero-in hero-in-2" style={{ fontSize: "clamp(38px, 5.6vw, 64px)", lineHeight: 1.02, fontWeight: 600, letterSpacing: "-0.035em" }}>
                Le fil conducteur de votre centre de formation.
              </h1>
              <p className="muted hero-in hero-in-3" style={{ fontSize: 18, maxWidth: 560 }}>
                Du premier clic sur votre catalogue jusqu'au diplôme : candidatures, contrats, planning, émargement, notes, examens et Qualiopi, sur un seul fil.
              </p>
              <div className="row g10 wrap hero-in hero-in-4">
                <Link className="btn btn-primary btn-lg" href="/essai">Essayer 14 jours gratuitement<ArrowRight className="i i-sm" aria-hidden="true" /></Link>
                <Link className="btn btn-lg" href="/c/lekol-pro">Voir un catalogue en démo</Link>
              </div>
              <ul className="row g16 wrap xs muted hero-in hero-in-5" style={{ margin: 0, padding: 0, listStyle: "none" }}>
                {["Sans carte bancaire", "Prêt en 5 minutes", "Accompagnement en français, à l'heure de La Réunion"].map((t) => (
                  <li key={t} className="row g6"><Check className="i i-sm c-emeraude" aria-hidden="true" />{t}</li>
                ))}
              </ul>
            </div>

            <div style={{ flex: "1 1 440px", minWidth: 0 }} aria-label="Aperçu d'une fiche apprenant dans trame" role="img">
              <div className="card hero-in hero-in-3" style={{ boxShadow: "var(--sh-2)", gap: 18, padding: 22 }}>
                <div className="row between g10 wrap">
                  <div className="row g10">
                    <span className="avatar avatar-lg" aria-hidden="true">KP</span>
                    <div className="col"><span className="strong">Kévin Payet</span><span className="xs muted">BTS MCO · 1re année · Saint-Denis</span></div>
                  </div>
                  <Badge tone="mauve" dot>Formation</Badge>
                </div>
                <div className="hero-fil"><Fil current="formation" compact /></div>
                <div className="col g8">
                  {[
                    ["Contrat pris en charge par l'OPCO", "il y a 3 jours"],
                    ["Émargement par QR code à 07:58", "ce matin"],
                    ["Preuve Qualiopi ajoutée : assiduité (ind. 11)", "automatique"],
                  ].map(([t, w]) => (
                    <div key={t} className="hero-event row g10 card-sunk" style={{ padding: "10px 12px" }}>
                      <span className="ic-box ic-soft-emeraude" style={{ width: 24, height: 24, borderRadius: 7 }}><Check className="i i-sm" aria-hidden="true" /></span>
                      <span className="small grow">{t}</span><span className="xs faint">{w}</span>
                    </div>
                  ))}
                </div>
                <div className="boost hero-boost" style={{ padding: 14 }}>
                  <div className="boost-h"><BoostMark />Boost</div>
                  <p className="small" style={{ color: "var(--text-2)" }}>3 apprentis n'ont pas encore d'entreprise à 30 jours de la rentrée. Je prépare les relances et les offres qui leur correspondent ?</p>
                  <div className="row g6 wrap"><span className="boost-chip">Préparer les relances</span><span className="boost-chip">Voir les offres</span></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ Chiffres */}
        <section style={{ borderBottom: "1px solid var(--line)", background: "var(--bg-2)" }}>
          <div data-reveal style={{ ...W, padding: "28px 24px", display: "grid", gap: 20, gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))" }}>
            {[
              [9, "étapes sur Le Fil", "de la découverte à la certification"],
              [32, "indicateurs Qualiopi", "suivis en continu, preuves à l'appui"],
              [4, "portails", "apprenant, entreprise, formateur, candidat"],
              [3, "applications", "web, ordinateur et mobile, synchronisées"],
            ].map(([n, k, s]) => (
              <div key={k as string} data-reveal-item className="col g2">
                <span className="display num" style={{ fontSize: 40, fontWeight: 600, lineHeight: 1 }} data-count={n}>{n}</span>
                <span className="strong small">{k}</span>
                <span className="xs muted">{s}</span>
              </div>
            ))}
          </div>
        </section>

        {/* ------------------------------------------------ Le Fil */}
        <section id="le-fil" style={{ padding: "88px 0", scrollMarginTop: 64 }}>
          <div style={{ ...W, display: "flex", flexDirection: "column", gap: 36 }}>
            <div data-reveal className="col g10" style={{ maxWidth: 720 }}>
              <span className="eyebrow">Le Fil</span>
              <h2 className="display" style={{ fontSize: "clamp(28px, 3.6vw, 42px)", lineHeight: 1.08, fontWeight: 600 }}>Une seule fiche, du prospect au diplômé.</h2>
              <p className="muted" style={{ fontSize: 16.5 }}>Chaque personne avance sur neuf étapes. À chaque passage, trame déclenche la bonne action et garde la preuve : fini les tableurs qui ne se parlent pas.</p>
            </div>
            <ol data-reveal className="grid" style={{ margin: 0, padding: 0, listStyle: "none", gridTemplateColumns: "repeat(auto-fit, minmax(min(250px, 100%), 1fr))", gap: 12 }}>
              {FIL_STEPS.map((s, i) => (
                <li key={s.key} data-reveal-item className="card card-tight" style={{ gap: 8, ...(s.key === "formation" ? { borderColor: "var(--mauve-line)", background: "var(--mauve-tint)" } : {}) }}>
                  <div className="row g10">
                    <span className={s.key === "formation" ? "avatar" : "avatar avatar-ink"} style={{ width: 26, height: 26, ...(s.key === "formation" ? { background: "var(--mauve)", color: "#fff" } : {}) }} aria-hidden="true">{i + 1}</span>
                    <span className="strong">{s.label}</span>
                  </div>
                  <span className="small muted">{s.description}</span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ------------------------------------------------ Fonctionnalités */}
        <section id="fonctionnalites" style={{ padding: "88px 0", background: "var(--bg-2)", borderTop: "1px solid var(--line)", borderBottom: "1px solid var(--line)", scrollMarginTop: 64 }}>
          <div style={{ ...W, display: "flex", flexDirection: "column", gap: 36 }}>
            <div data-reveal className="row between wrap g16" style={{ alignItems: "flex-end" }}>
              <div className="col g10" style={{ maxWidth: 680 }}>
                <span className="eyebrow">Fonctionnalités</span>
                <h2 className="display" style={{ fontSize: "clamp(28px, 3.6vw, 42px)", lineHeight: 1.08, fontWeight: 600 }}>Tout votre centre, sans double saisie.</h2>
              </div>
              <Link className="btn" href="/tarifs">Comparer les offres<ArrowRight className="i i-sm" aria-hidden="true" /></Link>
            </div>
            <div data-reveal className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(320px, 100%), 1fr))" }}>
              {FEATURES.map((f) => (
                <article key={f.title} data-reveal-item className="card" style={{ gap: 12 }}>
                  <div className="row between">
                    <span className="ic-box ic-ink"><f.icon className="i" aria-hidden="true" /></span>
                    <Badge tone="outline">{f.tag}</Badge>
                  </div>
                  <h3 className="h3" style={{ fontSize: 16 }}>{f.title}</h3>
                  <p className="small muted">{f.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ Boost */}
        <section style={{ padding: "88px 0" }}>
          <div style={{ ...W, display: "flex", flexWrap: "wrap", gap: 40, alignItems: "center" }}>
            <div data-reveal className="col g12" style={{ flex: "1 1 380px" }}>
              <span className="badge badge-mauve" style={{ alignSelf: "flex-start" }}><Zap className="i i-sm" aria-hidden="true" />Boost, l'assistant IA</span>
              <h2 className="display" style={{ fontSize: "clamp(28px, 3.6vw, 42px)", lineHeight: 1.08, fontWeight: 600 }}>Les tâches répétitives, Boost s'en charge.</h2>
              <p className="muted" style={{ fontSize: 16.5 }}>Synthèse des candidatures, CERFA pré-remplis, appréciations des bulletins, relances, préparation d'audit : Boost propose, vous validez. Rien n'est envoyé sans vous, et il ne travaille que sur les données de votre centre.</p>
            </div>
            <div data-reveal className="col g10" style={{ flex: "1 1 440px" }}>
              {[
                ["Résume les 14 candidatures en attente", "8 dossiers complets, 4 sans relevé de notes, 2 profils très proches de l'offre de l'Agence télécom."],
                ["Prépare l'audit de surveillance de mars", "Vous êtes prêts à 87 %. Trois indicateurs demandent une action : 2, 21 et 31."],
                ["Rédige l'appréciation de Maëlys", "Semestre sérieux, belle progression en négociation. À consolider : la culture économique."],
              ].map(([q, a]) => (
                <div key={q} data-reveal-item className="boost" style={{ padding: 14, gap: 8 }}>
                  <span className="small strong" style={{ color: "var(--mauve-2)" }}>« {q} »</span>
                  <span className="small" style={{ color: "var(--text-2)" }}>{a}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ La Réunion */}
        <section style={{ padding: "88px 0", background: "var(--ink)", color: "var(--on-ink)" }} className="theme-dark">
          <div style={{ ...W, display: "flex", flexDirection: "column", gap: 36 }}>
            <div data-reveal className="col g10" style={{ maxWidth: 720 }}>
              <span className="eyebrow">Pensé pour l'île</span>
              <h2 className="display" style={{ fontSize: "clamp(28px, 3.6vw, 42px)", lineHeight: 1.08, fontWeight: 600 }}>La réalité du terrain réunionnais, prise en compte d'origine.</h2>
              <p style={{ color: "var(--text-3)", fontSize: 16.5 }}>Heure de La Réunion partout, saisons cycloniques, réseau qui coupe entre deux ravines : trame a été conçu ici, avec des centres d'ici.</p>
            </div>
            <div data-reveal className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))" }}>
              {REUNION.map((r) => (
                <div key={r.title} data-reveal-item className="card" style={{ gap: 10 }}>
                  <span className="ic-box ic-soft"><r.icon className="i" aria-hidden="true" /></span>
                  <h3 className="h3">{r.title}</h3>
                  <p className="small" style={{ color: "var(--text-3)" }}>{r.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ Portails + Qualiopi */}
        <section style={{ padding: "88px 0" }}>
          <div style={{ ...W, display: "flex", flexWrap: "wrap", gap: 28, alignItems: "stretch" }}>
            <div data-reveal className="col g16" style={{ flex: "1 1 520px" }}>
              <span className="eyebrow">Un espace pour chacun</span>
              <h2 className="display" style={{ fontSize: "clamp(26px, 3.2vw, 36px)", lineHeight: 1.1, fontWeight: 600 }}>Chacun voit ce qui le concerne, rien de plus.</h2>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 12 }}>
                {PORTALS.map((p) => (
                  <div key={p.title} data-reveal-item className="card card-tight" style={{ gap: 8 }}>
                    <div className="row g10"><span className="ic-box ic-soft" style={{ width: 30, height: 30, borderRadius: 8 }}><p.icon className="i i-sm" aria-hidden="true" /></span><span className="strong">{p.title}</span></div>
                    <span className="small muted">{p.text}</span>
                  </div>
                ))}
              </div>
              <div className="row g16 wrap small muted">
                <span className="row g6"><Laptop className="i i-sm" aria-hidden="true" />Web et logiciel pour ordinateur</span>
                <span className="row g6"><Smartphone className="i i-sm" aria-hidden="true" />Application mobile</span>
                <span className="row g6"><QrCode className="i i-sm" aria-hidden="true" />Émargement par QR code</span>
              </div>
            </div>
            <div data-reveal className="card" style={{ flex: "1 1 380px", gap: 14 }}>
              <div className="row between">
                <span className="eyebrow">Qualiopi</span>
                <Badge tone="emeraude" dot>Prêt pour l'audit</Badge>
              </div>
              <div className="row g10" style={{ alignItems: "flex-end" }}>
                <span className="kpi-value" style={{ fontSize: 44 }}><span data-count="89">89</span> %</span>
                <span className="small muted" style={{ paddingBottom: 6 }}>des preuves déjà réunies, automatiquement</span>
              </div>
              <div className="col g10">
                {QUALIOPI_CRITERIA.map((c, i) => (
                  <div key={c.n} className="col g4">
                    <div className="row between g8"><span className="xs">Critère {c.n} · {c.title}</span><span className="xs num muted">{QUALIOPI_BARS[i]} %</span></div>
                    <div className="progress emeraude" style={{ height: 5 }}><span data-bar style={{ width: `${QUALIOPI_BARS[i]}%` }} /></div>
                  </div>
                ))}
              </div>
              <p className="xs faint">Exemple d'un centre de démonstration.</p>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ Tarifs */}
        <section style={{ padding: "72px 0 88px", background: "var(--bg-2)", borderTop: "1px solid var(--line)" }}>
          <div style={{ ...W, display: "flex", flexDirection: "column", gap: 28 }}>
            <div data-reveal className="row between wrap g16" style={{ alignItems: "flex-end" }}>
              <div className="col g10" style={{ maxWidth: 640 }}>
                <span className="eyebrow">Tarifs</span>
                <h2 className="display" style={{ fontSize: "clamp(26px, 3.2vw, 36px)", lineHeight: 1.1, fontWeight: 600 }}>Un abonnement clair, sans frais cachés.</h2>
                <p className="muted">Commencez par 14 jours d'essai, toutes fonctionnalités incluses. Prix HT, TVA DOM de 8,5 %.</p>
              </div>
              <Link className="btn" href="/tarifs">Voir le détail des offres<ArrowRight className="i i-sm" aria-hidden="true" /></Link>
            </div>
            <div data-reveal className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))" }}>
              <div data-reveal-item className="card" style={{ gap: 10 }}>
                <span className="strong">Essai</span>
                <span className="display" style={{ fontSize: 32, fontWeight: 600 }}>0 €</span>
                <span className="small muted">14 jours, toutes les fonctionnalités, sans carte bancaire.</span>
                <Link className="btn btn-block" href="/essai">Créer mon espace d'essai</Link>
              </div>
              {plans.map((p) => (
                <div key={p.key} data-reveal-item className="card" style={{ gap: 10, ...(p.key === "pro" ? { borderColor: "var(--ink)", boxShadow: "var(--sh-2)" } : {}) }}>
                  <div className="row between"><span className="strong">{p.label}</span>{p.key === "pro" ? <Badge tone="ink">Le plus choisi</Badge> : null}</div>
                  <span className="display" style={{ fontSize: 32, fontWeight: 600 }}>{euros(p.priceCents)}<span className="small muted" style={{ fontFamily: "var(--font)", fontWeight: 500 }}> HT / mois</span></span>
                  <span className="small muted">Jusqu'à {p.learners} apprenants actifs et {p.seats} comptes équipe.</span>
                  <Link className={p.key === "pro" ? "btn btn-primary btn-block" : "btn btn-block"} href={`/abonnement?plan=${p.key}`}>Choisir {p.label}</Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ Appel final */}
        <section style={{ background: "var(--ink)", color: "var(--on-ink)" }}>
          <div data-reveal style={{ ...W, padding: "64px 24px", display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center", justifyContent: "space-between" }}>
            <div className="col g8" style={{ maxWidth: 640 }}>
              <h2 className="display" style={{ fontSize: "clamp(26px, 3.2vw, 38px)", lineHeight: 1.1, fontWeight: 600 }}>Votre prochaine rentrée, sur un seul fil.</h2>
              <p style={{ opacity: 0.75 }}>Créez votre espace en cinq minutes : nom du centre, ville, et c'est parti. Vos données restent les vôtres, exportables à tout moment.</p>
            </div>
            <div className="row g10 wrap">
              <Link className="btn btn-lg" href="/essai" style={{ background: "#fff", color: "#0A0A0B", borderColor: "#fff" }}>Essayer gratuitement</Link>
              <Link className="btn btn-lg" href="/connexion" style={{ background: "transparent", color: "#fff", borderColor: "#3F3F46" }}>Se connecter</Link>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
