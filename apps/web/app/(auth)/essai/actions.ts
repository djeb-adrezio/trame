"use server";
import { layout, sendEmail } from "@trame/auth/email";
import { COMMUNES_REUNION } from "@trame/core";
import { db, eq, user } from "@trame/db";
import { env } from "@trame/env";
import { APIError } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { provisionTenant } from "@/lib/public/tenants";
import { getSession } from "@/lib/session";

export type TrialState = { ok: boolean; error?: string; fieldErrors?: Record<string, string>; step?: number };

const centreSchema = z.object({
  centre: z.string().trim().min(2, "Indiquez le nom du centre (2 caractères au moins).").max(80, "80 caractères au maximum."),
  type: z.enum(["cfa", "of", "cfa_of"], { message: "Choisissez le type de centre." }),
  ville: z.string().refine((v) => COMMUNES_REUNION.some((c) => c.name === v), "Choisissez la commune du siège."),
  telephone: z.string().trim().max(30, "Numéro trop long.").regex(/^[\d\s+().-]*$/, "Numéro de téléphone invalide.").optional(),
});
const accountSchema = z.object({
  prenom: z.string().trim().min(1, "Indiquez votre prénom.").max(60),
  nom: z.string().trim().min(1, "Indiquez votre nom.").max(60),
  email: z.string().trim().toLowerCase().email("Adresse e-mail invalide."),
  motdepasse: z.string().min(8, "8 caractères au minimum.").max(128, "128 caractères au maximum."),
});

const STEP_OF: Record<string, number> = { centre: 1, type: 1, ville: 1, telephone: 1, prenom: 2, nom: 2, email: 2, motdepasse: 2, cgu: 3 };

const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60 * 60_000);
  if (recent.length >= 5) return true;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function fieldErrors(issues: z.ZodIssue[]): TrialState {
  const fe: Record<string, string> = {};
  for (const i of issues) { const k = String(i.path[0] ?? ""); if (k && !fe[k]) fe[k] = i.message; }
  const step = Math.min(...Object.keys(fe).map((k) => STEP_OF[k] ?? 3));
  return { ok: false, error: "Certaines informations sont à corriger.", fieldErrors: fe, step };
}

/**
 * Création d'un espace d'essai (14 jours, offre Pro complète) :
 * compte du propriétaire (ou compte déjà connecté), espace, site siège,
 * adhésion « owner », puis connexion et ouverture de l'espace.
 */
export async function createTrial(_prev: TrialState, form: FormData): Promise<TrialState> {
  if (String(form.get("site_web") ?? "").trim()) return { ok: false, error: "Envoi refusé." };
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  const get = (k: string) => { const v = form.get(k); return typeof v === "string" ? v : undefined; };

  const centre = centreSchema.safeParse({ centre: get("centre") ?? "", type: get("type"), ville: get("ville") ?? "", telephone: get("telephone") || undefined });
  const session = await getSession();
  const account = session ? null : accountSchema.safeParse({ prenom: get("prenom") ?? "", nom: get("nom") ?? "", email: get("email") ?? "", motdepasse: get("motdepasse") ?? "" });
  const issues = [...(centre.success ? [] : centre.error.issues), ...(account && !account.success ? account.error.issues : [])];
  if (get("cgu") !== "on") issues.push({ code: "custom", path: ["cgu"], message: "Acceptez les conditions d'utilisation pour continuer.", input: undefined } as z.ZodIssue);
  if (issues.length || !centre.success) return fieldErrors(issues);
  if (limited(ip)) return { ok: false, error: "Trop de créations d'espace depuis cet appareil. Réessayez dans une heure ou écrivez à contact@trame.re." };

  let owner: { userId: string; name: string; email: string };
  if (session) {
    owner = { userId: session.user.id, name: session.user.name || session.user.email, email: session.user.email };
  } else {
    const a = account!.data!;
    const [exists] = await db.select({ id: user.id }).from(user).where(eq(user.email, a.email)).limit(1);
    if (exists) {
      return { ok: false, step: 2, error: "Un compte existe déjà avec cette adresse.", fieldErrors: { email: "Un compte existe déjà avec cette adresse : connectez-vous, puis revenez sur cette page pour créer l'espace." } };
    }
    const name = `${a.prenom} ${a.nom}`.replace(/\s+/g, " ").trim();
    try {
      // nextCookies() pose le cookie de session sur la réponse de l'action.
      const res = await auth.api.signUpEmail({ body: { name, email: a.email, password: a.motdepasse }, headers: h });
      owner = { userId: res.user.id, name, email: a.email };
    } catch (e) {
      if (e instanceof APIError && /USER_ALREADY_EXISTS/i.test(String(e.body?.code ?? ""))) {
        return { ok: false, step: 2, fieldErrors: { email: "Un compte existe déjà avec cette adresse." }, error: "Un compte existe déjà avec cette adresse." };
      }
      if (e instanceof APIError && /PASSWORD/i.test(String(e.body?.code ?? ""))) {
        return { ok: false, step: 2, fieldErrors: { motdepasse: "Mot de passe refusé : 8 à 128 caractères." }, error: "Mot de passe refusé." };
      }
      console.error("[trame:essai] inscription", e);
      return { ok: false, error: "Le compte n'a pas pu être créé. Réessayez dans un instant." };
    }
  }

  const c = centre.data;
  let created;
  try {
    created = await db.transaction((tx) => provisionTenant(tx, {
      name: c.centre, type: c.type, city: c.ville, plan: "essai",
      owner: { ...owner, phone: c.telephone || null },
      actorLabel: owner.name, ip, meta: { origine: "essai en ligne" },
    }));
  } catch (e) {
    console.error("[trame:essai] création de l'espace", e);
    return { ok: false, step: 3, error: "Votre compte est créé, mais l'espace n'a pas pu être ouvert. Réessayez : vous êtes déjà connecté." };
  }

  const end = new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", day: "numeric", month: "long", year: "numeric" }).format(new Date(Date.now() + 14 * 86_400_000));
  const url = `${env.WEB_URL}/connexion`;
  await sendEmail({
    to: owner.email,
    subject: `Bienvenue sur trame : l'espace ${c.centre} est prêt`,
    tag: "essai",
    html: layout({
      title: `L'espace ${esc(c.centre)} est prêt`,
      intro: `Bonjour ${esc(owner.name.split(" ")[0] ?? "")}, votre essai gratuit de trame est ouvert jusqu'au ${end}. Toutes les fonctionnalités de l'offre Pro sont disponibles : catalogue public, recrutement, contrats, planning, émargement, notes, examens, Qualiopi et facturation.`,
      cta: { label: "Ouvrir mon espace", url },
      outro: "Pour démarrer : ajoutez vos formations, invitez votre équipe, puis publiez votre catalogue. Notre équipe vous répond à contact@trame.re.",
    }),
    text: `Bonjour,\n\nL'espace ${c.centre} est prêt. Essai gratuit jusqu'au ${end}.\nConnexion : ${url}\n\nL'équipe trame`,
  }).catch((e) => console.error("[trame:essai] e-mail de bienvenue", e));

  redirect(`/connexion/suite?espace=${encodeURIComponent(created.slug)}&retour=${encodeURIComponent("/app")}`);
}
