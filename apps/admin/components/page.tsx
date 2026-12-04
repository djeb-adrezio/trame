/**
 * Éléments de page côté serveur (sans état) : en-tête, KPI, filtres en liens,
 * pagination, badges de statut. Les filtres passent par l'URL (searchParams).
 */
import { Badge, cn } from "@trame/ui";
import { dateLongue, heure } from "@trame/core";
import Link from "next/link";
import type { ReactNode } from "react";
import { STATUS_TONE, statusLabel } from "@/lib/labels";

export function PageHeader({ eyebrow, title, description, actions }: { eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page-h">
      <div className="col g6" style={{ minWidth: 0 }}>
        {eyebrow ? <span className="eyebrow">{eyebrow}</span> : null}
        <h1 className="h1">{title}</h1>
        {description ? <p className="muted small" style={{ maxWidth: 720 }}>{description}</p> : null}
      </div>
      {actions ? <div className="row g10 wrap">{actions}</div> : null}
    </div>
  );
}

/** Date du jour à La Réunion, pour les sur-titres. */
export function todayEyebrow() {
  const now = new Date();
  const d = dateLongue(now);
  return `${d.charAt(0).toUpperCase()}${d.slice(1)} · ${heure(now)} (UTC+4)`;
}

export function KpiCard({ label, value, foot, tone, children }: { label: ReactNode; value: ReactNode; foot?: ReactNode; tone?: "rouge" | "emeraude" | "mauve" | "roi"; children?: ReactNode }) {
  return (
    <div className="card kpi">
      <span className="kpi-label">{label}</span>
      <span className={cn("kpi-value", tone && `c-${tone}`)}>{value}</span>
      {children}
      {foot ? <span className="kpi-foot">{foot}</span> : null}
    </div>
  );
}

export function Delta({ value, suffix, invert }: { value: number; suffix?: string; invert?: boolean }) {
  const good = invert ? value <= 0 : value >= 0;
  const sign = value > 0 ? "+" : value < 0 ? "−" : "";
  const abs = Math.abs(value);
  const txt = `${sign}${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(abs)}${suffix ?? ""}`;
  return <span className={good ? "delta-up ok" : "delta-down"}>{txt}</span>;
}

type Q = Record<string, string | string[] | undefined>;
export function hrefWith(base: string, current: Q, patch: Record<string, string | null | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(current)) if (typeof v === "string" && v !== "") p.set(k, v);
  for (const [k, v] of Object.entries(patch)) { if (v === null || v === undefined || v === "") p.delete(k); else p.set(k, v); }
  p.delete("page");
  if ("page" in patch && patch.page) p.set("page", patch.page);
  const s = p.toString();
  return s ? `${base}?${s}` : base;
}

/** Contrôle segmenté en liens (période, vue…). */
export function SegLinks({ base, params, name, options, value, label }: { base: string; params: Q; name: string; options: { value: string; label: string }[]; value: string; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => (
        <Link key={o.value} href={hrefWith(base, params, { [name]: o.value })} scroll={false} className={cn(o.value === value && "on")} aria-current={o.value === value ? "true" : undefined}
          style={{ height: 28, padding: "0 11px", borderRadius: 7, display: "inline-flex", alignItems: "center", fontSize: 12.5, fontWeight: 500, color: o.value === value ? "var(--text)" : "var(--text-3)", background: o.value === value ? "var(--bg)" : "transparent", boxShadow: o.value === value ? "var(--sh-1)" : undefined }}>
          {o.label}
        </Link>
      ))}
    </div>
  );
}

export function ChipLink({ href, on, children }: { href: string; on?: boolean; children: ReactNode }) {
  return (
    <Link href={href} scroll={false} className={cn("chip", on && "on")} aria-current={on ? "true" : undefined} style={{ color: on ? "var(--on-ink)" : "var(--text-2)" }}>
      {children}
    </Link>
  );
}

export function Pagination({ base, params, page, pageSize, total, label = "éléments" }: { base: string; params: Q; page: number; pageSize: number; total: number; label?: string }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="row between wrap g8" style={{ padding: "12px 20px", borderTop: "1px solid var(--line)" }}>
      <span className="small muted">{from}–{to} sur {total} {label}</span>
      <div className="row g6">
        {page > 1 ? <Link className="btn btn-sm" href={hrefWith(base, params, { page: String(page - 1) })} scroll={false}>Précédent</Link> : <span className="btn btn-sm" aria-disabled="true">Précédent</span>}
        <span className="small muted num" style={{ padding: "0 6px" }}>Page {page} / {pages}</span>
        {page < pages ? <Link className="btn btn-sm" href={hrefWith(base, params, { page: String(page + 1) })} scroll={false}>Suivant</Link> : <span className="btn btn-sm" aria-disabled="true">Suivant</span>}
      </div>
    </div>
  );
}

export function TenantStatus({ status, suffix }: { status: string; suffix?: string }) {
  return <Badge tone={STATUS_TONE[status] ?? "neutral"} dot>{statusLabel(status)}{suffix ? ` · ${suffix}` : ""}</Badge>;
}

export function SectionTitle({ title, sub, right }: { title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <div className="card-h">
      <div className="col g2"><h2 className="h3">{title}</h2>{sub ? <span className="small muted">{sub}</span> : null}</div>
      {right ? <div className="row g8 wrap">{right}</div> : null}
    </div>
  );
}

/** Ligne clé / valeur des listes de détails. */
export function KV({ k, children }: { k: ReactNode; children: ReactNode }) {
  return <div className="list-item"><span className="grow small muted">{k}</span><span className="small strong" style={{ textAlign: "right" }}>{children}</span></div>;
}

export function pageParam(v: string | string[] | undefined): number {
  const n = Number(typeof v === "string" ? v : 1);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}
export function str(v: string | string[] | undefined): string {
  return typeof v === "string" ? v : "";
}
