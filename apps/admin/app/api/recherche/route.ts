import { db, eq, ilike, licence, or, organization, platformInvoice, supportTicket, tenant, user, sql } from "@trame/db";
import { consoleForApi } from "@/lib/session";
import { planLabel, statusLabel, TYPE_SHORT } from "@/lib/labels";

type Hit = { kind: "espace" | "utilisateur" | "licence" | "facture" | "ticket"; title: string; sub?: string; href: string };

/** Recherche globale (⌘K) : espaces, utilisateurs, licences, factures, tickets. */
export async function GET(req: Request) {
  const ctx = await consoleForApi();
  if (!ctx) return Response.json({ message: "Session console requise." }, { status: 401 });
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return Response.json({ hits: [] });
  const like = `%${q.replace(/[%_]/g, "\\$&")}%`;
  const num = Number(q.replace(/^#/, ""));

  const [orgs, users, keys, invoices, tickets] = await Promise.all([
    db.select({ id: organization.id, name: organization.name, slug: organization.slug, city: tenant.city, plan: tenant.plan, status: tenant.status, type: tenant.type })
      .from(organization).leftJoin(tenant, eq(tenant.id, organization.id))
      .where(or(ilike(organization.name, like), ilike(organization.slug, like), ilike(tenant.siret, like), ilike(tenant.nda, like), ilike(tenant.city, like))).limit(6),
    db.select({ id: user.id, name: user.name, email: user.email, role: user.role, orgId: sql<string | null>`(select m.organization_id from member m where m.user_id = ${user.id} order by (m.role = 'owner') desc limit 1)` })
      .from(user).where(or(ilike(user.name, like), ilike(user.email, like))).limit(6),
    db.select({ id: licence.id, key: licence.key, plan: licence.plan, status: licence.status, org: organization.name })
      .from(licence).leftJoin(organization, eq(organization.id, licence.organizationId))
      .where(or(ilike(licence.key, like), ilike(licence.batchLabel, like))).limit(5),
    db.select({ id: platformInvoice.id, number: platformInvoice.number, label: platformInvoice.label, org: organization.name })
      .from(platformInvoice).leftJoin(organization, eq(organization.id, platformInvoice.organizationId))
      .where(or(ilike(platformInvoice.number, like), ilike(platformInvoice.label, like))).limit(5),
    db.select({ id: supportTicket.id, number: supportTicket.number, subject: supportTicket.subject, org: organization.name })
      .from(supportTicket).leftJoin(organization, eq(organization.id, supportTicket.organizationId))
      .where(Number.isFinite(num) && num > 0 ? or(ilike(supportTicket.subject, like), eq(supportTicket.number, num)) : ilike(supportTicket.subject, like)).limit(5),
  ]);

  const hits: Hit[] = [
    ...orgs.map((o) => ({ kind: "espace" as const, title: o.name, sub: [o.slug + ".trame.re", o.type ? TYPE_SHORT[o.type] : null, o.city, o.plan ? planLabel(o.plan) : null, o.status ? statusLabel(o.status) : null].filter(Boolean).join(" · "), href: `/espaces/${o.id}` })),
    ...users.map((u) => ({ kind: "utilisateur" as const, title: u.name, sub: `${u.email}${u.role === "superadmin" || u.role === "support" ? ` · équipe trame (${u.role})` : ""}`, href: u.orgId ? `/espaces/${u.orgId}?onglet=membres` : "/securite" })),
    ...keys.map((k) => ({ kind: "licence" as const, title: k.key, sub: [planLabel(k.plan), k.org ?? "non attribuée", k.status].join(" · "), href: `/licences?q=${encodeURIComponent(k.key)}` })),
    ...invoices.map((i) => ({ kind: "facture" as const, title: i.number, sub: `${i.org ?? ""} · ${i.label}`, href: `/revenus?q=${encodeURIComponent(i.number)}` })),
    ...tickets.map((t) => ({ kind: "ticket" as const, title: `#${t.number} · ${t.subject}`, sub: t.org ?? undefined, href: `/support?ticket=${t.id}` })),
  ];
  return Response.json({ hits });
}
