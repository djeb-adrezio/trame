/** Dates au fuseau de La Réunion (UTC+4, sans heure d'été). */
const TZ = "Indian/Reunion";
const OFFSET = "+04:00";

const ymdFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** « 2026-12-04 » pour une date donnée, au fuseau de La Réunion. */
export function reunionYmd(d: Date = new Date()): string {
  return ymdFmt.format(d);
}

/** Minuit (heure de La Réunion) du jour indiqué. */
export function dayStart(ymd: string): Date {
  return new Date(`${ymd}T00:00:00${OFFSET}`);
}

export function addDaysYmd(ymd: string, n: number): string {
  const d = new Date(`${ymd}T12:00:00${OFFSET}`);
  d.setUTCDate(d.getUTCDate() + n);
  return reunionYmd(d);
}

/** Lundi de la semaine du jour indiqué. */
export function mondayOfYmd(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00${OFFSET}`);
  const dow = (d.getUTCDay() + 6) % 7; // 0 = lundi
  return addDaysYmd(ymd, -dow);
}

export const YMD = /^\d{4}-\d{2}-\d{2}$/;
