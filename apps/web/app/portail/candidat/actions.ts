"use server";
import { and, company, db, eq, jobOffer, message } from "@trame/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getMyLearner } from "@/lib/public/portal-data";
import { requireOrg } from "@/lib/session";
import { interestSubjects, offerSubject } from "./_lib/data";

const REQUESTS = {
  test: { subject: "Test de positionnement", body: "Bonjour, pourriez-vous m'envoyer le lien vers le test de positionnement ? Merci." },
  entretien: { subject: "Entretien de motivation", body: "Bonjour, je ne suis pas disponible au créneau prévu pour mon entretien. Serait-il possible d'en convenir d'un autre ? Merci." },
  rappel: { subject: "Demande de rappel", body: "Bonjour, j'aimerais être rappelé·e au sujet de ma candidature. Merci." },
} as const;
export type RequestKind = keyof typeof REQUESTS;

/** Demande prédéfinie envoyée à l'équipe d'admission (fil du candidat). */
export async function requestFromCentre(kind: RequestKind): Promise<void> {
  const ctx = await requireOrg(["candidat"]);
  const me = await getMyLearner(ctx);
  const req = REQUESTS[kind];
  if (!me || !req) redirect("/portail/candidat?erreur=" + encodeURIComponent("Demande impossible."));
  await db.insert(message).values({
    organizationId: ctx.org.id, threadKey: `learner:${me.learner.id}`, fromUserId: ctx.user.id, fromName: ctx.user.name,
    channel: "app", subject: req.subject, body: req.body,
  });
  revalidatePath("/portail/candidat", "layout");
  redirect(`/portail/candidat?ok=${kind}`);
}

/** « Je suis intéressé·e » sur une offre d'alternance : message à l'équipe. */
export async function expressInterest(offerId: string): Promise<void> {
  const ctx = await requireOrg(["candidat"]);
  const me = await getMyLearner(ctx);
  if (!me) redirect("/portail/candidat/offres?erreur=" + encodeURIComponent("Aucune candidature reliée à votre compte."));
  const [row] = await db.select({ o: jobOffer, c: company }).from(jobOffer)
    .innerJoin(company, eq(company.id, jobOffer.companyId))
    .where(and(eq(jobOffer.id, offerId), eq(jobOffer.organizationId, ctx.org.id), eq(jobOffer.status, "ouverte")))
    .limit(1);
  if (!row) redirect("/portail/candidat/offres?erreur=" + encodeURIComponent("Cette offre n'est plus disponible."));
  const subject = offerSubject(row.o.id);
  const already = await interestSubjects(ctx, me);
  if (!already.has(subject)) {
    await db.insert(message).values({
      organizationId: ctx.org.id, threadKey: `learner:${me.learner.id}`, fromUserId: ctx.user.id, fromName: ctx.user.name, channel: "app",
      subject,
      body: `Bonjour, je suis intéressé·e par l'offre « ${row.o.title} » chez ${row.c.name}${row.o.city ? ` (${row.o.city})` : ""}. Pouvez-vous transmettre ma candidature à l'entreprise ?`,
    });
  }
  revalidatePath("/portail/candidat", "layout");
  redirect("/portail/candidat/offres?ok=interet");
}
