import { COMMUNES_REUNION } from "@trame/core";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createCheckout, isPaidPlan, stripe, type CheckoutRequest } from "@/lib/public/stripe";
import { getSession, orgForApi } from "@/lib/session";

export const dynamic = "force-dynamic";

const nouveauSchema = z.object({
  centre: z.string().trim().min(2, "centre").max(80, "centre"),
  type: z.enum(["cfa", "of", "cfa_of"], { message: "type" }),
  ville: z.string().refine((v) => COMMUNES_REUNION.some((c) => c.name === v), "ville"),
  nom: z.string().trim().min(2, "nom").max(120, "nom"),
  email: z.string().trim().toLowerCase().email("email"),
});

const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 10) return true;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

/**
 * Démarre un abonnement Stripe Checkout (Essentiel ou Pro, mensuel, TVA DOM 8,5 %).
 * - formulaire HTML (page /abonnement) : réponse 303 vers la page de paiement Stripe ;
 * - JSON : `{ url }`.
 * Mode « upgrade » : réservé au propriétaire ou à la direction de l'espace actif.
 */
export async function POST(req: NextRequest) {
  const isJson = (req.headers.get("content-type") ?? "").includes("application/json");
  const raw: Record<string, string> = {};
  try {
    if (isJson) {
      const body = (await req.json()) as Record<string, unknown>;
      for (const [k, v] of Object.entries(body ?? {})) if (typeof v === "string") raw[k] = v;
    } else {
      const form = await req.formData();
      for (const [k, v] of form.entries()) if (typeof v === "string") raw[k] = v;
    }
  } catch {
    return NextResponse.json({ error: "Requête illisible." }, { status: 400 });
  }

  const plan = raw.plan;
  const back = (erreur: string, champ?: string) => {
    if (isJson) return NextResponse.json({ error: erreur, champ }, { status: erreur === "connexion" ? 401 : erreur === "droits" ? 403 : erreur === "stripe" ? 503 : 400 });
    const u = new URL("/abonnement", req.url);
    if (isPaidPlan(plan)) u.searchParams.set("plan", plan);
    u.searchParams.set("erreur", erreur);
    if (champ) u.searchParams.set("champ", champ);
    for (const k of ["centre", "type", "ville", "nom", "email"]) if (raw[k]) u.searchParams.set(k, raw[k].slice(0, 120));
    return NextResponse.redirect(u, 303);
  };

  // Formulaire posté depuis un autre site : refusé.
  const origin = req.headers.get("origin");
  const sameOrigin = (() => { try { return !origin || new URL(origin).host === req.nextUrl.host; } catch { return false; } })();
  if (!sameOrigin) return NextResponse.json({ error: "Origine refusée." }, { status: 403 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  if (limited(ip)) return back("limite");
  if (!isPaidPlan(plan)) return back("offre");
  if (!stripe()) return back("stripe");

  let request: CheckoutRequest;
  if (raw.mode === "upgrade") {
    const ctx = await orgForApi(["owner", "direction"]);
    if (!ctx) return back((await getSession()) ? "droits" : "connexion");
    request = { mode: "upgrade", plan, orgId: ctx.org.id, orgName: ctx.org.name, owner: { name: ctx.user.name || ctx.user.email, email: ctx.user.email, userId: ctx.user.id } };
  } else {
    const session = await getSession();
    const parsed = nouveauSchema.safeParse({
      centre: raw.centre ?? "", type: raw.type, ville: raw.ville ?? "",
      nom: session ? session.user.name || session.user.email : raw.nom ?? "",
      email: session ? session.user.email : raw.email ?? "",
    });
    if (!parsed.success) return back("champ", String(parsed.error.issues[0]?.message ?? ""));
    const d = parsed.data;
    request = { mode: "nouveau", plan, centre: { name: d.centre, type: d.type, city: d.ville }, owner: { name: d.nom, email: d.email, userId: session?.user.id ?? null } };
  }

  try {
    const { url } = await createCheckout(request);
    return isJson ? NextResponse.json({ url }) : NextResponse.redirect(url, 303);
  } catch (e) {
    console.error("[trame:stripe] checkout", e instanceof Error ? e.message : e);
    return back("stripe");
  }
}
