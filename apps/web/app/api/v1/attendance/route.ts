import { attendanceSubmitSchema, dateCourte, fullName, heure, initiales, isStaff } from "@trame/core";
import { and, asc, attendance, course, db, desc, eq, inArray, isNull, learner, tutor } from "@trame/db";
import { z } from "zod";
import { apiContext, requireLearner } from "@/lib/api/context";
import { ACTIVE_STEPS, findCourse, findCourses, hoursBetween, toPlanningCourse, type CourseRow } from "@/lib/api/courses";
import { ApiError, forbidden, handle, notFound, ok, readQuery } from "@/lib/api/http";
import { notify } from "@/lib/api/notify";
import { parseQr, verifyRotatingCode } from "@/lib/api/qr";
import type { AbsenceItem, AttendanceSubmitResult, LearnerAttendanceResponse, RollCallResult, RosterResponse } from "@/lib/api/types";
import type { OrgContext } from "@/lib/session";

const BEFORE_MS = 30 * 60_000; // émargement possible 30 min avant le début
const LATE_MS = 15 * 60_000; // au-delà de 15 min : retard
const OFFLINE_MAX_MS = 7 * 86_400_000; // une file hors ligne de plus de 7 jours est refusée

/* =====================================================================
 * GET
 * ===================================================================== */

const Query = z.object({ courseId: z.string().min(1).max(64).optional() });

/**
 * GET /api/v1/attendance — absences de l'apprenant connecté.
 * GET /api/v1/attendance?courseId=… — liste d'appel (formateur du cours ou équipe).
 */
export const GET = handle(async (req) => {
  const ctx = await apiContext();
  const { courseId } = readQuery(req, Query);
  if (courseId) return ok(await roster(ctx, courseId));
  if (ctx.role !== "apprenant") throw forbidden("Précisez le cours (courseId) pour consulter une liste d'appel.");

  const l = await requireLearner(ctx);
  const rows = await db
    .select({ a: attendance, title: course.title, startsAt: course.startsAt, endsAt: course.endsAt })
    .from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.learnerId, l.id)))
    .orderBy(desc(course.startsAt));

  const marked = rows.length;
  const presentish = rows.filter((r) => r.a.status === "present" || r.a.status === "retard").length;
  const absences: AbsenceItem[] = rows
    .filter((r) => r.a.status !== "present")
    .map((r) => {
      const toJustify = r.a.status === "absent" && (r.a.justificationStatus == null || r.a.justificationStatus === "refusee");
      return {
        id: r.a.id,
        courseId: r.a.courseId,
        courseTitle: r.title,
        startsAt: r.startsAt.toISOString(),
        endsAt: r.endsAt.toISOString(),
        hours: hoursBetween(r.startsAt, r.endsAt),
        status: r.a.status,
        justification: r.a.justification,
        justificationStatus: r.a.justificationStatus,
        hasDocument: !!r.a.justificationUrl,
        toJustify,
      };
    });
  const body: LearnerAttendanceResponse = {
    kind: "apprenant",
    rate: marked ? presentish / marked : null,
    toJustify: absences.filter((a) => a.toJustify).length,
    justified: absences.filter((a) => a.status === "excuse" || a.justificationStatus === "acceptee").length,
    absences,
  };
  return ok(body);
});

async function trainerCourse(ctx: OrgContext, courseId: string): Promise<CourseRow> {
  const c = await findCourse(ctx.org.id, courseId);
  if (!c) throw notFound("Cours");
  if (!isStaff(ctx.role) && !(ctx.role === "formateur" && c.c.trainerUserId === ctx.user.id)) {
    throw forbidden("Seul le formateur du cours ou l'équipe du centre peut faire l'appel.");
  }
  return c;
}

async function sessionLearners(orgId: string, sessionId: string) {
  return db
    .select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, userId: learner.userId, tutorId: learner.tutorId })
    .from(learner)
    .where(and(eq(learner.organizationId, orgId), eq(learner.sessionId, sessionId), inArray(learner.filStep, ACTIVE_STEPS)))
    .orderBy(asc(learner.lastName), asc(learner.firstName));
}

