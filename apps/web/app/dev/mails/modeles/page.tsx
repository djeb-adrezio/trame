import { ILLUSTRATIONS, htmlToText, publicWebUrl, type MailBrand } from "@trame/auth/email";
import { env } from "@trame/env";
import { Badge, Logo } from "@trame/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SAMPLES } from "./samples";

export const metadata: Metadata = { title: "Modèles d'e-mails", robots: { index: false } };
export const dynamic = "force-dynamic";

type Search = { m?: string; theme?: string; vue?: string; marque?: string };

/** Habillages d'exemple pour les e-mails envoyés au nom d'un espace. */
const BRANDS: Record<string, { label: string; brand: (base: string) => MailBrand }> = {
  couleur: { label: "Espace avec couleur", brand: () => ({ name: "CFA Lékòl Formation", logoUrl: null, color: "#0F766E" }) },
  logo: { label: "Espace avec logo", brand: (base) => ({ name: "CFA Lékòl Formation", logoUrl: `${base}/email/trame-mark.png`, color: "#6D28D9" }) },
  sobre: { label: "Espace sans personnalisation", brand: () => ({ name: "CFA Lékòl Formation", logoUrl: null, color: null }) },
};

const preheaderOf = (html: string) =>
  htmlToText(html.match(/<div class="t-pre"[^>]*>([\s\S]*?)&#847;/)?.[1] ?? "");

export default async function EmailTemplatesPage({ searchParams }: { searchParams: Promise<Search> }) {
  if (env.isProduction) notFound();
  const sp = await searchParams;
  const base = publicWebUrl();
  const theme = sp.theme === "sombre" ? "sombre" : "clair";
  const vue = sp.vue === "mobile" ? "mobile" : "bureau";
  const marque = sp.marque && sp.marque in BRANDS ? sp.marque : "couleur";
  const brand = BRANDS[marque]!.brand(base);
  const cur = SAMPLES.find((s) => s.key === sp.m) ?? SAMPLES[0]!;
  const mail = cur.build(brand, base);
  // Mode sombre simulé : les règles `prefers-color-scheme: dark` du gabarit s'appliquent toujours.
  // Images servies par ce serveur, quel que soit son port (l'e-mail réel garde l'adresse absolue).
  const local = mail.html.replaceAll(`${base}/email/`, "/email/");
  const html = theme === "sombre" ? local.replace(/@media \(prefers-color-scheme: dark\)/g, "@media all") : local;
  const href = (patch: Partial<Search>) => {
    const q = { m: cur.key, theme, vue, marque, ...patch };
    return `/dev/mails/modeles?${new URLSearchParams(Object.entries(q).filter(([, v]) => v) as [string, string][])}`;
  };
  const groups = [...new Set(SAMPLES.map((s) => s.group))];

  return (
    <div className="t-root" style={{ minHeight: "100vh", background: "var(--bg-2)" }}>
      <header className="row between wrap g12" style={{ padding: "14px 24px", borderBottom: "1px solid var(--line)", background: "var(--bg)" }}>
        <div className="row g12">
          <Link href="/" style={{ color: "inherit" }} aria-label="trame, accueil"><Logo tag="Dev" /></Link>
          <span className="strong">Modèles d&apos;e-mails</span>
          <Badge tone="mauve">{SAMPLES.length} modèles</Badge>
        </div>
        <nav className="row g8 wrap" aria-label="Options d'aperçu">
          <span className="row g4" role="group" aria-label="Thème">
            <Link className={`btn btn-sm${theme === "clair" ? " btn-primary" : ""}`} href={href({ theme: "clair" })} aria-current={theme === "clair" ? "true" : undefined}>Clair</Link>
            <Link className={`btn btn-sm${theme === "sombre" ? " btn-primary" : ""}`} href={href({ theme: "sombre" })} aria-current={theme === "sombre" ? "true" : undefined}>Sombre</Link>
          </span>
          <span className="row g4" role="group" aria-label="Largeur">
            <Link className={`btn btn-sm${vue === "bureau" ? " btn-primary" : ""}`} href={href({ vue: "bureau" })} aria-current={vue === "bureau" ? "true" : undefined}>Bureau</Link>
            <Link className={`btn btn-sm${vue === "mobile" ? " btn-primary" : ""}`} href={href({ vue: "mobile" })} aria-current={vue === "mobile" ? "true" : undefined}>Mobile</Link>
          </span>
          <span className="row g4" role="group" aria-label="Habillage de l'espace">
            {Object.entries(BRANDS).map(([k, b]) => (
              <Link key={k} className={`btn btn-sm${marque === k ? " btn-primary" : ""}`} href={href({ marque: k })} aria-current={marque === k ? "true" : undefined}>{b.label}</Link>
            ))}
          </span>
          <Link className="btn btn-sm btn-ghost" href="/dev/mails">Boîte locale</Link>
        </nav>
      </header>

      <div style={{ display: "flex", minHeight: "calc(100vh - 66px)" }}>
        <nav aria-label="Modèles" style={{ width: 320, flexShrink: 0, borderRight: "1px solid var(--line)", background: "var(--bg)", overflowY: "auto", maxHeight: "calc(100vh - 66px)" }}>
          {groups.map((g) => (
            <div key={g}>
              <p className="eyebrow" style={{ padding: "14px 16px 6px", margin: 0 }}>{g}</p>
              <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {SAMPLES.filter((s) => s.group === g).map((s) => (
                  <li key={s.key}>
                    <Link href={href({ m: s.key })} aria-current={cur.key === s.key ? "page" : undefined}
                      style={{ display: "block", padding: "8px 16px", color: "inherit", background: cur.key === s.key ? "var(--bg-3)" : undefined, borderLeft: `3px solid ${cur.key === s.key ? "var(--mauve)" : "transparent"}` }}>
                      <span className="small">{s.label}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <main style={{ flex: 1, minWidth: 0, padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="col g4">
            <span className="small muted">{cur.group} · étiquette <code className="mono">{mail.tag}</code></span>
            <h1 className="h2">{mail.subject}</h1>
            <span className="small muted">Aperçu : {preheaderOf(mail.html) || "(aucun)"}</span>
          </div>

          <div style={{ display: "flex", justifyContent: "center", background: theme === "sombre" ? "#0B0B0D" : "var(--bg-3)", borderRadius: 14, padding: vue === "mobile" ? "24px 0" : 0, border: "1px solid var(--line)" }}>
            <iframe title={`Aperçu : ${mail.subject}`} srcDoc={html} sandbox=""
              style={{ width: vue === "mobile" ? 375 : "100%", height: 1100, border: 0, borderRadius: vue === "mobile" ? 24 : 14, background: theme === "sombre" ? "#0B0B0D" : "#F4F4F5", colorScheme: theme === "sombre" ? "dark" : "light" }} />
          </div>

          <details className="card">
            <summary className="strong" style={{ cursor: "pointer" }}>Version texte brut</summary>
            <pre className="small mono" style={{ whiteSpace: "pre-wrap", margin: "12px 0 0" }}>{mail.text}</pre>
          </details>

          <details className="card">
            <summary className="strong" style={{ cursor: "pointer" }}>Illustrations disponibles ({Object.keys(ILLUSTRATIONS).length})</summary>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 16, marginTop: 12 }}>
              {Object.entries(ILLUSTRATIONS).map(([k, v]) => (
                <figure key={k} style={{ margin: 0 }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- aperçu brut des PNG envoyés dans les e-mails */}
                  <img src={`/email/${k}.png`} alt={v.alt} width={260} height={75} style={{ width: "100%", height: "auto", background: "var(--bg)", borderRadius: 10, border: "1px solid var(--line)" }} />
                  <figcaption className="xs muted" style={{ marginTop: 4 }}><code className="mono">{k}</code> · {v.alt}</figcaption>
                </figure>
              ))}
            </div>
            <p className="xs muted" style={{ margin: "12px 0 0" }}>Icônes Lucide (licence ISC), composées par <code className="mono">apps/web/scripts/email-images.ts</code>.</p>
          </details>
        </main>
      </div>
    </div>
  );
}
