import { and, asc, count, db, desc, eq, formation, gte, inArray, learner, organization, site, tenant, trainingSession } from "@trame/db";
import { z } from "zod";
import { ApiError, handle, notFound, ok } from "@/lib/api/http";
import { reunionYmd } from "@/lib/api/time";
import type { PublicCatalogueResponse, PublicFormation } from "@/lib/api/types";

const LEVELS: Record<number, string> = { 3: "CAP", 4: "Bac", 5: "Bac+2", 6: "Bac+3", 7: "Bac+5" };
const Slug = z.string().regex(/^[a-z0-9][a-z0-9-]{1,60}$/);

/**
 * GET /api/v1/public/catalogue/[slug] — catalogue public d'un centre (sans connexion) :
 * formations publiées, prochaines rentrées et places restantes, indicateurs de résultats.
 */
export const GET = handle(async (_req: Request, ctx: { params: Promise<{ slug: string }> }) => {
  const { slug } = await ctx.params;
  if (!Slug.safeParse(slug).success) throw new ApiError(400, "Identifiant de centre invalide.");

  const [o] = await db
    .select({ id: organization.id, name: organization.name, slug: organization.slug, t: tenant })
    .from(organization)
    .innerJoin(tenant, eq(tenant.id, organization.id))
    .where(eq(organization.slug, slug))
    .limit(1);
  if (!o || o.t.status === "suspendu") throw notFound("Centre de formation");

  const forms = await db
    .select()
    .from(formation)
    .where(and(eq(formation.organizationId, o.id), eq(formation.published, true)))
    .orderBy(desc(formation.featured), asc(formation.title));

  const today = reunionYmd();
  const sessions = forms.length
    ? await db
        .select({ s: trainingSession, city: site.city })
        .from(trainingSession)
        .leftJoin(site, eq(site.id, trainingSession.siteId))
        .where(and(eq(trainingSession.organizationId, o.id), inArray(trainingSession.formationId, forms.map((f) => f.id)), gte(trainingSession.startDate, today), inArray(trainingSession.status, ["ouverte", "planifiee"])))
        .orderBy(asc(trainingSession.startDate))
    : [];
  const filled = sessions.length
    ? await db
        .select({ sessionId: learner.sessionId, n: count() })
        .from(learner)
        .where(and(eq(learner.organizationId, o.id), inArray(learner.sessionId, sessions.map((s) => s.s.id))))
        .groupBy(learner.sessionId)
    : [];
  const sites = await db.select({ id: site.id, city: site.city }).from(site).where(eq(site.organizationId, o.id));

  const formations: PublicFormation[] = forms.map((f) => {
    const next = sessions.find((s) => s.s.formationId === f.id);
    const used = next ? (filled.find((x) => x.sessionId === next.s.id)?.n ?? 0) : 0;
    const cities = [...new Set(sites.filter((s) => f.siteIds.includes(s.id)).map((s) => s.city))];
    return {
      id: f.id,
      slug: f.slug,
      title: f.title,
      subtitle: f.subtitle,
      kind: f.kind,
      domain: f.domain,
      level: f.level,
      levelLabel: f.level ? (LEVELS[f.level] ?? `Niveau ${f.level}`) : null,
      rncpCode: f.rncpCode,
      certifier: f.certifier,
      durationHours: f.durationHours,
      durationLabel: f.durationLabel,
      rhythm: f.rhythm,
      objectives: f.objectives,
      prerequisites: f.prerequisites,
      audience: f.audience,
      programme: f.programme,
      methods: f.methods,
      evaluationMethods: f.evaluationMethods,
      accessDelay: f.accessDelay,
      accessibility: f.accessibility,
      outcomes: f.outcomes,
      priceCents: f.priceCents,
      priceLabel: f.priceLabel,
      fundings: f.fundings,
      cpf: f.fundings.includes("cpf"),
      cities: cities.length ? cities : o.t.city ? [o.t.city] : [],
      indicators: f.indicators ?? null,
      featured: f.featured,
      nextSession: next
        ? { id: next.s.id, name: next.s.name, startDate: next.s.startDate, city: next.city, placesLeft: Math.max(0, next.s.capacity - used) }
        : null,
    };
  });

  const body: PublicCatalogueResponse = {
    org: { name: o.name, slug: o.slug, city: o.t.city, tagline: o.t.tagline, phone: o.t.phone, email: o.t.email, handicapReferent: o.t.referents?.handicap ?? null },
    formations,
  };
  return ok(body);
});
