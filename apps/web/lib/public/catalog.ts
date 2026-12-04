import "server-only";
import { FUNDINGS, NIVEAUX } from "@trame/core";
import {
  and, asc, company, count, db, eq, formation, inArray, jobOffer, learner, organization, pageView, site, sql, tenant, trainingSession,
} from "@trame/db";
import { after } from "next/server";
import { cache } from "react";
import { reunionYmd } from "./time";

/* ------------------------------------------------------------------ *
 * Catalogue public d'un centre (/c/[slug]) — aucune donnée privée.
 * ------------------------------------------------------------------ */

export const getCentre = cache(async (slug: string) => {
  const [row] = await db
    .select({ o: organization, t: tenant })
    .from(organization)
    .innerJoin(tenant, eq(tenant.id, organization.id))
    .where(eq(organization.slug, slug))
    .limit(1);
  if (!row) return null;
  const sites = await db.select().from(site).where(eq(site.organizationId, row.o.id)).orderBy(asc(site.name));
  return { org: row.o, tenant: row.t, sites };
});
export type Centre = NonNullable<Awaited<ReturnType<typeof getCentre>>>;

export function centreKind(type: string): string {
  return type === "cfa" ? "Centre de formation d'apprentis" : type === "cfa_of" ? "CFA & organisme de formation" : "Organisme de formation";
}

export function fundingLabel(key: string): string {
  if (key === "apprentissage") return "Apprentissage";
  const short: Record<string, string> = { opco: "OPCO", cpf: "CPF", region: "Région Réunion", france_travail: "France Travail", agefiph: "Agefiph", entreprise: "Entreprise", personnel: "Personnel" };
  return short[key] ?? (FUNDINGS as Record<string, string>)[key] ?? key;
}

export function levelLabel(level: number | null | undefined): string | null {
  if (!level) return null;
  return `Niveau ${level}`;
}
export function levelLong(level: number | null | undefined): string | null {
  if (!level) return null;
  return (NIVEAUX as Record<number, string>)[level] ?? `Niveau ${level}`;
}

export function kindModes(kind: string): string[] {
  return kind === "apprentissage" ? ["Alternance"] : kind === "continue" ? ["Formation continue"] : ["Alternance", "Formation continue"];
}

export type SessionInfo = {
  id: string; name: string; startDate: string; endDate: string; status: string; capacity: number; enrolled: number; placesLeft: number; city: string | null;
};
export type CatalogueItem = typeof formation.$inferSelect & { sessions: SessionInfo[]; next: SessionInfo | null; cities: string[] };

/** Formations publiées avec leurs sessions ouvertes (places restantes calculées). */
export const listCatalogue = cache(async (orgId: string): Promise<CatalogueItem[]> => {
  const forms = await db.select().from(formation)
    .where(and(eq(formation.organizationId, orgId), eq(formation.published, true)))
    .orderBy(sql`${formation.featured} desc`, asc(formation.title));
  if (!forms.length) return [];
  const sessions = await db
    .select({ s: trainingSession, city: site.city })
    .from(trainingSession)
    .leftJoin(site, eq(site.id, trainingSession.siteId))
    .where(and(
      eq(trainingSession.organizationId, orgId),
      inArray(trainingSession.formationId, forms.map((f) => f.id)),
      inArray(trainingSession.status, ["ouverte", "planifiee"]),
      sql`${trainingSession.endDate} >= ${reunionYmd()}`,
    ))
    .orderBy(asc(trainingSession.startDate));
  const counts = sessions.length
    ? await db.select({ sessionId: learner.sessionId, n: count() }).from(learner)
      .where(and(eq(learner.organizationId, orgId), inArray(learner.sessionId, sessions.map((s) => s.s.id))))
      .groupBy(learner.sessionId)
    : [];
  const enrolledBy = new Map(counts.map((c) => [c.sessionId, Number(c.n)]));
  const sites = await db.select().from(site).where(eq(site.organizationId, orgId));
  const cityOf = new Map(sites.map((s) => [s.id, s.city]));
  return forms.map((f) => {
    const ss: SessionInfo[] = sessions.filter((s) => s.s.formationId === f.id).map(({ s, city }) => {
      const enrolled = enrolledBy.get(s.id) ?? 0;
      return { id: s.id, name: s.name, startDate: s.startDate, endDate: s.endDate, status: s.status, capacity: s.capacity, enrolled, placesLeft: Math.max(0, s.capacity - enrolled), city };
    });
    const cities = Array.from(new Set([...(ss.map((s) => s.city).filter(Boolean) as string[]), ...f.siteIds.map((id) => cityOf.get(id)).filter(Boolean) as string[]]));
    return { ...f, sessions: ss, next: ss[0] ?? null, cities };
  });
});

