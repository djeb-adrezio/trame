import { initiales, roleLabel } from "@trame/core";
import { and, asc, company, count, db, eq, isNull, member, message, ne, notification, or, organization, tenant } from "@trame/db";
import { apiContext, apprenticesOf, learnerOf } from "@/lib/api/context";
import { handle, ok } from "@/lib/api/http";
import { absoluteUrl } from "@/lib/brand/assets";
import { areaForRole, learnerProfile } from "@/lib/api/people";
import type { MeResponse } from "@/lib/api/types";

/** GET /api/v1/me — utilisateur, espace actif, rôle et espaces disponibles. */
export const GET = handle(async () => {
  const ctx = await apiContext();

  const rows = await db
    .select({ orgId: organization.id, name: organization.name, slug: organization.slug, role: member.role, city: tenant.city, type: tenant.type, status: tenant.status })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .innerJoin(tenant, eq(tenant.id, organization.id))
    .where(eq(member.userId, ctx.user.id))
    .orderBy(asc(organization.name));

  const l = ctx.role === "apprenant" || ctx.role === "candidat" ? await learnerOf(ctx) : null;

  let tutorInfo: MeResponse["tutor"] = null;
  if (ctx.role === "tuteur") {
    const { tutors, apprentices } = await apprenticesOf(ctx);
    if (tutors[0]) {
      const [c] = await db.select({ name: company.name, city: company.city }).from(company).where(and(eq(company.id, tutors[0].companyId), eq(company.organizationId, ctx.org.id))).limit(1);
      tutorInfo = { companyName: c?.name ?? "Votre entreprise", city: c?.city ?? null, apprentices: apprentices.length };
    }
  }

  const [notif] = await db
    .select({ n: count() })
    .from(notification)
    .where(and(eq(notification.userId, ctx.user.id), isNull(notification.readAt), or(eq(notification.organizationId, ctx.org.id), isNull(notification.organizationId))));

  const toMe = l ? or(eq(message.toUserId, ctx.user.id), eq(message.toLearnerId, l.id)) : eq(message.toUserId, ctx.user.id);
  const [msg] = await db
    .select({ n: count() })
    .from(message)
    .where(and(eq(message.organizationId, ctx.org.id), isNull(message.readAt), toMe, or(isNull(message.fromUserId), ne(message.fromUserId, ctx.user.id))));

  const body: MeResponse = {
    user: { id: ctx.user.id, name: ctx.user.name, email: ctx.user.email, image: ctx.user.image ?? null, initials: initiales(ctx.user.name) },
    org: { id: ctx.org.id, name: ctx.org.name, slug: ctx.org.slug, logo: absoluteUrl(ctx.org.logo), type: ctx.tenant.type, city: ctx.tenant.city, tagline: ctx.tenant.tagline },
    role: ctx.role,
    roleLabel: roleLabel(ctx.role),
    area: areaForRole(ctx.role),
    memberships: rows
      .filter((r) => r.status !== "suspendu")
      .map((r) => ({ organizationId: r.orgId, name: r.name, slug: r.slug, role: r.role, roleLabel: roleLabel(r.role), city: r.city, type: r.type, active: r.orgId === ctx.org.id })),
    learner: l ? await learnerProfile(ctx.org.id, l) : null,
    tutor: tutorInfo,
    unreadNotifications: notif?.n ?? 0,
    unreadMessages: msg?.n ?? 0,
  };
  return ok(body);
});
