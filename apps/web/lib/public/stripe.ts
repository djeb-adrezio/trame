import "server-only";
import { DEFAULT_MODULES, PLANS, type Plan } from "@trame/core";
import { and, auditLog, db, eq, organization, sql, tenant } from "@trame/db";
import { env } from "@trame/env";
import Stripe from "stripe";
import { provisionTenant, type CentreType } from "./tenants";

/** Offres payables en ligne (Réseau : sur devis). */
export const PAID_PLANS = ["essentiel", "pro"] as const;
export type PaidPlan = (typeof PAID_PLANS)[number];
export const isPaidPlan = (p: unknown): p is PaidPlan => typeof p === "string" && (PAID_PLANS as readonly string[]).includes(p);

/** TVA applicable dans les DOM (taux normal Guadeloupe, Martinique, La Réunion). */
export const TVA_DOM_PERCENT = 8.5;
export const STRIPE_AUDIT_ACTION = "Abonnement Stripe confirmé";

let client: Stripe | null = null;
/** Client Stripe (clé lue dans l'environnement), ou null si Stripe n'est pas configuré. */
export function stripe(): Stripe | null {
  const key = env.STRIPE_SECRET_KEY;
  if (!key) return null;
  client ??= new Stripe(key, { appInfo: { name: "trame" }, maxNetworkRetries: 2 });
  return client;
}

const lookupKey = (plan: PaidPlan) => `trame_${plan}_mensuel_ht_v1`;
const priceCache = new Map<PaidPlan, string>();
let taxRateCache: string | null = null;

/**
 * Prix mensuel HT de l'offre : retrouvé par `lookup_key`, sinon créé
 * (produit + prix récurrent, TVA en sus). Renvoie null si la création échoue,
 * auquel cas le Checkout utilise `price_data`.
 */
export async function ensurePrice(s: Stripe, plan: PaidPlan): Promise<string | null> {
  const cached = priceCache.get(plan);
  if (cached) return cached;
  const key = lookupKey(plan);
  try {
    const found = await s.prices.list({ lookup_keys: [key], active: true, limit: 1 });
    if (found.data[0]) { priceCache.set(plan, found.data[0].id); return found.data[0].id; }
    const p = PLANS[plan];
    const price = await s.prices.create({
      currency: "eur",
      unit_amount: p.priceCents,
      recurring: { interval: "month" },
      tax_behavior: "exclusive",
      lookup_key: key,
      transfer_lookup_key: true,
      nickname: `trame ${p.label} — mensuel HT`,
      product_data: { name: `trame ${p.label}`, metadata: { trame_plan: plan } },
      metadata: { trame_plan: plan },
    });
    priceCache.set(plan, price.id);
    return price.id;
  } catch (e) {
    console.error("[trame:stripe] prix", plan, e instanceof Error ? e.message : e);
    return null;
  }
}

/** Taux de TVA DOM 8,5 % (exclusif), retrouvé par métadonnée ou créé une fois. */
export async function ensureTaxRate(s: Stripe): Promise<string | null> {
  if (taxRateCache) return taxRateCache;
  try {
    for await (const r of s.taxRates.list({ active: true, limit: 100 })) {
      if (r.metadata?.trame === "tva_dom_85" || (Number(r.percentage) === TVA_DOM_PERCENT && !r.inclusive && /TVA/i.test(r.display_name))) {
        taxRateCache = r.id;
        return r.id;
      }
    }
    const created = await s.taxRates.create({
      display_name: "TVA",
      description: "TVA DOM — taux normal 8,5 % (La Réunion)",
      jurisdiction: "La Réunion",
      country: "RE",
      percentage: TVA_DOM_PERCENT,
      inclusive: false,
      tax_type: "vat",
      metadata: { trame: "tva_dom_85" },
    });
    taxRateCache = created.id;
    return created.id;
  } catch (e) {
    console.error("[trame:stripe] taux de TVA", e instanceof Error ? e.message : e);
    return null;
  }
}

export type CheckoutRequest =
  | { mode: "nouveau"; plan: PaidPlan; centre: { name: string; type: CentreType; city: string }; owner: { name: string; email: string; userId?: string | null } }
  | { mode: "upgrade"; plan: PaidPlan; orgId: string; orgName: string; owner: { name: string; email: string; userId: string } };

/** Crée la session Stripe Checkout (abonnement mensuel) et renvoie son URL de paiement. */
export async function createCheckout(req: CheckoutRequest): Promise<{ url: string; id: string }> {
  const s = stripe();
  if (!s) throw new Error("Stripe n'est pas configuré (STRIPE_SECRET_KEY manquante).");
  const p = PLANS[req.plan];
  const [priceId, taxRate] = await Promise.all([ensurePrice(s, req.plan), ensureTaxRate(s)]);
  const metadata: Record<string, string> = {
    trame_mode: req.mode,
    trame_plan: req.plan,
    owner_name: req.owner.name.slice(0, 200),
    owner_email: req.owner.email,
    owner_user_id: req.owner.userId ?? "",
    ...(req.mode === "nouveau"
      ? { centre_name: req.centre.name.slice(0, 200), centre_type: req.centre.type, centre_city: req.centre.city }
      : { organization_id: req.orgId, centre_name: req.orgName.slice(0, 200) }),
  };
  const base = env.WEB_URL.replace(/\/$/, "");
  const session = await s.checkout.sessions.create({
    mode: "subscription",
    locale: "fr",
    customer_email: req.owner.email,
    client_reference_id: req.mode === "upgrade" ? req.orgId : undefined,
    line_items: [{
      quantity: 1,
      ...(priceId
        ? { price: priceId }
        : { price_data: { currency: "eur", unit_amount: p.priceCents, recurring: { interval: "month" }, tax_behavior: "exclusive", product_data: { name: `trame ${p.label}` } } }),
      ...(taxRate ? { tax_rates: [taxRate] } : {}),
    }],
    allow_promotion_codes: true,
    billing_address_collection: "required",
    tax_id_collection: { enabled: true },
    metadata,
    subscription_data: { metadata, description: `Abonnement trame ${p.label} — ${metadata.centre_name}` },
    success_url: `${base}/abonnement/succes?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/tarifs?annule=1`,
  });
  if (!session.url) throw new Error("Stripe n'a pas renvoyé d'URL de paiement.");
  return { url: session.url, id: session.id };
}

