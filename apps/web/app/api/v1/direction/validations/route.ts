import { dateCourte, fullName, heure, type Role } from "@trame/core";
import { and, attendance, company, contract, course, db, desc, document, eq, filEvent, learner, ne, trainingSession } from "@trame/db";
import { z } from "zod";
import { apiContext, STAFF } from "@/lib/api/context";
import { ApiError, forbidden, handle, notFound, ok, readJson } from "@/lib/api/http";
import { notify } from "@/lib/api/notify";
import type { ValidationItem, ValidationsResponse } from "@/lib/api/types";

/** GET /api/v1/direction/validations — justificatifs, contrats à déposer et documents à signer. */
export const GET = handle(async () => {
  const ctx = await apiContext(STAFF);
  const org = ctx.org.id;

  const absences = await db
    .select({ a: attendance, l: learner, title: course.title, startsAt: course.startsAt, endsAt: course.endsAt, sessionName: trainingSession.name })
    .from(attendance)
    .innerJoin(learner, eq(learner.id, attendance.learnerId))
    .innerJoin(course, eq(course.id, attendance.courseId))
    .innerJoin(trainingSession, eq(trainingSession.id, course.sessionId))
    .where(and(eq(attendance.organizationId, org), eq(attendance.justificationStatus, "en_attente")))
    .orderBy(desc(course.startsAt))
    .limit(30);

  const contracts = await db
    .select({ k: contract, l: learner, companyName: company.name, companyCity: company.city })
    .from(contract)
    .innerJoin(learner, eq(learner.id, contract.learnerId))
    .leftJoin(company, eq(company.id, contract.companyId))
    .where(and(eq(contract.organizationId, org), eq(contract.status, "signe")))
    .orderBy(desc(contract.updatedAt))
    .limit(30);

  const docs = await db
    .select({ d: document, firstName: learner.firstName, lastName: learner.lastName })
    .from(document)
    .leftJoin(learner, eq(learner.id, document.learnerId))
    .where(and(eq(document.organizationId, org), eq(document.status, "a_signer"), ne(document.kind, "cerfa")))
    .orderBy(desc(document.createdAt))
    .limit(30);

  const items: ValidationItem[] = [
    ...absences.map((x): ValidationItem => ({
      id: x.a.id,
      kind: "absence",
      title: x.a.justification?.startsWith("Présence en entreprise") ? "Présence en entreprise à confirmer" : "Justificatif d'absence",
      who: `${fullName(x.l)} · ${x.sessionName}`,
      detail: `${x.a.justification ?? "Motif non précisé"} — ${x.title}, ${dateCourte(x.startsAt)} ${heure(x.startsAt)} – ${heure(x.endsAt)}.`,
      boostHint: x.a.justificationUrl ? "Photo du justificatif jointe à la demande." : null,
      createdAt: x.startsAt.toISOString(),
    })),
    ...contracts.map((x): ValidationItem => ({
      id: x.k.id,
      kind: "contrat",
      title: x.k.type === "apprentissage" ? "Contrat d'apprentissage à déposer" : "Contrat à transmettre",
      who: `${fullName(x.l)}${x.companyName ? ` · ${x.companyName}${x.companyCity ? `, ${x.companyCity}` : ""}` : ""}`,
      detail: `Signé par l'employeur et l'apprenti. Dépôt auprès de ${x.k.funder ?? "l'OPCO"}${x.k.startDate ? ` (début le ${dateCourte(x.k.startDate)})` : ""}.`,
      boostHint: x.k.boostFilled ? "CERFA pré-rempli par Boost à partir du dossier." : null,
      createdAt: x.k.updatedAt.toISOString(),
    })),
    ...docs.map((x): ValidationItem => ({
      id: x.d.id,
      kind: "document",
      title: x.d.title,
      who: x.firstName ? fullName({ firstName: x.firstName, lastName: x.lastName }) : "Document de l'espace",
      detail: "Document en attente de signature par le centre.",
      boostHint: null,
      createdAt: x.d.createdAt.toISOString(),
    })),
  ];
  const body: ValidationsResponse = { items };
  return ok(body);
});

