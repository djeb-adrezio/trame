"use server";
import { layout, sendEmail } from "@trame/auth/email";
import { emailBrand } from "@/lib/brand/assets";
import { FUNDINGS, preRegistrationSchema } from "@trame/core";
import {
  and, application, db, eq, filEvent, formation, inArray, learner, member, notification, organization, sql, tenant, trainingSession, user,
} from "@trame/db";
import { env } from "@trame/env";
import { headers } from "next/headers";
import { trackPageView } from "./catalog";

export type PreRegistrationState = {
  ok: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
  dossier?: string;
  firstName?: string;
  email?: string;
  already?: boolean;
};

const SITUATIONS: Record<string, string> = {
  lyceen: "Lycéen(ne)", etudiant: "Étudiant(e)", demandeur_emploi: "Demandeur(se) d'emploi", salarie: "Salarié(e)", autre: "Autre situation",
};
const PIECES_DEFAUT =["Pièce d'identité", "CV", "Dernier diplôme ou relevé de notes"];

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 8) return true;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

/**
 * Pré-inscription depuis la fiche formation du catalogue public.
 * Crée (ou complète) la fiche sur le Fil à l'étape « pré-inscription », la trace
 * du Fil (preuve Qualiopi), la candidature « nouvelle », l'accès à l'espace
 * candidat, puis envoie l'e-mail de confirmation.
 */
