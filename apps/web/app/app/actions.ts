"use server";
import { CONTRACT_STATUSES, CONTRACT_TYPES, fullName } from "@trame/core";
import { and, company, contract, db, desc, eq, formation, ilike, isNull, jobOffer, learner, notification, or, sql, trainingSession } from "@trame/db";
import { refresh } from "next/cache";
import { orgForApi } from "@/lib/session";

export type SearchKind = "apprenant" | "entreprise" | "contrat" | "formation" | "session" | "offre";
export type SearchHit = { kind: SearchKind; id: string; title: string; sub: string; href: string };

/**
 * Recherche globale (⌘K / Ctrl K) dans l'espace courant : apprenants, entreprises, contrats,
 * formations, promotions et offres d'alternance. Les résultats respectent les modules actifs.
 */
export async function searchAll(q: string): Promise<SearchHit[]> {
  const ctx = await orgForApi("staff");
  if (!ctx) return [];
  const term = q.trim().slice(0, 80);
  if (term.length < 2) return [];
  const like = `%${term.replace(/[%_]/g, "")}%`;
  const org = ctx.org.id;
  const modules = ctx.tenant.modules ?? [];
  const cfa = ctx.tenant.type !== "of";
  const learnerName = sql<string>`(${learner.firstName} || ' ' || ${learner.lastName})`;
  const learnerNameRev = sql<string>`(${learner.lastName} || ' ' || ${learner.firstName})`;
  const [ls, cs, ks, fs, ss, os] = await Promise.all([
    db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, email: learner.email, city: learner.city })
      .from(learner)
      .where(and(eq(learner.organizationId, org), or(ilike(learnerName, like), ilike(learnerNameRev, like), ilike(learner.email, like), ilike(learner.phone, like))))
      .orderBy(learner.lastName).limit(6),
    db.select({ id: company.id, name: company.name, city: company.city, sector: company.sector })
      .from(company).where(and(eq(company.organizationId, org), or(ilike(company.name, like), ilike(company.siret, like)))).orderBy(company.name).limit(4),
    modules.includes("contrats")
      ? db.select({ id: contract.id, type: contract.type, status: contract.status, firstName: learner.firstName, lastName: learner.lastName, companyName: company.name, depositRef: contract.depositRef })
        .from(contract)
        .innerJoin(learner, eq(learner.id, contract.learnerId))
        .leftJoin(company, eq(company.id, contract.companyId))
        .where(and(eq(contract.organizationId, org), or(ilike(learnerName, like), ilike(learnerNameRev, like), ilike(company.name, like), ilike(contract.depositRef, like), ilike(contract.funder, like))))
        .orderBy(desc(contract.createdAt)).limit(4)
      : Promise.resolve([]),
    db.select({ id: formation.id, title: formation.title, domain: formation.domain })
      .from(formation).where(and(eq(formation.organizationId, org), or(ilike(formation.title, like), ilike(formation.rncpCode, like)))).orderBy(formation.title).limit(4),
    db.select({ id: trainingSession.id, name: trainingSession.name, formationTitle: formation.title })
      .from(trainingSession).innerJoin(formation, eq(formation.id, trainingSession.formationId))
      .where(and(eq(trainingSession.organizationId, org), or(ilike(trainingSession.name, like), ilike(formation.title, like)))).orderBy(desc(trainingSession.startDate)).limit(4),
    cfa
      ? db.select({ id: jobOffer.id, title: jobOffer.title, companyName: company.name, city: jobOffer.city })
        .from(jobOffer).innerJoin(company, eq(company.id, jobOffer.companyId))
        .where(and(eq(jobOffer.organizationId, org), eq(jobOffer.status, "ouverte"), or(ilike(jobOffer.title, like), ilike(company.name, like))))
        .orderBy(jobOffer.title).limit(3)
      : Promise.resolve([]),
  ]);
  const catalogue = modules.includes("catalogue");
  return [
    ...ls.map((l) => ({ kind: "apprenant" as const, id: l.id, title: fullName(l), sub: [l.email, l.city].filter(Boolean).join(" · "), href: `/app/apprenants/${l.id}` })),
    ...cs.map((c) => ({ kind: "entreprise" as const, id: c.id, title: c.name, sub: [c.sector, c.city].filter(Boolean).join(" · "), href: `/app/entreprises/${c.id}` })),
    ...ks.map((k) => ({
      kind: "contrat" as const, id: k.id, title: `${fullName(k)}${k.companyName ? ` — ${k.companyName}` : ""}`,
      sub: [CONTRACT_TYPES[k.type as keyof typeof CONTRACT_TYPES] ?? k.type, CONTRACT_STATUSES[k.status as keyof typeof CONTRACT_STATUSES] ?? k.status].join(" · "),
      href: `/app/contrats/${k.id}`,
    })),
    ...fs.map((f) => ({ kind: "formation" as const, id: f.id, title: f.title, sub: f.domain, href: catalogue ? `/app/catalogue/${f.id}` : `/app/promotions?formation=${f.id}` })),
    ...ss.map((s) => ({ kind: "session" as const, id: s.id, title: s.name, sub: s.formationTitle, href: `/app/promotions/${s.id}` })),
    ...os.map((o) => ({ kind: "offre" as const, id: o.id, title: o.title, sub: [o.companyName, o.city].filter(Boolean).join(" · "), href: `/app/offres/${o.id}` })),
  ];
}

/** Marque une notification (ou toutes) comme lue pour l'utilisateur courant. */
export async function markNotificationsRead(id?: string): Promise<void> {
  const ctx = await orgForApi("staff");
  if (!ctx) return;
  const mine = and(eq(notification.userId, ctx.user.id), isNull(notification.readAt), or(eq(notification.organizationId, ctx.org.id), isNull(notification.organizationId)));
  await db.update(notification).set({ readAt: new Date() }).where(id ? and(mine, eq(notification.id, id)) : mine);
  refresh();
}

/** Dernières notifications (pour un rafraîchissement côté client). */
export async function latestNotifications() {
  const ctx = await orgForApi("staff");
  if (!ctx) return [];
  return db.select().from(notification)
    .where(and(eq(notification.userId, ctx.user.id), or(eq(notification.organizationId, ctx.org.id), isNull(notification.organizationId))))
    .orderBy(desc(notification.createdAt)).limit(12);
}
