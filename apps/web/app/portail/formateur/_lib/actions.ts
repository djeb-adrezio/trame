"use server";
import { and, attendance, course, db, eq, evaluation, grade, inArray, sql } from "@trame/db";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireOrg } from "@/lib/session";
import { ownCourse, rollOpen, rosterFor, trainerSessionIds } from "./data";

export type ActionState = { ok: boolean; error?: string; message?: string; at?: number };

const STATUSES = ["present", "retard", "absent", "excuse"] as const;
const entriesSchema = z.array(z.object({ learnerId: z.string().min(1), status: z.enum(STATUSES) })).max(500);

/** Enregistre l'appel d'un cours (upsert par apprenant). */
export async function saveAttendance(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireOrg(["formateur"]);
  const courseId = String(formData.get("courseId") ?? "");
  const close = formData.get("close") === "1";
  let entries: z.infer<typeof entriesSchema>;
  try {
    const parsed = entriesSchema.safeParse(JSON.parse(String(formData.get("entries") ?? "[]")));
    if (!parsed.success) return { ok: false, error: "Statuts invalides." };
    entries = parsed.data;
  } catch { return { ok: false, error: "Statuts invalides." }; }

  const own = await ownCourse(ctx, courseId);
  if (!own) return { ok: false, error: "Ce cours ne fait pas partie de vos cours." };
  if (own.c.status === "annulee") return { ok: false, error: "Ce cours est annulé : aucun émargement possible." };
  const now = new Date();
  if (!rollOpen(own.c, now)) return { ok: false, error: "L'appel d'un cours s'ouvre le jour même du cours." };

  const roster = await rosterFor(ctx.org.id, own.c.sessionId);
  const byId = new Map(roster.map((l) => [l.id, l]));
  const valid = entries.filter((e) => byId.has(e.learnerId));
  if (!valid.length) return { ok: false, error: "Indiquez le statut d'au moins un apprenant." };

  const existing = await db.select().from(attendance).where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.courseId, own.c.id)));
  const prev = new Map(existing.map((a) => [a.learnerId, a]));
  const values = valid.map((e) => {
    const p = prev.get(e.learnerId);
    const wasSigned = p && (p.status === "present" || p.status === "retard");
    const signed = e.status === "present" || e.status === "retard";
    return {
      organizationId: ctx.org.id,
      courseId: own.c.id,
      learnerId: e.learnerId,
      status: e.status,
      method: signed ? (wasSigned && p?.method ? p.method : "manuel") : null,
      signedAt: signed ? (wasSigned && p?.signedAt ? p.signedAt : now) : null,
      employerNotifiedAt: e.status === "absent" ? (p?.employerNotifiedAt ?? (byId.get(e.learnerId)?.companyId ? now : null)) : (p?.employerNotifiedAt ?? null),
    };
  });
  await db.insert(attendance).values(values).onConflictDoUpdate({
    target: [attendance.courseId, attendance.learnerId],
    set: {
      status: sql`excluded.status`,
      method: sql`excluded.method`,
      signedAt: sql`excluded.signed_at`,
      employerNotifiedAt: sql`excluded.employer_notified_at`,
    },
  });

  let closed = false;
  if (close) {
    const complete = roster.every((l) => valid.some((e) => e.learnerId === l.id) || prev.has(l.id));
    if (!complete) return { ok: false, error: "Indiquez le statut de chaque apprenant avant de clôturer la feuille." };
    if (new Date(own.c.startsAt).getTime() > now.getTime()) {
      revalidatePath("/portail/formateur", "layout");
      return { ok: true, at: Date.now(), message: "Appel enregistré. La feuille pourra être signée et clôturée une fois le cours commencé." };
    }
    await db.update(course).set({ status: "terminee" }).where(and(eq(course.id, own.c.id), eq(course.organizationId, ctx.org.id), eq(course.trainerUserId, ctx.user.id)));
    closed = true;
  }
  const absents = valid.filter((e) => e.status === "absent").length;
  revalidatePath("/portail/formateur", "layout");
  return {
    ok: true, at: Date.now(),
    message: `${closed ? "Feuille signée et clôturée" : "Appel enregistré"} : ${valid.length} apprenant${valid.length > 1 ? "s" : ""}${absents ? `, ${absents} absence${absents > 1 ? "s" : ""} signalée${absents > 1 ? "s" : ""} à l'apprenant, à l'employeur et à la scolarité` : ""}.`,
  };
}

