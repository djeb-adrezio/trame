import "server-only";
import { and, asc, course, db, eq, formation, gte, lt, room, site, trainingSession } from "@trame/db";
import { hhmmOf, ymdOf } from "./time";

export type PlanCourse = {
  id: string;
  sessionId: string;
  sessionName: string;
  formationTitle: string;
  title: string;
  module: string | null;
  trainerUserId: string | null;
  trainerName: string | null;
  roomId: string | null;
  roomName: string | null;
  siteId: string | null;
  siteName: string | null;
  startsAt: Date;
  endsAt: Date;
  mode: string;
  status: string;
};

/** Cours d'un espace sur une plage [from, to[ (toutes sessions, y compris annulés). */
export async function coursesBetween(orgId: string, from: Date, to: Date): Promise<PlanCourse[]> {
  return db
    .select({
      id: course.id, sessionId: course.sessionId, sessionName: trainingSession.name, formationTitle: formation.title,
      title: course.title, module: course.module, trainerUserId: course.trainerUserId, trainerName: course.trainerName,
      roomId: course.roomId, roomName: room.name, siteId: room.siteId, siteName: site.name,
      startsAt: course.startsAt, endsAt: course.endsAt, mode: course.mode, status: course.status,
    })
    .from(course)
    .innerJoin(trainingSession, eq(trainingSession.id, course.sessionId))
    .innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .leftJoin(room, eq(room.id, course.roomId))
    .leftJoin(site, eq(site.id, room.siteId))
    .where(and(eq(course.organizationId, orgId), gte(course.startsAt, from), lt(course.startsAt, to)))
    .orderBy(asc(course.startsAt));
}

const overlaps = (a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }) =>
  a.startsAt.getTime() < b.endsAt.getTime() && b.startsAt.getTime() < a.endsAt.getTime();

const sameTrainer = (a: { trainerUserId: string | null; trainerName: string | null }, b: { trainerUserId: string | null; trainerName: string | null }) =>
  (a.trainerUserId && a.trainerUserId === b.trainerUserId) ||
  (!a.trainerUserId && !b.trainerUserId && !!a.trainerName && a.trainerName.trim().toLowerCase() === b.trainerName?.trim().toLowerCase());

/** Une salle n'est occupée que par un cours en présentiel. */
const usesRoom = (c: { roomId: string | null; mode: string }) => !!c.roomId && c.mode === "presentiel";

export type Conflict = { kind: "salle" | "formateur"; a: PlanCourse; b: PlanCourse };

/** Conflits salle / formateur entre cours non annulés. */
export function detectConflicts(courses: PlanCourse[]): Conflict[] {
  const live = courses.filter((c) => c.status !== "annulee").sort((x, y) => x.startsAt.getTime() - y.startsAt.getTime());
  const out: Conflict[] = [];
  for (let i = 0; i < live.length; i++) {
    const a = live[i]!;
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j]!;
      if (b.startsAt.getTime() >= a.endsAt.getTime()) break;
      if (!overlaps(a, b)) continue;
      if (usesRoom(a) && usesRoom(b) && a.roomId === b.roomId) out.push({ kind: "salle", a, b });
      if (sameTrainer(a, b)) out.push({ kind: "formateur", a, b });
    }
  }
  return out;
}

/**
 * Conflits d'un cours candidat (création / modification) avec les cours existants.
 * Renvoie des phrases lisibles, vides s'il n'y a aucun conflit.
 */
export async function conflictsFor(orgId: string, candidate: { id?: string; roomId: string | null; mode: string; trainerUserId: string | null; trainerName: string | null; startsAt: Date; endsAt: Date }): Promise<string[]> {
  const dayStart = new Date(candidate.startsAt.getTime() - 24 * 3600_000);
  const dayEnd = new Date(candidate.endsAt.getTime() + 24 * 3600_000);
  const around = await coursesBetween(orgId, dayStart, dayEnd);
  const msgs: string[] = [];
  for (const c of around) {
    if (c.id === candidate.id || c.status === "annulee" || !overlaps(c, candidate)) continue;
    const when = `${ymdOf(c.startsAt).split("-").reverse().join("/")} ${hhmmOf(c.startsAt)}–${hhmmOf(c.endsAt)}`;
    if (usesRoom(candidate) && usesRoom(c) && c.roomId === candidate.roomId) msgs.push(`${c.roomName ?? "La salle"} est déjà réservée (${c.sessionName} · ${c.title}, ${when}).`);
    if (sameTrainer(c, candidate)) msgs.push(`${c.trainerName ?? "Le formateur"} intervient déjà (${c.sessionName} · ${c.title}, ${when}).`);
  }
  return msgs;
}

/** Répartition en colonnes des cours qui se chevauchent dans une journée. */
export function lanes<T extends { id: string; startsAt: Date; endsAt: Date }>(items: T[]): Map<string, { lane: number; of: number; cluster: number }> {
  const sorted = [...items].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime() || b.endsAt.getTime() - a.endsAt.getTime());
  const res = new Map<string, { lane: number; of: number; cluster: number }>();
  let clusterNo = 0;
  let cluster: T[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = 0;
  const flush = () => {
    const of = laneEnds.length;
    for (const it of cluster) res.get(it.id)!.of = of;
    cluster = [];
    laneEnds = [];
    clusterNo++;
  };
  for (const it of sorted) {
    if (cluster.length && it.startsAt.getTime() >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= it.startsAt.getTime());
    if (lane === -1) { lane = laneEnds.length; laneEnds.push(it.endsAt.getTime()); } else laneEnds[lane] = it.endsAt.getTime();
    res.set(it.id, { lane, of: 1, cluster: clusterNo });
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.endsAt.getTime());
  }
  if (cluster.length) flush();
  return res;
}