export async function submitPreRegistration(_prev: PreRegistrationState, form: FormData): Promise<PreRegistrationState> {
  const h = await headers();
  // Pot de miel : les robots remplissent ce champ caché.
  if (String(form.get("site_web") ?? "").trim()) return { ok: true, dossier: "—", firstName: "", email: "" };
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  if (limited(ip)) return { ok: false, error: "Trop d'envois depuis cet appareil. Réessayez dans quelques minutes." };

  const slug = String(form.get("slug") ?? "");
  const str = (k: string) => { const v = form.get(k); return typeof v === "string" && v.trim() ? v.trim() : undefined; };
  const hasCompanyRaw = str("hasCompany") ?? "non";
  const parsed = preRegistrationSchema.safeParse({
    formationId: str("formationId"),
    sessionId: str("sessionId"),
    firstName: str("firstName") ?? "",
    lastName: str("lastName") ?? "",
    email: str("email") ?? "",
    phone: str("phone") ?? "",
    birthDate: str("birthDate"),
    city: str("city"),
    situation: str("situation") ?? "autre",
    hasCompany: hasCompanyRaw === "oui",
    companyName: str("companyName"),
    funding: str("funding"),
    disability: form.get("disability") === "on",
    message: str("message"),
    consent: form.get("consent") === "on" ? true : undefined,
  });
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) {
      const k = String(i.path[0] ?? "form");
      if (!fieldErrors[k]) fieldErrors[k] = k === "consent" ? "Votre accord est nécessaire pour étudier votre candidature" : i.message.startsWith("Invalid") || i.message.startsWith("Too") ? "Champ invalide" : i.message;
    }
    return { ok: false, error: "Certaines informations sont manquantes ou invalides.", fieldErrors };
  }
  const input = parsed.data;
  if (input.birthDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) return { ok: false, error: "Date de naissance invalide.", fieldErrors: { birthDate: "Date invalide" } };

  // Formation publiée de CE centre, et session de cette formation.
  const [f] = await db
    .select({ f: formation, org: organization, t: tenant })
    .from(formation)
    .innerJoin(organization, eq(organization.id, formation.organizationId))
    .innerJoin(tenant, eq(tenant.id, formation.organizationId))
    .where(and(eq(formation.id, input.formationId), eq(formation.published, true), eq(organization.slug, slug)))
    .limit(1);
  if (!f || f.t.status === "suspendu") return { ok: false, error: "Cette formation n'est plus proposée." };
  const orgId = f.org.id;
  if (input.sessionId) {
    const [s] = await db.select({ id: trainingSession.id }).from(trainingSession)
      .where(and(eq(trainingSession.id, input.sessionId), eq(trainingSession.organizationId, orgId), eq(trainingSession.formationId, f.f.id))).limit(1);
    if (!s) return { ok: false, error: "Cette session n'est pas proposée pour cette formation.", fieldErrors: { sessionId: "Session invalide" } };
  }

  const email = input.email.toLowerCase();
  const diploma = str("diploma");
  const partners = form.get("partners") === "on";
  const notes = [
    diploma ? `Dernier diplôme : ${diploma}` : null,
    hasCompanyRaw === "oui" ? `Entreprise d'accueil : ${input.companyName?.trim() || "oui (non précisée)"}` : hasCompanyRaw === "pistes" ? `Pistes d'entreprise${input.companyName ? ` : ${input.companyName}` : ""}` : f.f.kind !== "continue" ? "Recherche une entreprise d'accueil" : null,
    partners ? "Accepte d'être présenté(e) aux entreprises partenaires" : null,
    input.message ? `Motivation : ${input.message}` : null,
  ].filter(Boolean).join("\n");

  const result = await db.transaction(async (tx) => {
    // Sérialise les envois simultanés pour une même adresse dans un même centre.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`preinscription:${orgId}:${email}`}))`);

    // Compte (accès à l'espace candidat par code e-mail, sans mot de passe).
    let [u] = await tx.select({ id: user.id }).from(user).where(eq(sql`lower(${user.email})`, email)).limit(1);
    if (!u) {
      const id = crypto.randomUUID();
      await tx.insert(user).values({ id, name: `${input.firstName} ${input.lastName}`, email, emailVerified: false, role: "user", phone: input.phone });
      u = { id };
    }
    const [m] = await tx.select({ id: member.id }).from(member).where(and(eq(member.organizationId, orgId), eq(member.userId, u.id))).limit(1);
    if (!m) await tx.insert(member).values({ id: crypto.randomUUID(), organizationId: orgId, userId: u.id, role: "candidat" });

    // Fiche sur le Fil
    const [existing] = await tx.select().from(learner).where(and(eq(learner.organizationId, orgId), eq(sql`lower(${learner.email})`, email))).limit(1);
    let learnerId: string;
    if (existing) {
      learnerId = existing.id;
      await tx.update(learner).set({
        userId: existing.userId ?? u.id,
        phone: existing.phone ?? input.phone,
        city: existing.city ?? input.city ?? null,
        birthDate: existing.birthDate ?? input.birthDate ?? null,
        disability: existing.disability || input.disability,
        ...(existing.filStep === "decouverte" ? { filStep: "preinscription", formationId: f.f.id, sessionId: input.sessionId ?? null, funding: input.funding ?? null } : {}),
        notes: [existing.notes, notes].filter(Boolean).join("\n\n") || null,
      }).where(and(eq(learner.id, existing.id), eq(learner.organizationId, orgId)));
      if (existing.filStep === "decouverte") {
        await tx.insert(filEvent).values({ organizationId: orgId, learnerId, fromStep: "decouverte", toStep: "preinscription", note: `Pré-inscription : ${f.f.title}`, actorLabel: "Catalogue en ligne" });
      }
    } else {
      const [created] = await tx.insert(learner).values({
        organizationId: orgId, userId: u.id,
        firstName: input.firstName, lastName: input.lastName, email, phone: input.phone,
        birthDate: input.birthDate ?? null, city: input.city ?? null, situation: SITUATIONS[input.situation] ?? null,
        filStep: "preinscription", formationId: f.f.id, sessionId: input.sessionId ?? null,
        disability: input.disability, source: "catalogue", funding: input.funding ?? null, notes: notes || null,
      }).returning({ id: learner.id });
      learnerId = created!.id;
      await tx.insert(filEvent).values({ organizationId: orgId, learnerId, fromStep: "decouverte", toStep: "preinscription", note: `Pré-inscription : ${f.f.title}`, actorLabel: "Catalogue en ligne" });
    }

    // Candidature
    const [dup] = await tx.select({ id: application.id, createdAt: application.createdAt }).from(application)
      .where(and(eq(application.organizationId, orgId), eq(application.learnerId, learnerId), eq(application.formationId, f.f.id), sql`${application.status} not in ('refusee', 'desistement')`))
      .limit(1);
    if (dup) return { already: true, appId: dup.id, createdAt: dup.createdAt, userId: u.id };
    const [app] = await tx.insert(application).values({
      organizationId: orgId, learnerId, formationId: f.f.id, sessionId: input.sessionId ?? null, status: "nouvelle",
      needs: input.disability ? "Situation de handicap signalée : prévenir le référent handicap." : null,
      missingDocuments: PIECES_DEFAUT,
    }).returning({ id: application.id, createdAt: application.createdAt });

    // Alerte pour l'équipe d'admission
    const staff = await tx.select({ userId: member.userId }).from(member)
      .where(and(eq(member.organizationId, orgId), inArray(member.role, ["owner", "direction", "pedagogie", "scolarite"])));
    if (staff.length) {
      await tx.insert(notification).values(staff.map((s) => ({
        organizationId: orgId, userId: s.userId, kind: "info",
        title: "Nouvelle pré-inscription",
        body: `${input.firstName} ${input.lastName} — ${f.f.title}`,
        href: `/app/recrutement`,
      })));
    }
    return { already: false, appId: app!.id, createdAt: app!.createdAt, userId: u.id };
  });

  const dossier = `CAND-${new Date(result.createdAt).getFullYear()}-${result.appId.slice(0, 6).toUpperCase()}`;
  trackPageView(orgId, `/c/${slug}/${f.f.slug}/inscription/envoyee`, h);

  if (!result.already) {
    const espaceUrl = `${env.WEB_URL}/connexion?espace=${encodeURIComponent(slug)}&retour=${encodeURIComponent("/portail/candidat")}`;
    const fundingTxt = input.funding ? (FUNDINGS as Record<string, string>)[input.funding] ?? input.funding : null;
    await sendEmail({
      to: email,
      subject: `Pré-inscription reçue — ${f.f.title}`,
      tag: "preinscription",
      html: layout({
        brand: emailBrand({ org: f.org, tenant: f.t }),
        title: "Votre pré-inscription est bien reçue",
        intro: `Bonjour ${esc(input.firstName)}, merci pour votre intérêt pour la formation <b>${esc(f.f.title)}</b> chez ${esc(f.org.name)}. Votre dossier porte le numéro <b>${dossier}</b>.<br><br>Prochaines étapes : déposez vos pièces justificatives depuis votre espace candidat, puis l'équipe vous propose un entretien de motivation.${fundingTxt ? `<br><br>Financement envisagé : ${esc(fundingTxt)}.` : ""}`,
        cta: { label: "Accéder à mon espace candidat", url: espaceUrl },
        outro: "Pour vous connecter, saisissez simplement cette adresse e-mail : un code à usage unique vous sera envoyé. Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail.",
      }),
      text: `Bonjour ${input.firstName}, votre pré-inscription à « ${f.f.title} » chez ${f.org.name} est bien reçue (dossier ${dossier}).\nAccédez à votre espace candidat : ${espaceUrl}`,
    }).catch((e) => console.warn("[preinscription] e-mail non envoyé", (e as Error).message));
  }

  return { ok: true, dossier, firstName: input.firstName, email, already: result.already };
}