/** Saisie des notes d'une évaluation (upsert par apprenant). */
export async function saveGrades(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireOrg(["formateur"]);
  const evaluationId = String(formData.get("evaluationId") ?? "");
  const [ev] = await db.select().from(evaluation).where(and(eq(evaluation.id, evaluationId), eq(evaluation.organizationId, ctx.org.id))).limit(1);
  const sessions = await trainerSessionIds(ctx);
  if (!ev || !sessions.includes(ev.sessionId)) return { ok: false, error: "Cette évaluation ne fait pas partie de vos groupes." };
  const roster = await rosterFor(ctx.org.id, ev.sessionId);

  const upserts: Array<typeof grade.$inferInsert> = [];
  const clear: string[] = [];
  for (const l of roster) {
    const raw = String(formData.get(`score_${l.id}`) ?? "").trim().replace(",", ".");
    const absent = formData.get(`absent_${l.id}`) === "on";
    const comment = String(formData.get(`comment_${l.id}`) ?? "").trim().slice(0, 500) || null;
    if (!raw && !absent && !comment) { clear.push(l.id); continue; }
    let score: string | null = null;
    if (!absent && raw) {
      const n = Number(raw);
      if (!Number.isFinite(n) || n < 0 || n > ev.outOf) return { ok: false, error: `Note invalide pour ${l.firstName} ${l.lastName} : entre 0 et ${ev.outOf}.` };
      score = (Math.round(n * 100) / 100).toString();
    }
    upserts.push({ organizationId: ctx.org.id, evaluationId: ev.id, learnerId: l.id, score, absent, comment });
  }
  if (upserts.length) {
    await db.insert(grade).values(upserts).onConflictDoUpdate({
      target: [grade.evaluationId, grade.learnerId],
      set: { score: sql`excluded.score`, absent: sql`excluded.absent`, comment: sql`excluded.comment` },
    });
  }
  if (clear.length) {
    await db.delete(grade).where(and(eq(grade.organizationId, ctx.org.id), eq(grade.evaluationId, ev.id), inArray(grade.learnerId, clear)));
  }
  revalidatePath("/portail/formateur", "layout");
  const n = upserts.filter((u) => u.score != null).length;
  return { ok: true, at: Date.now(), message: `Notes enregistrées : ${n} note${n > 1 ? "s" : ""} saisie${n > 1 ? "s" : ""} sur ${roster.length} apprenant${roster.length > 1 ? "s" : ""}.` };
}

const evalSchema = z.object({
  sessionId: z.string().min(1, "Choisissez un groupe."),
  title: z.string().trim().min(3, "Donnez un titre à l'évaluation (3 caractères au minimum).").max(160),
  block: z.string().trim().max(80).optional(),
  kind: z.enum(["controle", "ccf", "examen_blanc"]),
  coefficient: z.coerce.number().min(0.25, "Coefficient entre 0,25 et 10.").max(10, "Coefficient entre 0,25 et 10."),
  outOf: z.coerce.number().int().min(1).max(100),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide."),
});

/** Création d'une évaluation pour l'un de ses groupes. */
export async function createEvaluation(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireOrg(["formateur"]);
  const parsed = evalSchema.safeParse({
    sessionId: formData.get("sessionId"), title: formData.get("title"), block: formData.get("block") || undefined,
    kind: formData.get("kind"), coefficient: String(formData.get("coefficient") ?? "1").replace(",", "."), outOf: formData.get("outOf") || 20, date: formData.get("date"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Formulaire incomplet." };
  const sessions = await trainerSessionIds(ctx);
  if (!sessions.includes(parsed.data.sessionId)) return { ok: false, error: "Ce groupe ne fait pas partie de vos groupes." };
  const [created] = await db.insert(evaluation).values({
    organizationId: ctx.org.id, sessionId: parsed.data.sessionId, title: parsed.data.title, block: parsed.data.block || null,
    kind: parsed.data.kind, coefficient: String(parsed.data.coefficient), outOf: parsed.data.outOf, date: parsed.data.date,
  }).returning({ id: evaluation.id });
  revalidatePath("/portail/formateur/notes");
  redirect(`/portail/formateur/notes/${created!.id}`);
}