async function roster(ctx: OrgContext, courseId: string): Promise<RosterResponse> {
  const c = await trainerCourse(ctx, courseId);
  const people = await sessionLearners(ctx.org.id, c.c.sessionId);
  const att = await db.select().from(attendance).where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.courseId, c.c.id)));
  const byLearner = new Map(att.map((a) => [a.learnerId, a]));
  return {
    kind: "appel",
    course: toPlanningCourse(c, { isMine: c.c.trainerUserId === ctx.user.id }),
    closed: c.c.status === "terminee",
    roster: people.map((p) => {
      const a = byLearner.get(p.id);
      return {
        learnerId: p.id,
        name: fullName(p),
        initials: initiales(fullName(p)),
        status: a?.status ?? null,
        method: a?.method ?? null,
        signedAt: a?.signedAt?.toISOString() ?? null,
        syncedFromOffline: a?.syncedFromOffline ?? false,
      };
    }),
  };
}

/* =====================================================================
 * POST
 * ===================================================================== */

const isoDate = z.string().datetime({ offset: true, message: "Horodatage invalide (ISO 8601 attendu)" });

const Submit = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("qr"),
    data: z.string().trim().min(1, "QR code vide").max(500, "QR code trop long"),
    signedAt: isoDate.optional(),
    offline: z.boolean().default(false),
    clientId: z.string().max(64).optional(),
  }),
  z.object({
    mode: z.literal("signature"),
    courseId: z.string().min(1).max(64),
    signature: z.string().min(10, "Signature vide").max(20_000, "Signature trop volumineuse"),
    signedAt: isoDate.optional(),
    offline: z.boolean().default(false),
    clientId: z.string().max(64).optional(),
  }),
  z.object({
    mode: z.literal("appel"),
    courseId: z.string().min(1).max(64),
    entries: z
      .array(z.object({
        learnerId: z.string().min(1).max(64),
        status: z.enum(["present", "retard", "absent", "excuse"], { message: "Statut inconnu (present, retard, absent ou excuse)" }),
        recordedAt: isoDate.optional(),
        clientId: z.string().max(64).optional(),
      }))
      .max(500, "Trop d'apprenants dans un seul envoi"),
    close: z.boolean().default(false),
    offline: z.boolean().default(false),
  }),
], { message: "Mode d'émargement inconnu (qr, signature ou appel)" });

type SubmitInput = z.infer<typeof Submit>;

/** Accepte aussi le format historique `attendanceSubmitSchema` de @trame/core. */
function normalize(raw: unknown): SubmitInput {
  const legacy = attendanceSubmitSchema.safeParse(raw);
  if (legacy.success && !(raw as { mode?: unknown }).mode) {
    const v = legacy.data;
    if (v.method === "qr") return { mode: "qr", data: v.qrToken ?? "", signedAt: v.signedAt, offline: true, clientId: v.clientId };
    if (v.method === "signature") return { mode: "signature", courseId: v.courseId, signature: v.signature ?? "", signedAt: v.signedAt, offline: true, clientId: v.clientId };
    throw new ApiError(422, "L'émargement manuel se fait par l'appel du formateur (mode « appel »).");
  }
  const parsed = Submit.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const msg = first && !first.message.startsWith("Invalid") ? first.message : "Données d'émargement invalides.";
    throw new ApiError(422, msg, parsed.error.issues.map((i) => ({ champ: i.path.join("."), message: i.message })));
  }
  return parsed.data;
}

/**
 * POST /api/v1/attendance
 * - `{ mode: "qr", data }` : l'apprenant scanne le QR affiché en salle.
 * - `{ mode: "signature", courseId, signature }` : signature manuscrite (tracé SVG).
 * - `{ mode: "appel", courseId, entries[], close? }` : appel du formateur, en lot,
 *   dédoublonné (rejouable sans effet de bord depuis la file hors ligne).
 */
export const POST = handle(async (req) => {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiError(400, "Le corps de la requête doit être un JSON valide.");
  }
  const input = normalize(raw);
  const ctx = await apiContext();
  if (input.mode === "appel") return ok(await rollCall(ctx, input));
  return ok(await selfSign(ctx, input));
});

