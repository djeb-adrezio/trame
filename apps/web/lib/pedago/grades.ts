/**
 * Calculs de notes (sans dépendance serveur : utilisable côté client pour la saisie en direct).
 * Toutes les moyennes sont ramenées sur 20 et pondérées par le coefficient de l'évaluation.
 */

export type EvalLite = { id: string; coefficient: number; outOf: number; block?: string | null; date?: string };
export type GradeLite = { score: number | null; absent: boolean };

/** Moyenne pondérée sur 20 ; null si aucune note. Les absences ne comptent pas. */
export function weightedAverage(evals: EvalLite[], grade: (evalId: string) => GradeLite | undefined): number | null {
  let sum = 0, coef = 0;
  for (const e of evals) {
    const g = grade(e.id);
    if (!g || g.absent || g.score === null || !Number.isFinite(g.score) || e.outOf <= 0) continue;
    sum += (g.score / e.outOf) * 20 * e.coefficient;
    coef += e.coefficient;
  }
  return coef > 0 ? sum / coef : null;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** « 12,5 » à partir d'un nombre (1 décimale par défaut). */
export function noteFr(n: number | null | undefined, decimals = 1): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: decimals, minimumFractionDigits: n % 1 === 0 ? 0 : Math.min(decimals, 1) }).format(n);
}

/** Saisie libre → note : « 12,5 », « 12.5 », « abs » (absent), vide. */
export function parseGradeInput(raw: string, outOf: number): { ok: true; score: number | null; absent: boolean } | { ok: false; message: string } {
  const v = raw.trim().toLowerCase();
  if (!v) return { ok: true, score: null, absent: false };
  if (["abs", "a", "absent", "absente"].includes(v)) return { ok: true, score: null, absent: true };
  const n = Number(v.replace(",", "."));
  if (!Number.isFinite(n)) return { ok: false, message: "Note invalide : saisissez un nombre ou « abs »." };
  if (n < 0 || n > outOf) return { ok: false, message: `La note doit être comprise entre 0 et ${outOf}.` };
  return { ok: true, score: Math.round(n * 100) / 100, absent: false };
}

export function mention(avg: number | null): string | null {
  if (avg === null) return null;
  if (avg >= 16) return "Très bien";
  if (avg >= 14) return "Bien";
  if (avg >= 12) return "Assez bien";
  return null;
}

/* ---------- Périodes de bulletin ---------- */

/** Année scolaire (« 2026-2027 ») d'un jour calendaire : elle commence le 1er septembre. */
export function schoolYear(ymd: string): string {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(5, 7));
  return m >= 9 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

/** Bornes [début, fin] (jours inclus) d'une période « Semestre 1 — 2026-2027 » ; null si libellé libre. */
export function periodRange(label: string): { from: string; to: string } | null {
  const m = label.match(/(Semestre|Trimestre)\s*(\d)\s*[—–-]\s*(\d{4})\s*-\s*(\d{4})/i);
  if (!m) return null;
  const kind = m[1]!.toLowerCase();
  const n = Number(m[2]);
  const y1 = Number(m[3]);
  const y2 = Number(m[4]);
  if (kind === "semestre") return n === 1 ? { from: `${y1}-09-01`, to: `${y2}-01-31` } : { from: `${y2}-02-01`, to: `${y2}-08-31` };
  if (n === 1) return { from: `${y1}-09-01`, to: `${y1}-11-30` };
  if (n === 2) return { from: `${y1}-12-01`, to: `${y2}-02-28` };
  return { from: `${y2}-03-01`, to: `${y2}-08-31` };
}

/** Période par défaut d'un jour : le semestre en cours. */
export function currentPeriod(ymd: string): string {
  const sy = schoolYear(ymd);
  const m = Number(ymd.slice(5, 7));
  return `Semestre ${m >= 9 || m === 1 ? 1 : 2} — ${sy}`;
}

export function periodOptions(ymd: string, existing: string[]): string[] {
  const sy = schoolYear(ymd);
  const [a, b] = sy.split("-").map(Number) as [number, number];
  const prev = `${a - 1}-${b - 1}`;
  const base = [`Semestre 1 — ${sy}`, `Semestre 2 — ${sy}`, `Semestre 2 — ${prev}`, `Semestre 1 — ${prev}`];
  return [...new Set([...existing, ...base])].sort((x, y) => {
    const rx = periodRange(x)?.from ?? "", ry = periodRange(y)?.from ?? "";
    return ry.localeCompare(rx);
  });
}

export function inPeriod(date: string | undefined, label: string): boolean {
  const r = periodRange(label);
  if (!r || !date) return true;
  return date >= r.from && date <= r.to;
}
