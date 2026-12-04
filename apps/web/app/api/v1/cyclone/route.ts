import { isStaff } from "@trame/core";
import { and, course, cycloneAlert, db, desc, eq, gt, gte, inArray, isNull, learner, lt, member, ne, or, tutor } from "@trame/db";
import { z } from "zod";
import { apiContext, DIRECTION_ROLES } from "@/lib/api/context";
import { ACTIVE_STEPS } from "@/lib/api/courses";
import { ApiError, handle, ok, readJson, readQuery } from "@/lib/api/http";
import { notify } from "@/lib/api/notify";
import { addDaysYmd, dayStart, reunionYmd, YMD } from "@/lib/api/time";
import type { CycloneResponse } from "@/lib/api/types";

/** Séances, apprenants, formateurs et employeurs concernés par une journée d'alerte. */
async function impact(orgId: string, date: string) {
  const courses = await db
    .select({ id: course.id, sessionId: course.sessionId, trainerUserId: course.trainerUserId })
    .from(course)
    .where(and(eq(course.organizationId, orgId), gte(course.startsAt, dayStart(date)), lt(course.startsAt, dayStart(addDaysYmd(date, 1))), ne(course.status, "annulee")));
  const sessionIds = [...new Set(courses.map((c) => c.sessionId))];
  const learners = sessionIds.length
    ? await db
        .select({ userId: learner.userId, companyId: learner.companyId, tutorId: learner.tutorId })
        .from(learner)
        .where(and(eq(learner.organizationId, orgId), inArray(learner.sessionId, sessionIds), inArray(learner.filStep, ACTIVE_STEPS)))
    : [];
  const trainers = [...new Set(courses.map((c) => c.trainerUserId).filter((x): x is string => !!x))];
  const employers = new Set(learners.map((l) => l.companyId).filter((x): x is string => !!x));
  return { courses, learners, trainers, employers };
}

const Query = z.object({ date: z.string().regex(YMD, "Date attendue au format AAAA-MM-JJ").optional() });

/**
 * GET /api/v1/cyclone — alerte cyclonique active (préfecture) et, pour l'équipe,
 * l'impact sur les séances du jour indiqué (demain par défaut).
 */
export const GET = handle(async (req) => {
  const ctx = await apiContext();
  const { date } = readQuery(req, Query);
  const now = new Date();
  const [alert] = await db
    .select()
    .from(cycloneAlert)
    .where(and(eq(cycloneAlert.active, true), or(isNull(cycloneAlert.endsAt), gt(cycloneAlert.endsAt, now))))
    .orderBy(desc(cycloneAlert.startsAt))
    .limit(1);

  let imp: CycloneResponse["impact"] = null;
  if (isStaff(ctx.role)) {
    const day = date ?? addDaysYmd(reunionYmd(), 1);
    const x = await impact(ctx.org.id, day);
    const tutorsWithAccount = new Set(x.learners.map((l) => l.tutorId).filter(Boolean)).size;
    imp = {
      date: day,
      courses: x.courses.length,
      learners: x.learners.length,
      trainers: x.trainers.length,
      employers: x.employers.size,
      recipients: x.learners.length + x.trainers.length + tutorsWithAccount,
    };
  }
  const body: CycloneResponse = {
    alert: alert ? { id: alert.id, level: alert.level, name: alert.name, message: alert.message, startsAt: alert.startsAt.toISOString(), endsAt: alert.endsAt?.toISOString() ?? null } : null,
    impact: imp,
  };
  return ok(body);
});

const Body = z
  .object({
    level: z.enum(["pre_alerte", "orange", "rouge"], { message: "Niveau d'alerte inconnu" }),
    action: z.enum(["distanciel", "report", "fermeture"], { message: "Choisissez ce que deviennent les séances" }),
    date: z.string().regex(YMD, "Date attendue au format AAAA-MM-JJ"),
    message: z.string().trim().min(20, "Le message aux apprenants est trop court.").max(600, "Message trop long (600 caractères maximum)."),
  })
  .refine((b) => b.level !== "rouge" || b.action === "fermeture", { message: "En alerte rouge, le centre doit fermer : aucune séance n'est maintenue." });

/**
 * POST /api/v1/cyclone — la direction déclenche le plan cyclone de son centre :
 * bascule en distanciel, report ou fermeture des séances du jour, puis prévient
 * apprenants, formateurs, tuteurs et équipe.
 */
export const POST = handle(async (req) => {
  const ctx = await apiContext(DIRECTION_ROLES);
  const body = await readJson(req, Body);
  const today = reunionYmd();
  if (body.date < today || body.date > addDaysYmd(today, 7)) throw new ApiError(422, "Le plan cyclone s'applique entre aujourd'hui et les 7 prochains jours.");

  const x = await impact(ctx.org.id, body.date);
  if (x.courses.length) {
    await db
      .update(course)
      .set(body.action === "distanciel" ? { mode: "distanciel" } : { status: "annulee" })
      .where(and(eq(course.organizationId, ctx.org.id), inArray(course.id, x.courses.map((c) => c.id))));
  }

  const tutorIds = [...new Set(x.learners.map((l) => l.tutorId).filter((t): t is string => !!t))];
  const tutors = tutorIds.length ? await db.select({ userId: tutor.userId }).from(tutor).where(and(eq(tutor.organizationId, ctx.org.id), inArray(tutor.id, tutorIds))) : [];
  const staffUsers = await db.select({ userId: member.userId, role: member.role }).from(member).where(eq(member.organizationId, ctx.org.id));
  const recipients = new Set<string>([
    ...x.learners.map((l) => l.userId).filter((u): u is string => !!u),
    ...x.trainers,
    ...tutors.map((t) => t.userId).filter((u): u is string => !!u),
    ...staffUsers.filter((s) => isStaff(s.role)).map((s) => s.userId),
  ]);
  const label = body.level === "rouge" ? "rouge" : body.level === "orange" ? "orange" : "(pré-alerte)";
  const notified = await notify(ctx.org.id, [...recipients].map((userId) => ({ userId, kind: "alerte" as const, title: `Alerte cyclonique ${label}`, body: body.message, href: "/cyclone" })));

  return ok({ ok: true, courses: x.courses.length, notified, action: body.action });
});