async function selfSign(ctx: OrgContext, input: Extract<SubmitInput, { mode: "qr" | "signature" }>): Promise<AttendanceSubmitResult> {
  if (ctx.role !== "apprenant") throw forbidden("L'émargement par QR code ou signature est réservé aux apprenants.");
  const l = await requireLearner(ctx);
  const now = Date.now();
  const at = input.offline && input.signedAt ? new Date(input.signedAt).getTime() : now;
  if (at > now + 2 * 60_000) throw new ApiError(422, "L'heure d'émargement est dans le futur : vérifiez l'horloge de votre téléphone.");
  if (now - at > OFFLINE_MAX_MS) throw new ApiError(422, "Cet émargement hors ligne est trop ancien pour être pris en compte.");

  let c: CourseRow | null = null;
  if (input.mode === "qr") {
    const q = parseQr(input.data);
    if (q.courseId && q.code) {
      c = await findCourse(ctx.org.id, q.courseId);
      if (!c) throw new ApiError(404, "Ce QR code ne correspond à aucun cours de votre centre.");
      if (!c.c.qrToken || !verifyRotatingCode(c.c.qrToken, q.code, at)) throw new ApiError(422, "QR code expiré : scannez le code affiché à l'instant en salle.");
    } else if (q.token) {
      [c] = await findCourses(ctx.org.id, eq(course.qrToken, q.token), 1);
      if (!c) throw new ApiError(404, "QR code non reconnu. Scannez le code affiché par votre formateur.");
    } else {
      throw new ApiError(422, "QR code non reconnu.");
    }
  } else {
    c = await findCourse(ctx.org.id, input.courseId);
    if (!c) throw notFound("Cours");
  }

  if (l.sessionId !== c.c.sessionId) throw forbidden("Ce cours ne concerne pas votre promotion.");
  if (c.c.status === "annulee") throw new ApiError(409, "Ce cours a été annulé.");
  const start = c.c.startsAt.getTime();
  const end = c.c.endsAt.getTime();
  if (at < start - BEFORE_MS) throw new ApiError(409, `L'émargement ouvre 30 minutes avant le cours (${heure(new Date(start - BEFORE_MS))}).`);
  if (at > end) throw new ApiError(409, "Le cours est terminé : l'émargement est clos. Contactez votre formateur.");

  const status = at <= start + LATE_MS ? "present" : "retard";
  const signedAt = new Date(at);
  const method = input.mode === "qr" ? "qr" : "signature";

  const [existing] = await db
    .select()
    .from(attendance)
    .where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.courseId, c.c.id), eq(attendance.learnerId, l.id)))
    .limit(1);
  if (existing && (existing.status === "present" || existing.status === "retard")) {
    return { ok: true, status: existing.status, courseId: c.c.id, courseTitle: c.c.title, signedAt: (existing.signedAt ?? signedAt).toISOString(), duplicate: true };
  }

  const values = {
    status,
    method,
    signedAt,
    signature: input.mode === "signature" ? input.signature : null,
    syncedFromOffline: input.offline,
  };
  if (existing) {
    await db.update(attendance).set(values).where(and(eq(attendance.id, existing.id), eq(attendance.organizationId, ctx.org.id)));
  } else {
    await db
      .insert(attendance)
      .values({ organizationId: ctx.org.id, courseId: c.c.id, learnerId: l.id, ...values })
      .onConflictDoNothing({ target: [attendance.courseId, attendance.learnerId] });
  }
  return { ok: true, status, courseId: c.c.id, courseTitle: c.c.title, signedAt: signedAt.toISOString(), duplicate: false };
}

