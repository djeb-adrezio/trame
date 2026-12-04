import "server-only";
import { DEFAULT_MODULES, PLANS, slugify, type Plan } from "@trame/core";
import { auditLog, db, eq, member, organization, site, sql, tenant, user } from "@trame/db";

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type CentreType = "cfa" | "of" | "cfa_of";

export const CENTRE_TYPES: { key: CentreType; label: string; hint: string }[] = [
  { key: "cfa", label: "CFA", hint: "Apprentissage : contrats, OPCO, maîtres d'apprentissage" },
  { key: "of", label: "Organisme de formation", hint: "Formation continue : conventions, CPF, France Travail" },
  { key: "cfa_of", label: "CFA et organisme de formation", hint: "Les deux activités dans le même espace" },
];

/** Slug libre dérivé du nom (« lekol-pro », « lekol-pro-2 »…). */
export async function uniqueSlug(tx: Tx, name: string): Promise<string> {
  const base = slugify(name).slice(0, 40).replace(/-+$/g, "") || "centre";
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const [hit] = await tx.select({ id: organization.id }).from(organization).where(eq(organization.slug, candidate)).limit(1);
    if (!hit) return candidate;
  }
  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

export type ProvisionInput = {
  name: string;
  type: CentreType;
  city: string;
  plan: Plan;
  owner: { userId?: string; name: string; email: string; phone?: string | null };
  actorLabel: string;
  ip?: string | null;
  /** Données ajoutées au journal (session Stripe, origine…). */
  meta?: Record<string, unknown>;
  internalNote?: string | null;
};

export type Provisioned = { orgId: string; slug: string; name: string; userId: string; userCreated: boolean };

/**
 * Crée un espace complet dans une transaction : organisation, paramètres (tenant),
 * site siège, adhésion « owner » et entrée de journal. Le propriétaire est
 * le compte indiqué, ou un compte retrouvé / créé à partir de son e-mail
 * (connexion ensuite par code ou lien magique).
 */
export async function provisionTenant(tx: Tx, input: ProvisionInput): Promise<Provisioned> {
  const p = PLANS[input.plan];
  const now = new Date();
  const email = input.owner.email.trim().toLowerCase();
  const orgId = crypto.randomUUID();
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`provision:${slugify(input.name)}`}))`);
  const slug = await uniqueSlug(tx, input.name);

  let userId = input.owner.userId ?? null;
  let userCreated = false;
  if (!userId) {
    const [u] = await tx.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
    userId = u?.id ?? null;
  }
  if (!userId) {
    userId = crypto.randomUUID();
    userCreated = true;
    await tx.insert(user).values({ id: userId, name: input.owner.name, email, emailVerified: false, role: "user", phone: input.owner.phone || null, createdAt: now, updatedAt: now });
  }

  await tx.insert(organization).values({ id: orgId, name: input.name, slug, createdAt: now });
  await tx.insert(tenant).values({
    id: orgId,
    type: input.type,
    plan: input.plan,
    status: input.plan === "essai" ? "essai" : "actif",
    hosting: input.plan === "reseau" ? "dedie" : "mutualise",
    city: input.city || null,
    email,
    phone: input.owner.phone || null,
    trialEndsAt: input.plan === "essai" ? new Date(now.getTime() + 14 * 86_400_000) : null,
    quotaLearners: p.learners || 2000,
    quotaSeats: p.seats || 200,
    boostQuota: p.boost || 30000,
    mrrCents: input.plan === "essai" ? 0 : p.priceCents,
    modules: [...DEFAULT_MODULES[input.plan]],
    internalNote: input.internalNote ?? null,
  });
  if (input.city) {
    await tx.insert(site).values({ organizationId: orgId, name: `Siège — ${input.city}`, city: input.city, isHeadquarters: true });
  }
  await tx.insert(member).values({ id: crypto.randomUUID(), organizationId: orgId, userId, role: "owner", createdAt: now });
  await tx.insert(auditLog).values({
    organizationId: orgId, actorUserId: userId, actorLabel: input.actorLabel,
    action: input.plan === "essai" ? "Création d'un espace d'essai" : `Création d'un espace (offre ${p.label})`,
    target: `${input.name} (${slug})`, ip: input.ip ?? null,
    meta: { plan: input.plan, type: input.type, city: input.city, ...input.meta },
  });
  return { orgId, slug, name: input.name, userId, userCreated };
}
