"use client";
/**
 * Petite bibliothèque de graphiques SVG faits main pour la console
 * (thème sombre, couleurs des jetons trame). Aucune dépendance.
 * Les props sont sérialisables : utilisables depuis un Server Component.
 */
import { euros, nombre, pourcent } from "@trame/core";
import { useId, useMemo, useState, type ReactNode } from "react";

export type ValueFormat = "nombre" | "euros" | "pourcent" | "ms" | "brut";
export function fmt(v: number, f: ValueFormat = "nombre"): string {
  switch (f) {
    case "euros": return euros(v);
    case "pourcent": return pourcent(v, 1);
    case "ms": return `${nombre(v)} ms`;
    case "brut": return String(v);
    default: return nombre(v);
  }
}

/** Couleurs utilisables par nom (variables CSS du thème). */
export const COLORS = {
  ink: "var(--ink)",
  mauve: "var(--mauve)",
  roi: "var(--roi)",
  rouge: "var(--rouge)",
  emeraude: "var(--emeraude)",
  gris: "var(--text-4)",
  doux: "var(--bg-4)",
} as const;
export type ColorName = keyof typeof COLORS;
const color = (c: string) => (c in COLORS ? COLORS[c as ColorName] : c);

function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  const m = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return m * p;
}

function Tip({ x, children }: { x: number; children: ReactNode }) {
  const left = Math.min(88, Math.max(12, x));
  return (
    <div
      role="status"
      className="pointer-events-none absolute top-0 z-10 rounded-[9px] border border-line bg-bg px-2.5 py-1.5 text-[12px] shadow-2"
      style={{ left: `${left}%`, transform: "translate(-50%, -6px)", whiteSpace: "nowrap" }}
    >
      {children}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string }[] }) {
  return (
    <div className="legend">
      {items.map((i) => (
        <span key={i.label}><i className="sw" style={{ background: color(i.color) }} />{i.label}</span>
      ))}
    </div>
  );
}

/* =====================================================================
 * Barres verticales (simples ou empilées)
 * ===================================================================== */