export async function getFormationBySlug(orgId: string, slug: string) {
  const all = await listCatalogue(orgId);
  return all.find((f) => f.slug === slug) ?? null;
}

/** Offres d'alternance ouvertes (avec l'entreprise), éventuellement pour une formation. */
export async function listOffers(orgId: string, formationId?: string) {
  return db
    .select({ o: jobOffer, c: company, f: { id: formation.id, title: formation.title, slug: formation.slug, rhythm: formation.rhythm } })
    .from(jobOffer)
    .innerJoin(company, eq(company.id, jobOffer.companyId))
    .leftJoin(formation, eq(formation.id, jobOffer.formationId))
    .where(and(eq(jobOffer.organizationId, orgId), eq(jobOffer.status, "ouverte"), formationId ? eq(jobOffer.formationId, formationId) : undefined))
    .orderBy(asc(jobOffer.startDate));
}

/** Indicateurs de résultats (Qualiopi, indicateur 2) agrégés sur le catalogue. */
export function aggregateIndicators(items: Array<{ indicators: typeof formation.$inferSelect["indicators"] }>) {
  const keys = ["reussite", "satisfaction", "insertion", "abandon"] as const;
  const out: Partial<Record<(typeof keys)[number], number>> = {};
  for (const k of keys) {
    const vals = items.map((i) => i.indicators?.[k]).filter((v): v is number => typeof v === "number");
    if (vals.length) out[k] = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  }
  const annees = items.map((i) => i.indicators?.annee).filter((v): v is number => typeof v === "number");
  return { ...out, annee: annees.length ? Math.max(...annees) : null, n: items.length };
}

/* ------------------------------------------------------------------ *
 * Statistiques de fréquentation (page_view, agrégé par jour)
 * ------------------------------------------------------------------ */

function sourceOf(referer: string | null, utm: string | null): string {
  if (utm) return utm.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 30) || "direct";
  if (!referer) return "direct";
  try {
    const h = new URL(referer).hostname;
    if (/google\./.test(h)) return "google";
    if (/facebook\.|fb\./.test(h)) return "facebook";
    if (/instagram\./.test(h)) return "instagram";
    if (/francetravail|pole-emploi/.test(h)) return "france_travail";
    if (/localhost|trame/.test(h)) return "direct";
    return "autre";
  } catch {
    return "direct";
  }
}

/**
 * Compte une vue (après la réponse). `hdrs` doit être lu AVANT l'appel
 * (headers() n'est pas disponible dans after() côté Server Component).
 */
export function trackPageView(orgId: string, path: string, hdrs: Headers, utm?: string | null) {
  const ua = hdrs.get("user-agent") ?? "";
  if (/bot|crawl|spider|curl|wget|headless|lighthouse/i.test(ua) && !/trame-test/i.test(ua)) return;
  const device = /Mobi|Android|iPhone|iPad/i.test(ua) ? "mobile" : "desktop";
  const source = sourceOf(hdrs.get("referer"), utm ?? null);
  const day = reunionYmd();
  after(async () => {
    try {
      const where = and(eq(pageView.organizationId, orgId), eq(pageView.path, path), eq(pageView.day, day), eq(pageView.source, source), eq(pageView.device, device));
      const updated = await db.update(pageView).set({ count: sql`${pageView.count} + 1` }).where(where).returning({ id: pageView.id });
      if (!updated.length) await db.insert(pageView).values({ organizationId: orgId, path, day, source, device, count: 1 });
    } catch (e) {
      console.warn("[catalogue] vue non comptée", (e as Error).message);
    }
  });
}