const Body = z.object({
  kind: z.enum(["absence", "contrat", "document"], { message: "Type de validation inconnu" }),
  id: z.string().min(1).max(64),
  decision: z.enum(["accept", "reject"], { message: "Décision attendue : accept ou reject" }),
  comment: z.string().trim().max(500).optional(),
});

const CAN: Record<"absence" | "contrat" | "document", Role[]> = {
  absence: ["owner", "direction", "pedagogie", "scolarite", "handicap"],
  contrat: ["owner", "direction", "scolarite", "relations_entreprises"],
  document: ["owner", "direction", "pedagogie", "scolarite", "qualite"],
};

/** POST /api/v1/direction/validations — valider ou refuser une demande. */
export const POST = handle(async (req) => {
  const ctx = await apiContext(STAFF);
  const body = await readJson(req, Body);
  if (!CAN[body.kind].includes(ctx.role)) throw forbidden("Votre rôle ne permet pas cette validation.");
  const org = ctx.org.id;
  const accept = body.decision === "accept";

  if (body.kind === "absence") {
    const [x] = await db
      .select({ a: attendance, userId: learner.userId, title: course.title, startsAt: course.startsAt })
      .from(attendance)
      .innerJoin(learner, eq(learner.id, attendance.learnerId))
      .innerJoin(course, eq(course.id, attendance.courseId))
      .where(and(eq(attendance.id, body.id), eq(attendance.organizationId, org)))
      .limit(1);
    if (!x) throw notFound("Justificatif");
    if (x.a.justificationStatus !== "en_attente") throw new ApiError(409, "Ce justificatif a déjà été traité.");
    await db
      .update(attendance)
      .set(accept ? { justificationStatus: "acceptee", status: "excuse" } : { justificationStatus: "refusee" })
      .where(and(eq(attendance.id, x.a.id), eq(attendance.organizationId, org)));
    await notify(org, [{
      userId: x.userId,
      kind: accept ? "succes" : "alerte",
      title: accept ? "Absence justifiée" : "Justificatif refusé",
      body: `${x.title}, ${dateCourte(x.startsAt)}.${!accept && body.comment ? ` Motif : ${body.comment}` : ""}`,
      href: "/absences",
    }]);
    return ok({ ok: true, message: accept ? "Justificatif validé" : "Justificatif refusé" });
  }

  if (body.kind === "contrat") {
    const [k] = await db.select().from(contract).where(and(eq(contract.id, body.id), eq(contract.organizationId, org))).limit(1);
    if (!k) throw notFound("Contrat");
    if (k.status !== "signe") throw new ApiError(409, "Ce contrat n'est pas prêt à être déposé.");
    if (accept) {
      const ref = `974${reunionYear()}${String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0")}`;
      await db.update(contract).set({ status: "depose", depositedAt: new Date(), depositRef: ref }).where(and(eq(contract.id, k.id), eq(contract.organizationId, org)));
      await db.insert(filEvent).values({ organizationId: org, learnerId: k.learnerId, fromStep: "contrat", toStep: "contrat", note: `Contrat déposé auprès de ${k.funder ?? "l'OPCO"} (réf. ${ref})`, actorLabel: ctx.user.name });
      return ok({ ok: true, message: "Contrat transmis à l'OPCO", depositRef: ref });
    }
    await db.update(contract).set({ status: "brouillon" }).where(and(eq(contract.id, k.id), eq(contract.organizationId, org)));
    return ok({ ok: true, message: "Contrat renvoyé en correction" });
  }

  const [d] = await db.select().from(document).where(and(eq(document.id, body.id), eq(document.organizationId, org))).limit(1);
  if (!d) throw notFound("Document");
  if (d.status !== "a_signer") throw new ApiError(409, "Ce document n'attend pas de signature.");
  await db
    .update(document)
    .set(accept ? { status: "signe", signedAt: new Date() } : { status: "genere" })
    .where(and(eq(document.id, d.id), eq(document.organizationId, org)));
  return ok({ ok: true, message: accept ? "Document signé" : "Demande renvoyée avec commentaire" });
});

function reunionYear() {
  return new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", year: "numeric" }).format(new Date());
}