async function rollCall(ctx: OrgContext, input: Extract<SubmitInput, { mode: "appel" }>): Promise<RollCallResult> {
  const c = await trainerCourse(ctx, input.courseId);
  if (c.c.status === "annulee") throw new ApiError(409, "Ce cours a été annulé.");
  if (c.c.startsAt.getTime() - Date.now() > 12 * 3_600_000) throw new ApiError(409, "L'appel ne peut pas être fait plus de 12 heures avant le cours.");

  const people = await sessionLearners(ctx.org.id, c.c.sessionId);
  const allowed = new Map(people.map((p) => [p.id, p]));

  // Dédoublonnage dans le lot : on garde la saisie la plus récente par apprenant.
  const latest = new Map<string, (typeof input.entries)[number]>();
  let duplicates = 0;
  for (const e of input.entries) {
    const prev = latest.get(e.learnerId);
    if (prev) {
      duplicates++;
      if ((prev.recordedAt ?? "") > (e.recordedAt ?? "")) continue;
    }
    latest.set(e.learnerId, e);
  }

  const existing = await db.select().from(attendance).where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.courseId, c.c.id)));
  const byLearner = new Map(existing.map((a) => [a.learnerId, a]));
  const rejected: RollCallResult["rejected"] = [];
  let saved = 0;
  let unchanged = 0;
  const now = new Date();

  for (const e of latest.values()) {
    if (!allowed.has(e.learnerId)) {
      rejected.push({ learnerId: e.learnerId, reason: "Apprenant hors de cette promotion." });
      continue;
    }
    const prev = byLearner.get(e.learnerId);
    if (prev && prev.status === e.status) {
      unchanged++;
      continue;
    }
    const present = e.status === "present" || e.status === "retard";
    const recorded = e.recordedAt ? new Date(e.recordedAt) : now;
    const set = {
      status: e.status,
      method: present ? (prev?.method && prev.status !== "absent" ? prev.method : "manuel") : null,
      signedAt: present ? (prev?.signedAt ?? recorded) : null,
      syncedFromOffline: input.offline,
    };
    await db
      .insert(attendance)
      .values({ organizationId: ctx.org.id, courseId: c.c.id, learnerId: e.learnerId, ...set })
      .onConflictDoUpdate({ target: [attendance.courseId, attendance.learnerId], set });
    saved++;
  }

  if (input.close) {
    // Clôture : les non-émargés passent absents, l'employeur et l'apprenant sont prévenus.
    const marked = new Set([...byLearner.keys(), ...[...latest.values()].filter((e) => allowed.has(e.learnerId)).map((e) => e.learnerId)]);
    const missing = people.filter((p) => !marked.has(p.id));
    if (missing.length) {
      await db
        .insert(attendance)
        .values(missing.map((p) => ({ organizationId: ctx.org.id, courseId: c.c.id, learnerId: p.id, status: "absent", syncedFromOffline: input.offline })))
        .onConflictDoNothing({ target: [attendance.courseId, attendance.learnerId] });
    }
    const absents = await db
      .select({ id: attendance.id, learnerId: attendance.learnerId })
      .from(attendance)
      .where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.courseId, c.c.id), eq(attendance.status, "absent"), isNull(attendance.employerNotifiedAt)));
    if (absents.length) {
      await db
        .update(attendance)
        .set({ employerNotifiedAt: now })
        .where(and(eq(attendance.organizationId, ctx.org.id), inArray(attendance.id, absents.map((a) => a.id))));
      const tutorIds = absents.map((a) => allowed.get(a.learnerId)?.tutorId).filter((t): t is string => !!t);
      const tutors = tutorIds.length
        ? await db.select({ id: tutor.id, userId: tutor.userId }).from(tutor).where(and(eq(tutor.organizationId, ctx.org.id), inArray(tutor.id, tutorIds)))
        : [];
      const when = `${dateCourte(c.c.startsAt)}, ${heure(c.c.startsAt)} – ${heure(c.c.endsAt)}`;
      await notify(
        ctx.org.id,
        absents.flatMap((a) => {
          const p = allowed.get(a.learnerId);
          if (!p) return [];
          const t = tutors.find((x) => x.id === p.tutorId);
          return [
            { userId: p.userId, kind: "alerte" as const, title: "Absence à justifier", body: `${c.c.title} — ${when}. Déposez votre justificatif depuis l'app.`, href: "/absences" },
            { userId: t?.userId, kind: "alerte" as const, title: `Absence au centre : ${fullName(p)}`, body: `${c.c.title} — ${when}.`, href: "/tuteur" },
          ];
        }),
      );
    }
    await db.update(course).set({ status: "terminee" }).where(and(eq(course.id, c.c.id), eq(course.organizationId, ctx.org.id)));
  }

  return { ok: true, saved, unchanged, duplicates, rejected, closed: input.close };
}
