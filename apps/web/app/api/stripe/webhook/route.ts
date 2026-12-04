import { env } from "@trame/env";
import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { isCheckoutPaid, provisionFromCheckout, stripe } from "@/lib/public/stripe";

export const dynamic = "force-dynamic";

/**
 * Webhook Stripe. Inactif tant que STRIPE_WEBHOOK_SECRET (whsec_…) n'est pas défini :
 * en local, la page /abonnement/succes applique le paiement elle-même.
 */
export async function POST(req: NextRequest) {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) {
    return NextResponse.json({
      error: "Webhook Stripe désactivé : définissez STRIPE_WEBHOOK_SECRET (whsec_…) pour l'activer. En attendant, les abonnements sont appliqués par la page /abonnement/succes.",
    }, { status: 501 });
  }
  const s = stripe();
  if (!s) return NextResponse.json({ error: "Stripe n'est pas configuré (STRIPE_SECRET_KEY manquante)." }, { status: 501 });

  const signature = req.headers.get("stripe-signature");
  if (!signature) return NextResponse.json({ error: "Signature Stripe absente." }, { status: 400 });
  const body = await req.text();
  let event: Stripe.Event;
  try {
    event = s.webhooks.constructEvent(body, signature, secret);
  } catch (e) {
    console.warn("[trame:stripe] signature de webhook invalide", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Signature invalide." }, { status: 400 });
  }

  try {
    if (event.type === "checkout.session.completed" || event.type === "checkout.session.async_payment_succeeded") {
      const cs = event.data.object as Stripe.Checkout.Session;
      if (isCheckoutPaid(cs) && cs.metadata?.trame_plan) {
        const r = await provisionFromCheckout(cs, "stripe-webhook");
        return NextResponse.json({ received: true, organizationId: r.orgId, already: r.already });
      }
    }
    return NextResponse.json({ received: true, ignored: event.type });
  } catch (e) {
    console.error("[trame:stripe] webhook", event.type, e);
    // 500 : Stripe renverra l'événement plus tard.
    return NextResponse.json({ error: "Traitement impossible pour le moment." }, { status: 500 });
  }
}
