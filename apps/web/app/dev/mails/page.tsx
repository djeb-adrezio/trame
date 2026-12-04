import { LOCAL_MAILBOX } from "@trame/auth/email";
import { depuis } from "@trame/core";
import { env } from "@trame/env";
import { Badge, Empty, Logo } from "@trame/ui";
import { Inbox, Search } from "lucide-react";
import type { Metadata } from "next";
import { readFile } from "node:fs/promises";
import Link from "next/link";
import { notFound } from "next/navigation";

export const metadata: Metadata = { title: "Boîte de réception de développement", robots: { index: false } };
export const dynamic = "force-dynamic";

type Mail = { to: string; subject: string; html?: string; text?: string; tag?: string; at?: string };
type Row = Mail & { key: string; code: string | null; links: string[] };

const MAX = 400;

async function readMailbox(): Promise<Row[]> {
  let raw = "";
  try { raw = await readFile(LOCAL_MAILBOX(), "utf8"); } catch { return []; }
  const lines = raw.split(/\r?\n/).filter(Boolean).slice(-MAX * 2);
  const rows: Row[] = [];
  const seen = new Set<string>();
  lines.forEach((line, i) => {
    let m: Mail;
    try { m = JSON.parse(line) as Mail; } catch { return; }
    if (!m || typeof m.to !== "string") return;
    // En développement, l'envoi local peut écrire deux fois le même message : on dédoublonne.
    const sig = `${m.to}|${m.subject}|${m.text ?? ""}|${(m.at ?? "").slice(0, 19)}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    const code = (m.subject.match(/\b(\d{6})\b/) ?? m.text?.match(/Code\s*:\s*(\d{6})/i) ?? null)?.[1] ?? null;
    const links = Array.from(new Set([...(m.html ?? "").matchAll(/href="([^"]+)"/g)].map((x) => x[1]!.replace(/&amp;/g, "&")).filter((u) => /^https?:\/\//.test(u))));
    rows.push({ ...m, key: String(i), code, links });
  });
  return rows.reverse().slice(0, MAX);
}

export default async function DevMailsPage({ searchParams }: { searchParams: Promise<{ a?: string; id?: string }> }) {
  if (env.isProduction) notFound();
  const sp = await searchParams;
  const all = await readMailbox();
  const q = (sp.a ?? "").trim().toLowerCase();
  const list = q ? all.filter((m) => m.to.toLowerCase().includes(q) || m.subject.toLowerCase().includes(q)) : all;
  const cur = list.find((m) => m.key === sp.id) ?? list[0] ?? null;
  const href = (id: string) => `/dev/mails?${new URLSearchParams({ ...(q ? { a: q } : {}), id })}`;

  return (
    <div className="t-root" style={{ minHeight: "100vh", background: "var(--bg-2)" }}>
      <header className="row between wrap g12" style={{ padding: "14px 24px", borderBottom: "1px solid var(--line)", background: "var(--bg)" }}>
        <div className="row g12"><Link href="/" style={{ color: "inherit" }} aria-label="trame, accueil"><Logo tag="Dev" /></Link><span className="strong">Boîte de réception locale</span><Badge tone="mauve">{all.length} e-mail{all.length > 1 ? "s" : ""}</Badge></div>
        <form className="row g8" action="/dev/mails" role="search">
          <div className="input-wrap" style={{ width: 300 }}>
            <Search className="i" aria-hidden="true" />
            <label className="sr-only" htmlFor="a">Filtrer par destinataire ou objet</label>
            <input id="a" name="a" type="search" className="input" defaultValue={q} placeholder="Destinataire ou objet" />
          </div>
          <button className="btn" type="submit">Filtrer</button>
          <Link className="btn btn-ghost" href="/dev/mails">Actualiser</Link>
          <Link className="btn btn-ghost" href="/dev/mails/modeles">Modèles</Link>
        </form>
      </header>

      {list.length ? (
        <div style={{ display: "flex", minHeight: "calc(100vh - 66px)" }}>
          <nav aria-label="E-mails" style={{ width: 380, flexShrink: 0, borderRight: "1px solid var(--line)", background: "var(--bg)", overflowY: "auto", maxHeight: "calc(100vh - 66px)" }}>
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {list.map((m) => (
                <li key={m.key}>
                  <Link href={href(m.key)} aria-current={cur?.key === m.key ? "true" : undefined}
                    style={{ display: "flex", flexDirection: "column", gap: 2, padding: "12px 16px", borderBottom: "1px solid var(--line-2)", color: "inherit", background: cur?.key === m.key ? "var(--bg-3)" : undefined }}>
                    <span className="row between g8"><span className="small strong" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.to}</span><span className="xs faint" style={{ flexShrink: 0 }}>{m.at ? depuis(m.at) : ""}</span></span>
                    <span className="small" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.subject}</span>
                    <span className="row g6">{m.tag ? <Badge>{m.tag}</Badge> : null}{m.code ? <Badge tone="emeraude">Code {m.code}</Badge> : null}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {cur ? (
            <main style={{ flex: 1, minWidth: 0, padding: 24, display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="col g4">
                <h1 className="h2">{cur.subject}</h1>
                <span className="small muted">À : {cur.to}{cur.at ? ` · ${new Date(cur.at).toLocaleString("fr-FR", { timeZone: "Indian/Reunion" })}` : ""}{cur.tag ? ` · ${cur.tag}` : ""}</span>
              </div>
              {cur.code ? (
                <div className="card row g16 wrap" style={{ alignItems: "center" }}>
                  <span className="small muted">Code à usage unique</span>
                  <span className="mono" style={{ fontSize: 30, letterSpacing: 10, fontWeight: 600 }} aria-label={`Code ${cur.code.split("").join(" ")}`}>{cur.code}</span>
                </div>
              ) : null}
              {cur.links.length ? (
                <div className="card col g6">
                  <span className="eyebrow">Liens du message</span>
                  {cur.links.map((u) => <a key={u} href={u} className="small" style={{ overflowWrap: "anywhere" }}>{u}</a>)}
                </div>
              ) : null}
              {cur.html ? (
                <iframe title={`Aperçu : ${cur.subject}`} srcDoc={cur.html} sandbox="" style={{ width: "100%", minHeight: 560, border: "1px solid var(--line)", borderRadius: 12, background: "#fff" }} />
              ) : (
                <pre className="card small" style={{ whiteSpace: "pre-wrap" }}>{cur.text}</pre>
              )}
            </main>
          ) : null}
        </div>
      ) : (
        <div style={{ maxWidth: 560, margin: "64px auto", padding: "0 24px" }}>
          <Empty icon={Inbox} title={q ? "Aucun e-mail pour ce filtre" : "Aucun e-mail pour l'instant"}>
            {q ? "Essayez une autre adresse." : "Les e-mails envoyés en développement (codes, liens, invitations) apparaissent ici."}
          </Empty>
        </div>
      )}
    </div>
  );
}
