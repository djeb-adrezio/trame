/** Formats français au fuseau de La Réunion (complète @trame/core). */
export { dateCourte, dateHeure, dateLongue, depuis, euros, fullName, heure, initiales, nombre, pourcent } from "@trame/core";
import { heure, nombre } from "@trame/core";

const TZ = "Indian/Reunion";

const fmt = (opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("fr-FR", { timeZone: TZ, ...opts });

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** « 2026-12-04 » au fuseau de La Réunion. */
export function ymd(d: Date | string = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(d));
}

export function addDays(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00+04:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return ymd(d);
}

export function mondayOf(day: string): string {
  const d = new Date(`${day}T12:00:00+04:00`);
  return addDays(day, -((d.getUTCDay() + 6) % 7));
}

/** Jour d'une date « AAAA-MM-JJ » (midi, pour éviter les effets de fuseau). */
export function dayDate(day: string) {
  return new Date(`${day}T12:00:00+04:00`);
}

/** « Jeudi 3 décembre » */
export function jourLong(d: Date | string) {
  return cap(fmt({ weekday: "long", day: "numeric", month: "long" }).format(typeof d === "string" && d.length === 10 ? dayDate(d) : new Date(d)));
}

/** « Jeu. 3 déc. » */
export function jourCourt(d: Date | string) {
  return cap(fmt({ weekday: "short", day: "numeric", month: "short" }).format(typeof d === "string" && d.length === 10 ? dayDate(d) : new Date(d)));
}

/** « Lun » */
export function jourAbrege(day: string) {
  return cap(fmt({ weekday: "short" }).format(dayDate(day)).replace(".", ""));
}

/** « 3 déc. » */
export function jourMois(d: Date | string) {
  return fmt({ day: "numeric", month: "short" }).format(typeof d === "string" && d.length === 10 ? dayDate(d) : new Date(d));
}

/** « déc. 2026 » */
export function moisAnnee(d: Date | string) {
  return fmt({ month: "short", year: "numeric" }).format(typeof d === "string" && d.length === 10 ? dayDate(d) : new Date(d));
}

/** « 13:30 – 17:00 » */
export function plage(start: string | Date, end: string | Date) {
  return `${heure(start)} – ${heure(end)}`;
}

/** Numéro de semaine ISO. */
export function semaine(day: string) {
  const d = dayDate(day);
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (t.getUTCDay() + 6) % 7;
  t.setUTCDate(t.getUTCDate() - dow + 3);
  const firstThursday = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((t.getTime() - firstThursday.getTime()) / 86_400_000 - 3 + ((firstThursday.getUTCDay() + 6) % 7)) / 7);
}

/** « dans 25 min », « dans 2 h », « en cours », « terminé » */
export function relatif(start: string, end?: string, now = Date.now()) {
  const s = new Date(start).getTime();
  const e = end ? new Date(end).getTime() : s;
  if (now >= s && now <= e) return "en cours";
  if (now > e) return "terminé";
  const min = Math.round((s - now) / 60_000);
  if (min < 60) return `dans ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `dans ${h} h${min % 60 ? ` ${String(min % 60).padStart(2, "0")}` : ""}`;
  return `dans ${Math.round(h / 24)} j`;
}

/** Note française : « 14,2 », « 16 ». */
export function note(n: number | null | undefined, decimals = 1) {
  if (n == null) return "—";
  return nombre(n, Number.isInteger(n) ? 0 : decimals);
}

/** « 1 h 30 », « 4 h » */
export function duree(hours: number) {
  const h = Math.floor(hours);
  const m = Math.round((hours - h) * 60);
  return m ? `${h} h ${String(m).padStart(2, "0")}` : `${h} h`;
}

export function pluriel(n: number, un: string, plusieurs: string) {
  return `${nombre(n)} ${n > 1 ? plusieurs : un}`;
}

/** Horodatage court d'une liste : « 12:41 », « Hier », « Mar. », « 18 nov. » */
export function quand(iso: string) {
  const d = ymd(iso);
  const today = ymd();
  if (d === today) return heure(iso);
  const diff = (dayDate(today).getTime() - dayDate(d).getTime()) / 86_400_000;
  if (diff < 1.5) return "Hier";
  if (diff < 7) return `${jourAbrege(d)}.`;
  return jourMois(iso);
}
