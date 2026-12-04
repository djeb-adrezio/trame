import "server-only";
import { and, asc, attendance, count, course, db, eq, inArray, learner, room, site, trainingSession } from "@trame/db";

/** Condition SQL Drizzle (sans dépendre directement de drizzle-orm). */
export type SQL = NonNullable<ReturnType<typeof and>>;
import { reunionYmd } from "./time";
import type { AttendanceSummary, PlanningCourse } from "./types";

export const ACTIVE_STEPS = ["formation", "examen"];

export type CourseRow = {
  c: typeof course.$inferSelect;
  roomName: string | null;
  siteName: string | null;
  siteCity: string | null;
  sessionName: string;
};

/** Cours de l'espace (toujours filtrés par `organization_id`) avec salle, site et session. */
export function findCourses(orgId: string, where?: SQL, limit = 500): Promise<CourseRow[]> {
  return db
    .select({
      c: course,
      roomName: room.name,
      siteName: site.name,
      siteCity: site.city,
      sessionName: trainingSession.name,
    })
    .from(course)
    .innerJoin(trainingSession, eq(trainingSession.id, course.sessionId))
    .leftJoin(room, eq(room.id, course.roomId))
    .leftJoin(site, eq(site.id, room.siteId))
    .where(where ? and(eq(course.organizationId, orgId), where) : eq(course.organizationId, orgId))
    .orderBy(asc(course.startsAt))
    .limit(limit);
}

export async function findCourse(orgId: string, courseId: string): Promise<CourseRow | null> {
  const [r] = await findCourses(orgId, eq(course.id, courseId), 1);
  return r ?? null;
}

export function toPlanningCourse(r: CourseRow, extra: Partial<PlanningCourse> = {}): PlanningCourse {
  return {
    id: r.c.id,
    title: r.c.title,
    module: r.c.module,
    startsAt: r.c.startsAt.toISOString(),
    endsAt: r.c.endsAt.toISOString(),
    day: reunionYmd(r.c.startsAt),
    mode: r.c.mode,
    status: r.c.status,
    room: r.roomName,
    site: r.siteName ?? r.siteCity ?? null,
    trainerName: r.c.trainerName,
    sessionName: r.sessionName,
    myAttendance: null,
    ...extra,
  };
}

/** Effectif attendu (apprenants en formation ou en examen) par session. */
export async function expectedBySession(orgId: string, sessionIds: string[]) {
  const map = new Map<string, number>();
  if (!sessionIds.length) return map;
  const rows = await db
    .select({ sessionId: learner.sessionId, n: count() })
    .from(learner)
    .where(and(eq(learner.organizationId, orgId), inArray(learner.sessionId, sessionIds), inArray(learner.filStep, ACTIVE_STEPS)))
    .groupBy(learner.sessionId);
  for (const r of rows) if (r.sessionId) map.set(r.sessionId, r.n);
  return map;
}

/** Synthèse d'émargement par cours. */
export async function summaries(orgId: string, courses: { id: string; sessionId: string }[]) {
  const out = new Map<string, AttendanceSummary>();
  if (!courses.length) return out;
  const expected = await expectedBySession(orgId, [...new Set(courses.map((c) => c.sessionId))]);
  const rows = await db
    .select({ courseId: attendance.courseId, status: attendance.status, n: count() })
    .from(attendance)
    .where(and(eq(attendance.organizationId, orgId), inArray(attendance.courseId, courses.map((c) => c.id))))
    .groupBy(attendance.courseId, attendance.status);
  for (const c of courses) {
    const s: AttendanceSummary = { expected: expected.get(c.sessionId) ?? 0, present: 0, late: 0, absent: 0, excused: 0, unmarked: 0 };
    for (const r of rows.filter((x) => x.courseId === c.id)) {
      if (r.status === "present") s.present += r.n;
      else if (r.status === "retard") s.late += r.n;
      else if (r.status === "absent") s.absent += r.n;
      else if (r.status === "excuse") s.excused += r.n;
    }
    s.unmarked = Math.max(0, s.expected - s.present - s.late - s.absent - s.excused);
    out.set(c.id, s);
  }
  return out;
}

/** Heures (arrondies au quart d'heure) entre deux instants. */
export function hoursBetween(a: Date, b: Date) {
  return Math.round(((b.getTime() - a.getTime()) / 3_600_000) * 4) / 4;
}