export type BarDatum = { label: string; values: number[]; hint?: string };
export function BarChart({
  data, series, height = 200, format = "nombre", showValues = false, axisEvery = 1, ariaLabel,
}: {
  data: BarDatum[];
  series: { name: string; color: string }[];
  height?: number;
  format?: ValueFormat;
  showValues?: boolean;
  axisEvery?: number;
  ariaLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = niceMax(Math.max(0, ...data.map((d) => d.values.reduce((a, b) => a + Math.max(0, b), 0))));
  const n = Math.max(1, data.length);
  const slot = 100 / n;
  const barW = Math.max(0.6, slot * (n > 40 ? 0.7 : 0.62));
  const top = showValues ? 16 : 4;
  const inner = height - top;

  return (
    <div className="col g6">
      <div className="relative" onMouseLeave={() => setHover(null)}>
        <svg width="100%" height={height} role="img" aria-label={ariaLabel} style={{ display: "block", overflow: "visible" }}>
          {[0.25, 0.5, 0.75].map((g) => (
            <line key={g} x1="0" x2="100%" y1={top + inner * (1 - g)} y2={top + inner * (1 - g)} stroke="var(--line-2)" strokeDasharray="3 4" />
          ))}
          <line x1="0" x2="100%" y1={height - 0.5} y2={height - 0.5} stroke="var(--line)" />
          {data.map((d, i) => {
            let acc = 0;
            const x = i * slot + (slot - barW) / 2;
            const total = d.values.reduce((a, b) => a + Math.max(0, b), 0);
            return (
              <g key={i} opacity={hover === null || hover === i ? 1 : 0.55} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${d.label} : ${fmt(total, format)}`}>
                <rect x={`${i * slot}%`} y="0" width={`${slot}%`} height={height} fill="transparent" />
                {d.values.map((v, k) => {
                  const h = Math.max(0, (v / max) * inner);
                  acc += h;
                  if (h <= 0) return null;
                  return (
                    <rect key={k} x={`${x}%`} width={`${barW}%`} y={height - acc} height={Math.max(1.5, h)} rx={k === d.values.length - 1 || d.values.length === 1 ? 3 : 1} fill={color(series[k]?.color ?? "ink")} />
                  );
                })}
                {showValues && total > 0 ? (
                  <text x={`${x + barW / 2}%`} y={height - acc - 5} textAnchor="middle" fontSize="10.5" fill="var(--text-3)" style={{ fontVariantNumeric: "tabular-nums" }}>{fmt(total, format)}</text>
                ) : null}
              </g>
            );
          })}
        </svg>
        {hover !== null && data[hover] ? (
          <Tip x={(hover + 0.5) * slot}>
            <div className="strong">{data[hover].label}</div>
            {series.map((s, k) => (
              <div key={s.name} className="row g6"><i className="sw" style={{ background: color(s.color) }} /><span className="muted">{s.name}</span><span className="num strong" style={{ marginLeft: "auto" }}>{fmt(data[hover].values[k] ?? 0, format)}</span></div>
            ))}
            {data[hover].hint ? <div className="xs faint">{data[hover].hint}</div> : null}
          </Tip>
        ) : null}
      </div>
      <div className="row" style={{ fontSize: 11, color: "var(--text-4)" }}>
        {data.map((d, i) => (
          <span key={i} style={{ width: `${slot}%`, textAlign: "center", overflow: "hidden", whiteSpace: "nowrap" }}>{i % axisEvery === 0 ? d.label : ""}</span>
        ))}
      </div>
    </div>
  );
}

/* =====================================================================
 * Courbes (une ou plusieurs séries, aire facultative)
 * ===================================================================== */
export function LineChart({
  labels, series, height = 220, format = "nombre", area = true, axisTicks = 5, ariaLabel,
}: {
  labels: string[];
  series: { name: string; color: string; values: (number | null)[]; format?: ValueFormat; dashed?: boolean }[];
  height?: number;
  format?: ValueFormat;
  area?: boolean;
  axisTicks?: number;
  ariaLabel: string;
}) {
  const gid = useId().replace(/:/g, "");
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;
  const W = 1000;
  const H = height;
  const pad = 8;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values.map((v) => v ?? 0))));
  const xOf = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * W);
  const yOf = (v: number) => pad + (H - pad * 2) * (1 - v / max);
  const paths = useMemo(
    // Une valeur null coupe la courbe (ex. prévision qui ne commence qu'au mois courant).
    () => series.map((s) => {
      const segs: string[] = [];
      let curSeg: string[] = [];
      s.values.forEach((v, i) => {
        if (v === null) { if (curSeg.length) segs.push(curSeg.join(" ")); curSeg = []; return; }
        curSeg.push(`${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`);
      });
      if (curSeg.length) segs.push(curSeg.join(" "));
      return segs;
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [series, n, max, H],
  );
  const ticks = Array.from({ length: Math.min(axisTicks, n) }, (_, k) => Math.round((k / Math.max(1, Math.min(axisTicks, n) - 1)) * (n - 1)));

  function onMove(e: React.MouseEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - r.left) / r.width;
    setHover(Math.max(0, Math.min(n - 1, Math.round(ratio * (n - 1)))));
  }

  return (
    <div className="col g6">
      <div className="relative" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" style={{ width: "100%", height: H, display: "block" }} role="img" aria-label={ariaLabel}>
          <defs>
            {series.map((s, k) => (
              <linearGradient key={k} id={`${gid}-${k}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={color(s.color)} stopOpacity="0.22" />
                <stop offset="100%" stopColor={color(s.color)} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {[0.25, 0.5, 0.75].map((g) => (
            <line key={g} x1="0" x2={W} y1={H * g} y2={H * g} stroke="var(--line)" strokeWidth="1" vectorEffect="non-scaling-stroke" />
          ))}
          {series.map((s, k) => (
            <g key={s.name}>
              {area && k === 0 ? paths[k]!.map((seg, j) => {
                const xs = seg.split(" ");
                return <polygon key={j} points={`${xs[0]!.split(",")[0]},${H} ${seg} ${xs[xs.length - 1]!.split(",")[0]},${H}`} fill={`url(#${gid}-${k})`} />;
              }) : null}
              {paths[k]!.map((seg, j) => (
                <polyline key={j} points={seg} fill="none" stroke={color(s.color)} strokeWidth="2.25" strokeDasharray={s.dashed ? "6 5" : undefined} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
              ))}
            </g>
          ))}
          {hover !== null ? <line x1={xOf(hover)} x2={xOf(hover)} y1="0" y2={H} stroke="var(--text-4)" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" /> : null}
        </svg>
        {hover !== null ? (
          <>
            {series.filter((s) => s.values[hover] !== null && s.values[hover] !== undefined).map((s) => (
              <span key={s.name} className="pointer-events-none absolute rounded-full" style={{ width: 9, height: 9, background: color(s.color), border: "2px solid var(--bg)", left: `calc(${(xOf(hover) / W) * 100}% - 4.5px)`, top: yOf(s.values[hover] ?? 0) - 4.5 }} />
            ))}
            <Tip x={(xOf(hover) / W) * 100}>
              <div className="strong">{labels[hover]}</div>
              {series.filter((s) => s.values[hover] !== null && s.values[hover] !== undefined).map((s) => (
                <div key={s.name} className="row g6"><i className="sw" style={{ background: color(s.color) }} /><span className="muted">{s.name}</span><span className="num strong" style={{ marginLeft: "auto", paddingLeft: 10 }}>{fmt(s.values[hover] ?? 0, s.format ?? format)}</span></div>
              ))}
            </Tip>
          </>
        ) : null}
        <span className="absolute xs faint" style={{ right: 0, top: -2 }}>{fmt(max, format)}</span>
      </div>
      <div className="axis">{ticks.map((t, i) => <span key={i}>{labels[t]}</span>)}</div>
    </div>
  );
}

/* =====================================================================
 * Anneau
 * ===================================================================== */
export function Donut({
  segments, size = 148, thickness = 16, center, sub, format = "nombre", ariaLabel,
}: {
  segments: { label: string; value: number; color: string }[];
  size?: number;
  thickness?: number;
  center?: string;
  sub?: string;
  format?: ValueFormat;
  ariaLabel: string;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const total = segments.reduce((a, s) => a + Math.max(0, s.value), 0);
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const gap = segments.filter((s) => s.value > 0).length > 1 ? 2 : 0;
  let offset = 0;
  const h = hover !== null ? segments[hover] : null;
  return (
    <div className="row g16 wrap" style={{ alignItems: "center" }}>
      <div className="relative" style={{ width: size, height: size, flex: "none" }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={ariaLabel} style={{ transform: "rotate(-90deg)" }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bg-3)" strokeWidth={thickness} />
          {total > 0 && segments.map((s, i) => {
            const len = (Math.max(0, s.value) / total) * c;
            const dash = Math.max(0, len - gap);
            const el = (
              <circle key={s.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color(s.color)} strokeWidth={hover === i ? thickness + 3 : thickness}
                strokeDasharray={`${dash} ${c - dash}`} strokeDashoffset={-offset} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} style={{ transition: "stroke-width .15s" }}>
                <title>{`${s.label} : ${fmt(s.value, format)}`}</title>
              </circle>
            );
            offset += len;
            return el;
          })}
        </svg>
        <div className="absolute inset-0 col center" style={{ textAlign: "center", padding: thickness + 4 }}>
          <span className="display num" style={{ fontSize: 20, fontWeight: 600, lineHeight: 1.1 }}>{h ? fmt(h.value, format) : center ?? fmt(total, format)}</span>
          <span className="xs faint truncate" style={{ maxWidth: size - thickness * 2 - 8 }}>{h ? h.label : sub ?? "Total"}</span>
        </div>
      </div>
      <div className="col g6 grow" style={{ minWidth: 140 }}>
        {segments.map((s, i) => (
          <div key={s.label} className="row g8 small" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} style={{ opacity: hover === null || hover === i ? 1 : 0.6 }}>
            <i className="sw" style={{ background: color(s.color) }} />
            <span className="grow truncate">{s.label}</span>
            <span className="num strong">{fmt(s.value, format)}</span>
            <span className="xs faint num" style={{ width: 42, textAlign: "right" }}>{total ? pourcent(s.value / total) : "—"}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* =====================================================================
 * Petits formats
 * ===================================================================== */
export function Sparkline({ values, color: c = "ink", height = 36, ariaLabel }: { values: number[]; color?: string; height?: number; ariaLabel: string }) {
  const max = Math.max(1, ...values);
  const n = values.length;
  const pts = values.map((v, i) => `${n <= 1 ? 50 : (i / (n - 1)) * 100},${(height - 2) * (1 - v / max) + 1}`).join(" ");
  return (
    <svg viewBox={`0 0 100 ${height}`} preserveAspectRatio="none" style={{ width: "100%", height, display: "block" }} role="img" aria-label={ariaLabel}>
      <polyline points={pts} fill="none" stroke={color(c)} strokeWidth="1.75" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** Barre horizontale empilée (répartition). */
export function StackBar({ parts, height = 12, ariaLabel }: { parts: { label: string; value: number; color: string }[]; height?: number; ariaLabel: string }) {
  const clip = `sb-${useId().replace(/:/g, "")}`;
  const total = parts.reduce((a, p) => a + Math.max(0, p.value), 0) || 1;
  let x = 0;
  return (
    <svg width="100%" height={height} role="img" aria-label={ariaLabel} style={{ display: "block", borderRadius: 999 }}>
      <rect x="0" y="0" width="100%" height={height} rx={height / 2} fill="var(--bg-3)" />
      <clipPath id={clip}><rect x="0" y="0" width="100%" height={height} rx={height / 2} /></clipPath>
      <g clipPath={`url(#${clip})`}>
        {parts.map((p) => {
          const w = (Math.max(0, p.value) / total) * 100;
          const el = <rect key={p.label} x={`${x}%`} y="0" width={`${Math.max(0, w - 0.25)}%`} height={height} fill={color(p.color)}><title>{`${p.label} : ${nombre(p.value)}`}</title></rect>;
          x += w;
          return el;
        })}
      </g>
    </svg>
  );
}

/** Liste de barres horizontales (classements, sources…). */
export function HBars({ items, format = "nombre", tone }: { items: { label: string; value: number; sub?: string }[]; format?: ValueFormat; tone?: "mauve" | "roi" | "rouge" | "emeraude" }) {
  const total = items.reduce((a, i) => a + i.value, 0) || 1;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="col g12">
      {items.map((i) => (
        <div key={i.label} className="col g6">
          <div className="row between small g8">
            <span className="truncate">{i.label}{i.sub ? <span className="xs faint"> · {i.sub}</span> : null}</span>
            <span className="num strong">{format === "pourcent" ? pourcent(i.value / total) : fmt(i.value, format)}</span>
          </div>
          <div className={`progress ${tone ?? ""}`}><span style={{ width: `${(i.value / max) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

/** Carte de chaleur (jours × heures). */
export function Heatmap({ rows, cols, values, tone = "mauve", ariaLabel }: { rows: string[]; cols: string[]; values: number[][]; tone?: string; ariaLabel: string }) {
  const max = Math.max(1, ...values.flat());
  return (
    <div className="col g4" role="img" aria-label={ariaLabel}>
      {rows.map((r, i) => (
        <div key={r} className="row g4">
          <span className="xs faint" style={{ width: 30 }}>{r}</span>
          {values[i]?.map((v, j) => (
            <span key={j} className="grow" title={`${r} ${cols[j]} : ${nombre(v)}`} style={{ height: 22, borderRadius: 4, background: color(tone), opacity: Math.max(0.06, v / max) }} />
          ))}
        </div>
      ))}
      <div className="row g4"><span style={{ width: 30 }} /><div className="axis grow">{cols.filter((_, k) => k % Math.ceil(cols.length / 5) === 0).map((c) => <span key={c}>{c}</span>)}</div></div>
    </div>
  );
}

/** Cascade (mouvement du revenu : départ, + nouveaux, − résiliations… arrivée). */
export function Waterfall({ steps, height = 210, format = "euros", ariaLabel }: { steps: { label: string; value: number; kind: "total" | "plus" | "moins"; color?: string }[]; height?: number; format?: ValueFormat; ariaLabel: string }) {
  let run = 0;
  const bars = steps.map((s) => {
    if (s.kind === "total") { run = s.value; return { ...s, from: 0, to: s.value }; }
    const from = run;
    run = s.kind === "plus" ? run + s.value : run - s.value;
    return { ...s, from: Math.min(from, run), to: Math.max(from, run) };
  });
  const max = niceMax(Math.max(1, ...bars.map((b) => b.to)));
  const n = bars.length;
  const slot = 100 / n;
  const top = 18;
  const inner = height - top;
  return (
    <div className="col g6">
      <svg width="100%" height={height} role="img" aria-label={ariaLabel} style={{ display: "block", overflow: "visible" }}>
        <line x1="0" x2="100%" y1={height - 0.5} y2={height - 0.5} stroke="var(--line)" />
        {bars.map((b, i) => {
          const y = top + inner * (1 - b.to / max);
          const h = Math.max(2, (inner * (b.to - b.from)) / max);
          const fill = color(b.color ?? (b.kind === "total" ? (i === 0 ? "doux" : "ink") : b.kind === "plus" ? "emeraude" : "rouge"));
          const sign = b.kind === "plus" ? "+" : b.kind === "moins" ? "−" : "";
          return (
            <g key={b.label}>
              <rect x={`${i * slot + slot * 0.18}%`} width={`${slot * 0.64}%`} y={y} height={h} rx="5" fill={fill}><title>{`${b.label} : ${sign}${fmt(b.value, format)}`}</title></rect>
              <text x={`${(i + 0.5) * slot}%`} y={y - 6} textAnchor="middle" fontSize="11" fontWeight="600" fill={b.kind === "moins" ? "var(--rouge-ink)" : b.kind === "plus" ? "var(--emeraude-ink)" : "var(--text-2)"}>{sign}{fmt(b.value, format)}</text>
            </g>
          );
        })}
      </svg>
      <div className="row" style={{ fontSize: 11, color: "var(--text-4)" }}>
        {bars.map((b) => <span key={b.label} style={{ width: `${slot}%`, textAlign: "center" }}>{b.label}</span>)}
      </div>
    </div>
  );
}

/** Jauge circulaire (score de santé, taux). */
export function Gauge({ value, max = 100, size = 64, label }: { value: number; max?: number; size?: number; label?: string }) {
  const ratio = Math.max(0, Math.min(1, value / max));
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const tone = ratio >= 0.7 ? "var(--emeraude)" : ratio >= 0.45 ? "var(--roi)" : "var(--rouge)";
  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={label ?? `${value} sur ${max}`}>
      <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--bg-3)" strokeWidth="6" />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={tone} strokeWidth="6" strokeLinecap="round" strokeDasharray={`${c * ratio} ${c}`} />
      </svg>
      <span className="absolute inset-0 row center strong num" style={{ fontSize: size > 56 ? 16 : 12 }}>{Math.round(value)}</span>
    </div>
  );
}
