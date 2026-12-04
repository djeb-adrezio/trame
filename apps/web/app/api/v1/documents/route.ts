import { fullName, isStaff } from "@trame/core";
import { and, attendance, count, db, desc, document, eq, inArray, isNotNull, isNull, learner, livretEntry, or, tutor } from "@trame/db";
import { z } from "zod";
import { apiContext, apprenticesOf, learnerOf } from "@/lib/api/context";
import { ApiError, forbidden, handle, notFound, ok, readJson } from "@/lib/api/http";
import { notify } from "@/lib/api/notify";
import type { DocumentItem, DocumentsResponse, LivretSummary } from "@/lib/api/types";
import type { OrgContext } from "@/lib/session";

const KIND_LABELS: Record<string, string> = {
  convention: "Convention",
  convocation: "Convocation",
  attestation: "Attestation",
  certificat_realisation: "Certificat de réalisation",
  cerfa: "Contrat (CERFA)",
  livret: "Livret d'apprentissage",
  justificatif: "Justificatif",
  pv: "Procès-verbal",
  releve: "Relevé de notes",
  reglement: "Règlement intérieur",
  programme: "Programme",
};

const FOLDERS: { key: string; label: string; kinds: string[] }[] = [
  { key: "contrat", label: "Contrat & CERFA", kinds: ["cerfa", "convention"] },
  { key: "convocations", label: "Convocations", kinds: ["convocation"] },
  { key: "releves", label: "Relevés & attestations", kinds: ["releve", "attestation", "certificat_realisation", "pv"] },
  { key: "justificatifs", label: "Justificatifs", kinds: ["justificatif"] },
];

/** Fiches apprenant visibles : la sienne, celles de ses apprentis, ou toutes (équipe). */
async function scope(ctx: OrgContext): Promise<{ learnerIds: string[] | null; self: string | null }> {
  if (isStaff(ctx.role)) return { learnerIds: null, self: null };
  if (ctx.role === "apprenant" || ctx.role === "candidat") {
    const l = await learnerOf(ctx);
    return { learnerIds: l ? [l.id] : [], self: l?.id ?? null };
  }
  if (ctx.role === "tuteur") {
    const { apprentices } = await apprenticesOf(ctx);
    return { learnerIds: apprentices.map((a) => a.id), self: null };
  }
  return { learnerIds: [], self: null };
}

function visible(orgId: string, learnerIds: string[] | null) {
  if (learnerIds === null) return eq(document.organizationId, orgId);
  // Documents personnels + documents communs à tout l'espace (règlement, programmes).
  return and(
    eq(document.organizationId, orgId),
    learnerIds.length ? or(inArray(document.learnerId, learnerIds), isNull(document.learnerId)) : isNull(document.learnerId),
  );
}

function toItem(d: typeof document.$inferSelect, names: Map<string, string>): DocumentItem {
  return {
    id: d.id,
    kind: d.kind,
    kindLabel: KIND_LABELS[d.kind] ?? "Document",
    title: d.title,
    status: d.status,
    url: portalUrl(d),
    hasContent: !!d.content,
    signedAt: d.signedAt?.toISOString() ?? null,
    createdAt: d.createdAt.toISOString(),
    learnerName: d.learnerId ? (names.get(d.learnerId) ?? null) : null,
  };
}

