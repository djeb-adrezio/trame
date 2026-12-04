import "server-only";
import { DEFAULT_MODULES, MODULES, PLANS, type ModuleKey, type Plan } from "@trame/core";

/** Options vendues en plus d'une offre (affichées en mauve). */
export const OPTION_KEYS: ModuleKey[] = ["boost_plus", "sms", "marque_blanche", "api"];
export const OPTION_LABEL: Record<string, string> = {
  boost_plus: "Boost+ — quota IA étendu",
  sms: "Packs SMS convocations & relances",
  marque_blanche: "Marque blanche du catalogue public",
  api: "API & webhooks",
};
/** Boost+ multiplie le quota mensuel de requêtes de l'offre. */
export const BOOST_PLUS_FACTOR = 2.5;
export const BOOST_PLUS_PRICE_CENTS = 9900;

export const isPlan = (p: string): p is Plan => p in PLANS;
export const isModule = (m: string): m is ModuleKey => m in MODULES;

/** Quotas d'une offre (l'offre Réseau est « illimitée » : plafonds techniques larges). */
export function planQuotas(plan: Plan, boostPlus = false) {
  const p = PLANS[plan];
  const boost = p.boost || 30000;
  return {
    quotaLearners: p.learners || 2000,
    quotaSeats: p.seats || 200,
    boostQuota: Math.round(boostPlus ? boost * BOOST_PLUS_FACTOR : boost),
    desktop: p.desktop,
  };
}

/** Modules d'une offre + options souscrites (ordre du référentiel). */
export function planModules(plan: Plan, options: string[] = []): ModuleKey[] {
  const set = new Set<string>([...DEFAULT_MODULES[plan], ...options.filter(isModule)]);
  return (Object.keys(MODULES) as ModuleKey[]).filter((k) => set.has(k));
}

/** Un module est-il inclus dans l'offre (et non une option) ? */
export const includedIn = (plan: string, key: string) => isPlan(plan) && (DEFAULT_MODULES[plan] as string[]).includes(key);

/** Jours restants avant une date (négatif si dépassée). */
export const daysUntil = (d: Date | string | null | undefined) => (d ? Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000) : null);

/** Initiales d'un nom d'espace (« Lékol Pro » → « LP »). */
export function initials(name: string) {
  const w = name.replace(/[^\p{L}\p{N} ]/gu, " ").split(/\s+/).filter((x) => x && !/^(de|des|du|la|le|les|et|d|l)$/i.test(x));
  return ((w[0]?.[0] ?? "") + (w[1]?.[0] ?? w[0]?.[1] ?? "")).toUpperCase();
}
