import { and, attendance, company, course, db, eq, gte, inArray, lt } from "@trame/db";
import { z } from "zod";
import { apiContext, apprenticesOf, learnerOf, staff } from "@/lib/api/context";
import { findCourses, summaries, toPlanningCourse, type SQL } from "@/lib/api/courses";
import { ApiError, handle, ok, readQuery } from "@/lib/api/http";
import { addDaysYmd, dayStart, mondayOfYmd, reunionYmd, YMD } from "@/lib/api/time";
import type { PlanningResponse } from "@/lib/api/types";

const Query = z.object({
  from: z.string().regex(YMD, "Date de début attendue au format AAAA-MM-JJ").optional(),
  to: z.string().regex(YMD, "Date de fin attendue au format AAAA-MM-JJ").optional(),
});

/**
 * GET /api/v1/planning?from=AAAA-MM-JJ&to=AAAA-MM-JJ (bornes incluses, fuseau Réunion).
 * Apprenant : cours de sa promotion. Formateur : ses cours. Tuteur : cours de ses apprentis.
 * Équipe : tous les cours de l'espace.
 */
export const GET = handle(async (req) => {
  const ctx = await apiContext();
  const q = readQuery(req, Query);
  const from = q.from ?? mondayOfYmd(reunionYmd());
  const to = q.to ?? addDaysYmd(from, 6);
  if (to < from) throw new ApiError(400, "La date de fin doit suivre la date de début.");
  if (dayStart(to).getTime() - dayStart(from).getTime() > 62 * 86_400_000) throw new ApiError(400, "La période demandée ne peut pas dépasser deux mois.");

  const range = and(gte(course.startsAt, dayStart(from)), lt(course.startsAt, dayStart(addDaysYmd(to, 1))))!;
  let scope: SQL | null = null;
  let learnerId: string | null = null;
  let companyInfo: PlanningResponse["company"] = null;

  if (ctx.role === "apprenant" || ctx.role === "candidat") {
    const l = await learnerOf(ctx);
    if (l?.sessionId) {
      scope = eq(course.sessionId, l.sessionId);
      learnerId = l.id;
    }
    if (l?.companyId) {
      const [c] = await db.select({ name: company.name, city: company.city }).from(company).where(and(eq(company.id, l.companyId), eq(company.organizationId, ctx.org.id))).limit(1);
      companyInfo = c ?? null;
    }
  } else if (ctx.role === "formateur") {
    scope = eq(course.trainerUserId, ctx.user.id);
  } else if (ctx.role === "tuteur") {
    const { apprentices } = await apprenticesOf(ctx);
    const sessionIds = [...new Set(apprentices.map((a) => a.sessionId).filter((s): s is string => !!s))];
    if (sessionIds.length) scope = inArray(course.sessionId, sessionIds);
  } else if (staff(ctx)) {
    scope = range;
  }

  const rows = scope ? await findCourses(ctx.org.id, and(range, scope)) : [];

  const mine = new Map<string, string>();
  if (learnerId && rows.length) {
    const att = await db
      .select({ courseId: attendance.courseId, status: attendance.status })
      .from(attendance)
      .where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.learnerId, learnerId), inArray(attendance.courseId, rows.map((r) => r.c.id))));
    for (const a of att) mine.set(a.courseId, a.status);
  }

  const withSummary = ctx.role === "formateur" || staff(ctx);
  const sums = withSummary ? await summaries(ctx.org.id, rows.map((r) => ({ id: r.c.id, sessionId: r.c.sessionId }))) : null;

  const courses = rows.map((r) =>
    toPlanningCourse(r, {
      myAttendance: mine.get(r.c.id) ?? null,
      summary: sums?.get(r.c.id),
      isMine: r.c.trainerUserId === ctx.user.id,
    }),
  );

  // Alternance : les jours ouvrés sans cours au centre se passent en entreprise.
  const companyDays: string[] = [];
  if (companyInfo) {
    const busy = new Set(courses.filter((c) => c.status !== "annulee").map((c) => c.day));
    for (let d = from; d <= to; d = addDaysYmd(d, 1)) {
      const dow = new Date(`${d}T12:00:00+04:00`).getUTCDay();
      if (dow >= 1 && dow <= 5 && !busy.has(d)) companyDays.push(d);
    }
  }

  const body: PlanningResponse = { from, to, courses, companyDays, company: companyInfo };
  return ok(body);
});
