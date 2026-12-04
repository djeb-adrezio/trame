import { filIndex, fullName, initiales, type FilStepKey } from "@trame/core";
import { and, asc, attendance, company, contract, course, db, desc, eq, evaluation, formation, grade, gte, lt, ne, trainingSession } from "@trame/db";
import { apiContext, apprenticesOf } from "@/lib/api/context";
import { handle, ok } from "@/lib/api/http";
import { num, round1 } from "@/lib/api/people";
import { addDaysYmd, dayStart, mondayOfYmd, reunionYmd } from "@/lib/api/time";
import { currentPeriod, skillsFor } from "@/lib/api/tutor";
import type { ApprenticeItem, TutorApprenticesResponse } from "@/lib/api/types";

const DAY_LABELS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"];

/** GET /api/v1/tutor/apprentis — apprentis suivis par le maître d'apprentissage connecté. */
export const GET = handle(async () => {
  const ctx = await apiContext(["tuteur"]);
  const { tutors, apprentices } = await apprenticesOf(ctx);
  const [c] = tutors[0]
    ? await db.select({ name: company.name, city: company.city }).from(company).where(and(eq(company.id, tutors[0].companyId), eq(company.organizationId, ctx.org.id))).limit(1)
    : [];

  const today = reunionYmd();
  const monday = mondayOfYmd(today);
  const items: ApprenticeItem[] = [];

  for (const l of apprentices) {
    const [f] = l.formationId ? await db.select({ title: formation.title }).from(formation).where(and(eq(formation.id, l.formationId), eq(formation.organizationId, ctx.org.id))).limit(1) : [];
    const [s] = l.sessionId ? await db.select({ name: trainingSession.name }).from(trainingSession).where(and(eq(trainingSession.id, l.sessionId), eq(trainingSession.organizationId, ctx.org.id))).limit(1) : [];
    const [k] = await db.select({ endDate: contract.endDate }).from(contract).where(and(eq(contract.organizationId, ctx.org.id), eq(contract.learnerId, l.id))).orderBy(desc(contract.createdAt)).limit(1);

    const att = await db
      .select({ a: attendance, title: course.title, startsAt: course.startsAt, endsAt: course.endsAt })
      .from(attendance)
      .innerJoin(course, eq(course.id, attendance.courseId))
      .where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.learnerId, l.id)));
    const presentish = att.filter((x) => x.a.status === "present" || x.a.status === "retard").length;
    const since = Date.now() - 14 * 86_400_000;
    const pendingAbsences = att
      .filter((x) => x.a.status === "absent" && !x.a.justification && x.a.justificationStatus == null && x.startsAt.getTime() >= since)
      .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
      .map((x) => ({ attendanceId: x.a.id, courseTitle: x.title, startsAt: x.startsAt.toISOString(), endsAt: x.endsAt.toISOString() }));

    const gs = await db
      .select({ score: grade.score, absent: grade.absent, outOf: evaluation.outOf, coefficient: evaluation.coefficient })
      .from(grade)
      .innerJoin(evaluation, eq(evaluation.id, grade.evaluationId))
      .where(and(eq(grade.organizationId, ctx.org.id), eq(grade.learnerId, l.id)));
    let sum = 0;
    let coefs = 0;
    for (const g of gs) {
      const sc = num(g.score);
      if (sc == null || g.absent) continue;
      const coef = num(g.coefficient) ?? 1;
      sum += (sc / (g.outOf || 20)) * 20 * coef;
      coefs += coef;
    }

    const weekCourses = l.sessionId
      ? await db
          .select({ startsAt: course.startsAt, status: course.status })
          .from(course)
          .where(and(eq(course.organizationId, ctx.org.id), eq(course.sessionId, l.sessionId), gte(course.startsAt, dayStart(monday)), lt(course.startsAt, dayStart(addDaysYmd(monday, 6)))))
      : [];
    const centreDays = new Set(weekCourses.filter((x) => x.status !== "annulee").map((x) => reunionYmd(x.startsAt)));
    const week = DAY_LABELS.map((label, i) => {
      const day = addDaysYmd(monday, i);
      const place: "C" | "E" | null = centreDays.has(day) ? "C" : i < 5 ? "E" : null;
      return { day, label, place, today: day === today };
    });

    const [next] = l.sessionId
      ? await db
          .select({ title: course.title, startsAt: course.startsAt })
          .from(course)
          .where(and(eq(course.organizationId, ctx.org.id), eq(course.sessionId, l.sessionId), gte(course.startsAt, new Date()), ne(course.status, "annulee")))
          .orderBy(asc(course.startsAt))
          .limit(1)
      : [];

    const sk = await skillsFor(ctx.org.id, l);
    items.push({
      id: l.id,
      userId: l.userId,
      name: fullName(l),
      initials: initiales(fullName(l)),
      formation: f?.title ?? null,
      sessionName: s?.name ?? null,
      filStep: l.filStep,
      filStepIndex: Math.max(0, filIndex(l.filStep as FilStepKey)),
      contractEnd: k?.endDate ?? null,
      attendanceRate: att.length ? presentish / att.length : null,
      average: coefs ? round1(sum / coefs) : null,
      pendingAbsences,
      week,
      livret: {
        id: sk.entry?.id ?? null,
        period: sk.entry?.period ?? currentPeriod(),
        toEvaluate: sk.skills.filter((x) => !x.level).length,
        signed: !!sk.entry?.tutorSignedAt,
      },
      nextCourse: next ? { title: next.title, startsAt: next.startsAt.toISOString() } : null,
    });
  }

  const body: TutorApprenticesResponse = { company: c ?? null, apprentices: items };
  return ok(body);
});

