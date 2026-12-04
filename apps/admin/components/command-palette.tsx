"use client";
import { Spinner } from "@trame/ui";
import { ArrowRight, Building2, CornerDownLeft, FileText, KeyRound, LifeBuoy, Search, User } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { NAV } from "@/lib/nav";

export type SearchHit = { kind: "espace" | "utilisateur" | "licence" | "facture" | "ticket"; title: string; sub?: string; href: string };
const KIND_LABEL: Record<SearchHit["kind"] | "page", string> = { page: "Pages", espace: "Espaces", utilisateur: "Utilisateurs", licence: "Licences", facture: "Factures", ticket: "Tickets" };
const KIND_ICON = { espace: Building2, utilisateur: User, licence: KeyRound, facture: FileText, ticket: LifeBuoy } as const;

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [sel, setSel] = useState(0);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (open) { setQ(""); setHits([]); setSel(0); window.setTimeout(() => input.current?.focus(), 20); }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const term = q.trim();
    if (term.length < 2) { setHits([]); setLoading(false); return; }
    setLoading(true);
    const ctl = new AbortController();
    const t = window.setTimeout(async () => {
      try {
        const r = await fetch(`/api/recherche?q=${encodeURIComponent(term)}`, { signal: ctl.signal });
        if (r.ok) setHits(((await r.json()) as { hits: SearchHit[] }).hits);
      } catch { /* requête annulée */ } finally { setLoading(false); }
    }, 180);
    return () => { ctl.abort(); window.clearTimeout(t); };
  }, [q, open]);

  const pages = useMemo(() => {
    const term = q.trim().toLowerCase();
    const all = NAV.flatMap((s) => s.items.map((i) => ({ kind: "page" as const, title: i.label, sub: s.section, href: i.href })));
    all.push({ kind: "page", title: "Créer un espace", sub: "Clients", href: "/espaces/nouveau" });
    return term ? all.filter((p) => p.title.toLowerCase().includes(term)) : all.slice(0, 6);
  }, [q]);

  const items = [...pages, ...hits];
  useEffect(() => setSel(0), [q, hits.length]);

  function go(href: string) { onClose(); router.push(href); }

  return (
    <AnimatePresence>
      {open ? (
        <motion.div className="modal-back" style={{ alignItems: "flex-start", paddingTop: "12vh", background: "rgba(0,0,0,.6)" }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
          <motion.div role="dialog" aria-modal="true" aria-label="Recherche globale" className="modal" style={{ padding: 0, gap: 0, width: "min(640px, 100%)" }}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(items.length - 1, s + 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
              else if (e.key === "Enter" && items[sel]) { e.preventDefault(); go(items[sel].href); }
            }}>
            <div className="row g10" style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
              {loading ? <Spinner size={18} /> : <Search className="i faint" />}
              <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un espace, une licence, un utilisateur, une facture, un ticket…"
                aria-label="Rechercher" role="combobox" aria-expanded="true" aria-controls="palette-list" aria-activedescendant={items[sel] ? `pal-${sel}` : undefined}
                style={{ flex: 1, background: "transparent", border: 0, outline: "none", color: "var(--text)", fontSize: 15 }} />
              <span className="kbd">Échap</span>
            </div>
            <div id="palette-list" role="listbox" style={{ maxHeight: 420, overflowY: "auto", padding: 8 }}>
              {items.length === 0 ? (
                <p className="small muted" style={{ padding: 20, textAlign: "center" }}>{q.trim().length < 2 ? "Saisissez au moins deux caractères." : loading ? "Recherche…" : "Aucun résultat."}</p>
              ) : (
                items.map((it, i) => {
                  const showHead = i === 0 || items[i - 1]!.kind !== it.kind;
                  const Icon = it.kind === "page" ? ArrowRight : KIND_ICON[it.kind];
                  return (
                    <div key={`${it.kind}-${it.href}-${i}`}>
                      {showHead ? <div className="eyebrow" style={{ padding: "10px 10px 4px" }}>{KIND_LABEL[it.kind]}</div> : null}
                      <button id={`pal-${i}`} role="option" aria-selected={i === sel} onMouseEnter={() => setSel(i)} onClick={() => go(it.href)}
                        className="row g10 w100" style={{ padding: "9px 10px", borderRadius: 9, border: 0, textAlign: "left", background: i === sel ? "var(--bg-3)" : "transparent", color: "var(--text)", cursor: "pointer" }}>
                        <span className="ic-box ic-soft" style={{ width: 28, height: 28, borderRadius: 8 }}><Icon className="i i-sm" /></span>
                        <span className="col grow" style={{ minWidth: 0 }}>
                          <span className="small strong truncate">{it.title}</span>
                          {it.sub ? <span className="xs faint truncate">{it.sub}</span> : null}
                        </span>
                        {i === sel ? <CornerDownLeft className="i i-sm faint" /> : null}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            <div className="row g12 xs faint" style={{ padding: "10px 16px", borderTop: "1px solid var(--line)" }}>
              <span className="row g6"><span className="kbd">↑</span><span className="kbd">↓</span>naviguer</span>
              <span className="row g6"><span className="kbd">Entrée</span>ouvrir</span>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
