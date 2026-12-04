"use server";
import { fullName } from "@trame/core";
import { and, company, db, desc, eq, formation, ilike, isNull, learner, notification, or } from "@trame/db";
import { refresh } from "next/cache";
import { orgForApi } from "@/lib/session";

export type SearchHit = { kind: "apprenant" | "entreprise" | "formation"; id: string; title: string; sub: string; href: string };

/** Recherche globale (⌘K) : apprenants, entreprises, formations de l'espace courant. */
export async function searchAll(q: string): Promise<SearchHit[]> {
  const ctx = await orgForApi("staff");
  if (!ctx) return [];
  const term = q.trim().slice(0, 80);
  if (term.length < 2) return [];
  const like = `%${term.replace(/[%_]/g, "")}%`;
  const org = ctx.org.id;
  const [ls, cs, fs] = await Promise.all([
    db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, email: learner.email, city: learner.city, step: learner.filStep })
      .from(learner)
      .where(and(eq(learner.organizationId, org), or(ilike(learner.firstName, like), ilike(learner.lastName, like), ilike(learner.email, like))))
      .orderBy(learner.lastName).limit(6),
    db.select({ id: company.id, name: company.name, city: company.city, sector: company.sector })
      .from(company).where(and(eq(company.organizationId, org), ilike(company.name, like))).orderBy(company.name).limit(4),
    db.select({ id: formation.id, title: formation.title, domain: formation.domain })
      .from(formation).where(and(eq(formation.organizationId, org), ilike(formation.title, like))).orderBy(formation.title).limit(4),
  ]);
  return [
    ...ls.map((l) => ({ kind: "apprenant" as const, id: l.id, title: fullName(l), sub: [l.email, l.city].filter(Boolean).join(" · "), href: `/app/apprenants/${l.id}` })),
    ...cs.map((c) => ({ kind: "entreprise" as const, id: c.id, title: c.name, sub: [c.sector, c.city].filter(Boolean).join(" · "), href: `/app/entreprises/${c.id}` })),
    ...fs.map((f) => ({ kind: "formation" as const, id: f.id, title: f.title, sub: f.domain, href: `/app/catalogue/${f.id}` })),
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