/** La session est-elle réglée ? (abonnement payé ou sans paiement immédiat, ex. code promo 100 %) */
export function isCheckoutPaid(cs: Stripe.Checkout.Session): boolean {
  return cs.mode === "subscription" && cs.status === "complete" && (cs.payment_status === "paid" || cs.payment_status === "no_payment_required");
}

export type ProvisionResult = { orgId: string; slug: string; name: string; email: string; plan: PaidPlan; created: boolean; already: boolean };

/**
 * Applique une session Checkout payée : crée l'espace ou passe l'espace existant
 * à l'offre payée. Idempotent (verrou consultatif + journal) : la page de succès
 * et le webhook peuvent l'appeler tous les deux sans double effet.
 */
export async function provisionFromCheckout(cs: Stripe.Checkout.Session, ip?: string | null): Promise<ProvisionResult> {
  if (!isCheckoutPaid(cs)) throw new Error("Session Stripe non réglée.");
  const m = cs.metadata ?? {};
  const plan = m.trame_plan;
  if (!isPaidPlan(plan)) throw new Error("Offre inconnue dans la session Stripe.");
  const email = (m.owner_email || cs.customer_details?.email || cs.customer_email || "").trim().toLowerCase();
  if (!email) throw new Error("Adresse du client absente de la session Stripe.");
  const customer = typeof cs.customer === "string" ? cs.customer : cs.customer?.id ?? null;
  const subscription = typeof cs.subscription === "string" ? cs.subscription : cs.subscription?.id ?? null;
  const p = PLANS[plan];
  const note = `Stripe ${env.stripeTestMode ? "(test) " : ""}· session ${cs.id} · client ${customer ?? "—"} · abonnement ${subscription ?? "—"}`;

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`stripe:${cs.id}`}))`);
    const [done] = await tx.select({ orgId: auditLog.organizationId, meta: auditLog.meta }).from(auditLog)
      .where(and(eq(auditLog.action, STRIPE_AUDIT_ACTION), sql`${auditLog.meta}->>'checkoutSessionId' = ${cs.id}`)).limit(1);
    if (done?.orgId) {
      const [o] = await tx.select({ slug: organization.slug, name: organization.name }).from(organization).where(eq(organization.id, done.orgId)).limit(1);
      return { orgId: done.orgId, slug: o?.slug ?? "", name: o?.name ?? "", email, plan, created: (done.meta as { created?: boolean } | null)?.created ?? false, already: true };
    }

    let result: ProvisionResult;
    if (m.trame_mode === "upgrade" && m.organization_id) {
      const [t] = await tx.select().from(tenant).where(eq(tenant.id, m.organization_id)).limit(1);
      if (!t) throw new Error("Espace introuvable pour cette session Stripe.");
      const modules = Array.from(new Set([...(t.modules ?? []), ...DEFAULT_MODULES[plan]]));
      await tx.update(tenant).set({
        plan, status: "actif", trialEndsAt: null, modules,
        quotaLearners: Math.max(t.quotaLearners, p.learners), quotaSeats: Math.max(t.quotaSeats, p.seats), boostQuota: Math.max(t.boostQuota, p.boost),
        mrrCents: p.priceCents,
        internalNote: [t.internalNote, note].filter(Boolean).join("\n"),
      }).where(eq(tenant.id, t.id));
      const [o] = await tx.select({ slug: organization.slug, name: organization.name }).from(organization).where(eq(organization.id, t.id)).limit(1);
      result = { orgId: t.id, slug: o?.slug ?? "", name: o?.name ?? "", email, plan, created: false, already: false };
    } else {
      const type = (["cfa", "of", "cfa_of"] as const).find((x) => x === m.centre_type) ?? "of";
      const created = await provisionTenant(tx, {
        name: (m.centre_name || "Mon centre").slice(0, 80), type, city: m.centre_city || "", plan,
        owner: { userId: m.owner_user_id || undefined, name: m.owner_name || cs.customer_details?.name || email, email },
        actorLabel: m.owner_name || email, ip, internalNote: note, meta: { origine: "Stripe Checkout", checkoutSessionId: cs.id },
      });
      result = { orgId: created.orgId, slug: created.slug, name: created.name, email, plan, created: true, already: false };
    }

    await tx.insert(auditLog).values({
      organizationId: result.orgId, actorLabel: m.owner_name || email, action: STRIPE_AUDIT_ACTION,
      target: `Offre ${p.label} — ${result.name}`, ip: ip ?? null,
      meta: { checkoutSessionId: cs.id, customer, subscription, plan, amountTotal: cs.amount_total, currency: cs.currency, created: result.created, test: env.stripeTestMode },
    });
    return result;
  });
}
