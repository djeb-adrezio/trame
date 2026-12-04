/** Ciblage des annonces : fonctions pures, utilisables côté serveur et client. */
import { planLabel, TYPE_SHORT } from "@/lib/labels";

export type AnnouncementTarget = { plans?: string[]; types?: string[]; orgIds?: string[] };
export type TargetTenant = { id: string; name: string; plan: string; type: string; status: string; people: number };

export const KIND_TONE: Record<string, "mauve" | "roi" | "rouge" | "neutral"> = { nouveaute: "mauve", maintenance: "roi", alerte: "rouge", commercial: "neutral" };
export const CHANNEL_NAME: Record<string, string> = { bandeau: "Bandeau", email: "E-mail", push: "Push" };

/** Un espace est-il visé ? (les espaces suspendus ne reçoivent rien) */
export function matches(t: TargetTenant, target: AnnouncementTarget | null | undefined): boolean {
  if (t.status === "suspendu") return false;
  const tg = target ?? {};
  if (tg.orgIds?.length) return tg.orgIds.includes(t.id);
  if (tg.plans?.length && !tg.plans.includes(t.plan)) return false;
  if (tg.types?.length && !tg.types.includes(t.type)) return false;
  return true;
}

export function estimate(tenants: TargetTenant[], target: AnnouncementTarget | null | undefined) {
  const hit = tenants.filter((t) => matches(t, target));
  return { spaces: hit.length, people: hit.reduce((a, t) => a + t.people, 0), names: hit.map((t) => t.name) };
}

export function targetLabel(target: AnnouncementTarget | null | undefined, names?: Map<string, string>): string {
  const tg = target ?? {};
  if (tg.orgIds?.length) {
    if (names && tg.orgIds.length <= 2) return tg.orgIds.map((id) => names.get(id) ?? "Espace supprimé").join(", ");
    return `${tg.orgIds.length} espace${tg.orgIds.length > 1 ? "s" : ""} choisi${tg.orgIds.length > 1 ? "s" : ""}`;
  }
  const parts: string[] = [];
  if (tg.plans?.length) parts.push(`${tg.plans.length > 1 ? "Plans" : "Plan"} ${tg.plans.map(planLabel).join(", ")}`);
  if (tg.types?.length) parts.push(tg.types.map((t) => TYPE_SHORT[t] ?? t).join(", "));
  return parts.length ? parts.join(" · ") : "Tous les espaces";
}
