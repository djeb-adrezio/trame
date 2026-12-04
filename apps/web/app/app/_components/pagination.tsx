import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { nombre } from "@trame/core";

/** Pagination serveur : conserve les autres paramètres de l'URL. */
export function Pagination({ page, pageSize, total, basePath, params }: { page: number; pageSize: number; total: number; basePath: string; params: Record<string, string | undefined> }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const href = (p: number) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v && k !== "page") q.set(k, v);
    if (p > 1) q.set("page", String(p));
    const s = q.toString();
    return s ? `${basePath}?${s}` : basePath;
  };
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <nav className="row between wrap g12" aria-label="Pagination" style={{ padding: "12px 16px", borderTop: "1px solid var(--line)" }}>
      <span className="small muted">{nombre(from)}–{nombre(to)} sur {nombre(total)}</span>
      <div className="row g8">
        {page > 1 ? <Link className="btn btn-sm" href={href(page - 1)}><ChevronLeft className="i i-sm" />Précédent</Link> : <span className="btn btn-sm" aria-disabled="true"><ChevronLeft className="i i-sm" />Précédent</span>}
        <span className="small muted">Page {page} / {pages}</span>
        {page < pages ? <Link className="btn btn-sm" href={href(page + 1)}>Suivant<ChevronRight className="i i-sm" /></Link> : <span className="btn btn-sm" aria-disabled="true">Suivant<ChevronRight className="i i-sm" /></span>}
      </div>
    </nav>
  );
}

export function pageOf(sp: { page?: string | string[] }): number {
  const raw = Array.isArray(sp.page) ? sp.page[0] : sp.page;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : 1;
}
