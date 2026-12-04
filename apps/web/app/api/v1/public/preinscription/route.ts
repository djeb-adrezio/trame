import { layout, sendEmail } from "@trame/auth/email";
import { emailBrand } from "@/lib/brand/assets";
import { preRegistrationSchema } from "@trame/core";
import { and, application, db, eq, filEvent, formation, learner, organization, tenant, trainingSession } from "@trame/db";
import { ApiError, handle, notFound, ok, readJson } from "@/lib/api/http";
import type { PreRegistrationResponse } from "@/lib/api/types";

/** Limitation simple par adresse IP (10 envois / 10 min) contre les envois en masse. */
const hits = new Map<string, number[]>();
function rateLimit(req: Request) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 10) throw new ApiError(429, "Trop de demandes depuis cet appareil. Réessayez dans quelques minutes.");
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
}

const SITUATIONS: Record<string, string> = {
  lyceen: "Lycéen",
  etudiant: "Étudiant",
  demandeur_emploi: "Demandeur d'emploi",
  salarie: "Salarié",
  autre: "Autre situation",
};

/**
 * POST /api/v1/public/preinscription — pré-inscription depuis l'app (sans connexion).
 * Crée (ou complète) la fiche sur le Fil à l'étape « Pré-inscription », la candidature
 * et la trace Qualiopi, puis envoie l'e-mail de confirmation.
 */
export const POST = handle(async (req) => {
  rateLimit(req);
  const input = await readJson(req, preRegistrationSchema);

  const [f] = await db
    .select({ f: formation, orgName: organization.name, orgLogo: organization.logo, brandColor: tenant.brandColor, status: tenant.status })
    .from(formation)
    .innerJoin(organization, eq(organization.id, formation.organizationId))
    .innerJoin(tenant, eq(tenant.id, formation.organizationId))
    .where(and(eq(formation.id, input.formationId), eq(formation.published, true)))
    .limit(1);
  if (!f || f.status === "suspendu") throw notFound("Formation");
  const orgId = f.f.organizationId;

  if (input.sessionId) {
    const [s] = await db.select({ id: trainingSession.id }).from(trainingSession).where(and(eq(trainingSession.id, input.sessionId), eq(trainingSession.organizationId, orgId), eq(trainingSession.formationId, f.f.id))).limit(1);
    if (!s) throw new ApiError(422, "Cette rentrée n'est pas proposée pour cette formation.");
  }

  const email = input.email.toLowerCase();
  const notes = [
    input.hasCompany ? `Entreprise d'accueil : ${input.companyName?.trim() || "oui (non précisée)"}` : "Recherche une entreprise d'accueil",
    input.message ? `Message : ${input.message}` : null,
  ].filter(Boolean).join("\n");

  const [existing] = await db.select().from(learner).where(and(eq(learner.organizationId, orgId), eq(learner.email, email))).limit(1);
  let learnerId: string;
  let already = false;
  if (existing) {
    learnerId = existing.id;
    const [dup] = await db.select({ id: application.id }).from(application).where(and(eq(application.organizationId, orgId), eq(application.learnerId, existing.id), eq(application.formationId, f.f.id))).limit(1);
    already = !!dup;
    if (existing.filStep === "decouverte") {
      await db.update(learner).set({ filStep: "preinscription", formationId: f.f.id }).where(and(eq(learner.id, existing.id), eq(learner.organizationId, orgId)));
      await db.insert(filEvent).values({ organizationId: orgId, learnerId: existing.id, fromStep: "decouverte", toStep: "preinscription", actorLabel: "Application mobile" });
    }
  } else {
    const [created] = await db
      .insert(learner)
      .values({
        organizationId: orgId,
        firstName: input.firstName,
        lastName: input.lastName,
        email,
        phone: input.phone,
        birthDate: input.birthDate && /^\d{4}-\d{2}-\d{2}$/.test(input.birthDate) ? input.birthDate : null,
        city: input.city ?? null,
        situation: SITUATIONS[input.situation] ?? null,
        filStep: "preinscription",
        formationId: f.f.id,
        disability: input.disability,
        source: "mobile",
        funding: input.funding ?? null,
        notes: notes || null,
      })
      .returning({ id: learner.id });
    learnerId = created!.id;
    await db.insert(filEvent).values([
      { organizationId: orgId, learnerId, fromStep: null, toStep: "decouverte", actorLabel: "Catalogue mobile" },
      { organizationId: orgId, learnerId, fromStep: "decouverte", toStep: "preinscription", actorLabel: "Application mobile" },
    ]);
  }

  if (!already) {
    await db.insert(application).values({
      organizationId: orgId,
      learnerId,
      formationId: f.f.id,
      sessionId: input.sessionId ?? null,
      status: "nouvelle",
      needs: input.disability ? "Situation de handicap signalée : contacter la référente handicap." : null,
    });
    await sendEmail({
      to: email,
      subject: `Pré-inscription reçue — ${f.f.title}`,
      tag: "preinscription",
      html: layout({
        brand: emailBrand({ org: { name: f.orgName, logo: f.orgLogo }, tenant: { brandColor: f.brandColor } }),
        title: "Votre pré-inscription est bien reçue",
        intro: `Bonjour ${input.firstName}, merci pour votre intérêt pour la formation <b>${f.f.title}</b> chez ${f.orgName}. Notre équipe revient vers vous très vite pour la suite : test de positionnement puis entretien.`,
        outro: "Vous pouvez suivre votre candidature dans l'application trame avec cette adresse e-mail.",
      }),
      text: `Bonjour ${input.firstName}, votre pré-inscription à « ${f.f.title} » chez ${f.orgName} est bien reçue. Nous revenons vers vous très vite.`,
    }).catch((e) => console.warn("[preinscription] e-mail non envoyé", (e as Error).message));
  }

  const body: PreRegistrationResponse = { ok: true, already, formationTitle: f.f.title, orgName: f.orgName };
  return ok(body, already ? 200 : 201);
});