/** GET /api/v1/documents — livret, documents à signer, récents et classeurs. */
export const GET = handle(async () => {
  const ctx = await apiContext();
  const { learnerIds, self } = await scope(ctx);
  const where = visible(ctx.org.id, learnerIds);

  const docs = await db.select().from(document).where(where).orderBy(desc(document.createdAt)).limit(isStaff(ctx.role) ? 80 : 200);
  const ids = [...new Set(docs.map((d) => d.learnerId).filter((x): x is string => !!x))];
  const people = ids.length
    ? await db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName }).from(learner).where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.id, ids)))
    : [];
  const names = new Map(people.map((p) => [p.id, fullName(p)]));

  const counts = await db.select({ kind: document.kind, n: count() }).from(document).where(where).groupBy(document.kind);
  const justifs = self
    ? (await db.select({ n: count() }).from(attendance).where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.learnerId, self), isNotNull(attendance.justification))))[0]?.n ?? 0
    : 0;

  let livret: LivretSummary | null = null;
  if (self) {
    const [e] = await db
      .select({ e: livretEntry, l: learner, t: tutor })
      .from(livretEntry)
      .innerJoin(learner, eq(learner.id, livretEntry.learnerId))
      .leftJoin(tutor, eq(tutor.id, learner.tutorId))
      .where(and(eq(livretEntry.organizationId, ctx.org.id), eq(livretEntry.learnerId, self)))
      .orderBy(desc(livretEntry.createdAt))
      .limit(1);
    if (e) {
      const skills = e.e.skills ?? [];
      livret = {
        id: e.e.id,
        period: e.e.period,
        learnerName: fullName(e.l),
        skills,
        evaluated: skills.filter((s) => s.level > 0).length,
        total: Math.max(skills.length, 1),
        tutorComment: e.e.tutorComment,
        tutorName: e.t ? fullName(e.t) : null,
        tutorSignedAt: e.e.tutorSignedAt?.toISOString() ?? null,
        learnerSignedAt: e.e.learnerSignedAt?.toISOString() ?? null,
      };
    }
  }

  const body: DocumentsResponse = {
    livret,
    // Un document commun (sans fiche apprenant) ne se signe qu'une fois, par l'équipe.
    toSign: docs.filter((d) => d.status === "a_signer" && (isStaff(ctx.role) || !!d.learnerId)).map((d) => toItem(d, names)),
    recent: docs.filter((d) => d.status !== "a_signer").slice(0, 20).map((d) => toItem(d, names)),
    folders: FOLDERS.map((f) => ({
      key: f.key,
      label: f.label,
      count: counts.filter((c) => f.kinds.includes(c.kind)).reduce((a, c) => a + c.n, 0) + (f.key === "justificatifs" ? justifs : 0),
    })),
  };
  return ok(body);
});

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sign"), id: z.string().min(1).max(64) }),
  z.object({ action: z.literal("sign-livret"), id: z.string().min(1).max(64) }),
  z.object({ action: z.literal("read"), id: z.string().min(1).max(64) }),
], { message: "Action inconnue (sign, sign-livret ou read)" });

/**
 * POST /api/v1/documents
 * - `{ action: "sign", id }` : signer un document « à signer » qui vous concerne.
 * - `{ action: "sign-livret", id }` : l'apprenant signe sa période de livret.
 * - `{ action: "read", id }` : contenu d'un document (lecture dans l'app).
 */
export const POST = handle(async (req) => {
  const ctx = await apiContext();
  const body = await readJson(req, Body);
  const { learnerIds, self } = await scope(ctx);

  if (body.action === "sign-livret") {
    if (!self) throw forbidden("Seul l'apprenant signe son livret ici.");
    const [e] = await db.select().from(livretEntry).where(and(eq(livretEntry.id, body.id), eq(livretEntry.organizationId, ctx.org.id), eq(livretEntry.learnerId, self))).limit(1);
    if (!e) throw notFound("Livret");
    if (e.learnerSignedAt) return ok({ ok: true, already: true, signedAt: e.learnerSignedAt.toISOString() });
    const now = new Date();
    await db.update(livretEntry).set({ learnerSignedAt: now }).where(and(eq(livretEntry.id, e.id), eq(livretEntry.organizationId, ctx.org.id)));
    return ok({ ok: true, already: false, signedAt: now.toISOString() });
  }

  const [d] = await db.select().from(document).where(and(eq(document.id, body.id), visible(ctx.org.id, learnerIds))).limit(1);
  if (!d) throw notFound("Document");

  if (body.action === "read") {
    return ok({ id: d.id, title: d.title, kindLabel: KIND_LABELS[d.kind] ?? "Document", url: portalUrl(d), content: d.content, status: d.status });
  }

  if (d.status !== "a_signer") throw new ApiError(409, d.status === "signe" ? "Ce document est déjà signé." : "Ce document n'attend pas de signature.");
  // Un document personnel se signe par la personne concernée (ou son tuteur pour le CERFA).
  if (d.learnerId && learnerIds !== null && !learnerIds.includes(d.learnerId)) throw forbidden();
  if (!d.learnerId && !isStaff(ctx.role)) throw forbidden("Ce document commun est signé par l'équipe du centre.");
  const now = new Date();
  await db.update(document).set({ status: "signe", signedAt: now }).where(and(eq(document.id, d.id), eq(document.organizationId, ctx.org.id)));
  if (ctx.role === "tuteur" && d.learnerId) {
    const [l] = await db.select({ userId: learner.userId }).from(learner).where(and(eq(learner.id, d.learnerId), eq(learner.organizationId, ctx.org.id))).limit(1);
    await notify(ctx.org.id, [{ userId: l?.userId, kind: "succes", title: "Document signé par votre tuteur", body: d.title, href: "/documents" }]);
  }
  return ok({ ok: true, id: d.id, status: "signe", signedAt: now.toISOString() });
});

/** Les liens internes du back-office (/app/…) ne sont pas ouverts aux apprenants : on passe par le portail. */
function portalUrl(d: { id: string; url: string | null }): string | null {
  return d.url?.startsWith("/app/") ? `/portail/documents/${d.id}` : d.url;
}
