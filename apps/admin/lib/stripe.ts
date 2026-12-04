import "server-only";
import { env } from "@trame/env";
import Stripe from "stripe";

export type StripeSnapshot =
  | { configured: false }
  | { configured: true; ok: false; error: string; testMode: boolean }
  | {
      configured: true; ok: true; testMode: boolean;
      available: { amount: number; currency: string }[];
      pending: { amount: number; currency: string }[];
      payments: { id: string; amount: number; currency: string; status: string; paid: boolean; refunded: boolean; created: Date; description: string | null; email: string | null; method: string | null }[];
    };

const withTimeout = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, rej) => setTimeout(() => rej(new Error("délai dépassé")), ms))]);

/** Solde et derniers paiements Stripe (lecture seule ; clé de test en développement). */
export async function stripeSnapshot(): Promise<StripeSnapshot> {
  const key = env.STRIPE_SECRET_KEY;
  if (!key) return { configured: false };
  const testMode = env.stripeTestMode;
  try {
    const stripe = new Stripe(key, { maxNetworkRetries: 0, timeout: 5000 });
    const [balance, charges] = await withTimeout(Promise.all([stripe.balance.retrieve(), stripe.charges.list({ limit: 8 })]), 6000);
    return {
      configured: true, ok: true, testMode,
      available: balance.available.map((b) => ({ amount: b.amount, currency: b.currency })),
      pending: balance.pending.map((b) => ({ amount: b.amount, currency: b.currency })),
      payments: charges.data.map((c) => ({
        id: c.id, amount: c.amount, currency: c.currency, status: c.status, paid: c.paid, refunded: c.refunded, created: new Date(c.created * 1000),
        description: c.description, email: c.billing_details?.email ?? c.receipt_email ?? null, method: c.payment_method_details?.type ?? null,
      })),
    };
  } catch (e) {
    return { configured: true, ok: false, testMode, error: e instanceof Error ? e.message : "Erreur inconnue" };
  }
}
