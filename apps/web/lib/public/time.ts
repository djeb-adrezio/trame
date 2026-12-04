/**
 * Outils de dates au fuseau de La Réunion (UTC+4, sans heure d'été).
 * Les formats d'affichage restent ceux de @trame/core (dateCourte, heure…).
 */
import { TIMEZONE } from "@trame/core";

const OFFSET_MS = 4 * 3600_000;
const DAY_MS = 86_400_000;

/** « 2026-12-04 » au fuseau de La Réunion. */
export function reunionYmd(d: Date = new Date()): string {
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** Minuit (heure de La Réunion) du jour de `d`. */
export function reunionDayStart(d: Date = new Date()): Date {
  return new Date(`${reunionYmd(d)}T00:00:00+04:00`);
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getTime() + n * DAY_MS);
}

/** Lundi 00:00 → lundi suivant 00:00 (heure de La Réunion), décalé de `offset` semaines. */
export function weekBounds(offset = 0, now: Date = new Date()): { start: Date; end: Date } {
  const today = reunionDayStart(now);
  const local = new Date(today.getTime() + OFFSET_MS);
  const dow = (local.getUTCDay() + 6) % 7; // 0 = lundi
  const start = addDays(today, -dow + offset * 7);
  return { start, end: addDays(start, 7) };
}

/** Bornes du jour (heure de La Réunion). */
export function dayBounds(now: Date = new Date()): { start: Date; end: Date } {
  const start = reunionDayStart(now);
  return { start, end: addDays(start, 1) };
}

function fmt(d: Date | string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: TIMEZONE, ...opts }).format(new Date(d));
}

/** « LUN. » */
export function jourAbrege(d: Date | string): string {
  return fmt(d, { weekday: "short" }).toUpperCase();
}
/** « 4 » */
export function jourDuMois(d: Date | string): string {
  return fmt(d, { day: "numeric" });
}
/** « 4 déc. » */
export function jourMois(d: Date | string): string {
  return fmt(d, { day: "numeric", month: "short" });
}
/** « 4 déc. 2026 » */
export function jourMoisAnnee(d: Date | string): string {
  return fmt(d, { day: "numeric", month: "short", year: "numeric" });
}
/** « vendredi 4 décembre » */
export function jourLong(d: Date | string): string {
  return fmt(d, { weekday: "long", day: "numeric", month: "long" });
}
/** « décembre 2026 » */
export function moisAnnee(d: Date | string): string {
  return fmt(d, { month: "long", year: "numeric" });
}

/** Une colonne `date` Postgres (« 2027-09-06 ») vers une Date à midi, heure de La Réunion. */
export function fromYmd(ymd: string): Date {
  return new Date(`${ymd}T12:00:00+04:00`);
}

/** « 30 nov. – 4 déc. » */
export function plageSemaine(start: Date): string {
  return `${jourMois(start)} – ${jourMois(addDays(start, 4))}`;
}
