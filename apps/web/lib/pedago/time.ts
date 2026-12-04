/**
 * Dates et heures au fuseau de La Réunion (UTC+4, sans heure d'été).
 * Les cours sont stockés en `timestamptz` ; l'interface raisonne en jours
 * calendaires réunionnais (« YYYY-MM-DD ») et en heures locales (« HH:MM »).
 */
export const TZ = "Indian/Reunion";
const OFFSET_MS = 4 * 3600_000;

/** Composantes de la date en heure de La Réunion. `dow` : 0 = lundi … 6 = dimanche. */
export function reunionParts(d: Date) {
  const r = new Date(d.getTime() + OFFSET_MS);
  return {
    y: r.getUTCFullYear(),
    m: r.getUTCMonth() + 1,
    d: r.getUTCDate(),
    h: r.getUTCHours(),
    min: r.getUTCMinutes(),
    dow: (r.getUTCDay() + 6) % 7,
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Jour calendaire réunionnais d'un instant. */
export function ymdOf(d: Date): string {
  const p = reunionParts(d);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

export function todayYmd(): string {
  return ymdOf(new Date());
}

/** Heure locale « HH:MM » (valeur d'un champ `type=time`). */
export function hhmmOf(d: Date): string {
  const p = reunionParts(d);
  return `${pad(p.h)}:${pad(p.min)}`;
}

/** Heure locale décimale (8 h 30 → 8.5). */
export function hourDecimal(d: Date): number {
  const p = reunionParts(d);
  return p.h + p.min / 60;
}

export function isYmd(s: unknown): s is string {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
}

export function isHhmm(s: unknown): s is string {
  return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
}

/** Instant correspondant à un jour et une heure locale réunionnaise. */
export function atReunion(ymd: string, hhmm = "00:00"): Date {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  const [h, mi] = hhmm.split(":").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, d, h, mi) - OFFSET_MS);
}

export function addDaysYmd(ymd: string, n: number): string {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** Jour de la semaine d'un jour calendaire (0 = lundi). */
export function dowOf(ymd: string): number {
  const [y, m, d] = ymd.split("-").map(Number) as [number, number, number];
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function mondayOf(ymd: string): string {
  return addDaysYmd(ymd, -dowOf(ymd));
}

export function firstOfMonth(ymd: string): string {
  return `${ymd.slice(0, 7)}-01`;
}

export function addMonthsYmd(ymd: string, n: number): string {
  const [y, m] = ymd.split("-").map(Number) as [number, number];
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-01`;
}

/** Libellés français d'un jour calendaire (calculés en UTC pour ne pas décaler le jour). */
export function fmtYmd(ymd: string, opts: Intl.DateTimeFormatOptions): string {
  const out = new Intl.DateTimeFormat("fr-FR", { ...opts, timeZone: "UTC" }).format(new Date(`${ymd}T12:00:00Z`));
  // « 1 septembre » → « 1er septembre » (usage typographique français).
  return opts.month === "long" ? out.replace(/(^|\s)1 (?=\p{L})/u, (_m, sp: string) => `${sp}1er `) : out;
}

/** « 8 h », « 8 h 30 » — heure lisible à la française. */
export function heureFr(d: Date): string {
  const p = reunionParts(d);
  return p.min ? `${p.h} h ${pad(p.min)}` : `${p.h} h`;
}

/** Durée en heures entre deux instants. */
export function hoursBetween(a: Date, b: Date): number {
  return Math.max(0, (b.getTime() - a.getTime()) / 3600_000);
}

/** Nombre de jours (calendaires réunionnais) entre aujourd'hui et une date. */
export function daysUntil(ymd: string): number {
  const today = atReunion(todayYmd());
  return Math.round((atReunion(ymd).getTime() - today.getTime()) / 86_400_000);
}
