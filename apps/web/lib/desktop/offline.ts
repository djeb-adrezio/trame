import "server-only";
import { isStaff } from "@trame/core";
import {
  and, asc, attendance, auditLog, course, db, eq, formation, gte, inArray, learner, lt, member, ne, room, site, trainingSession,
} from "@trame/db";
import type { DeviceContext } from "./licence";
import type { SyncRecord } from "./schemas";
import { nowSeconds, signToken, type PackTokenPayload } from "./token";

const TZ = "Indian/Reunion";
/** Durée de validité d'un pack : couvre un épisode cyclonique long (réseau coupé plusieurs jours). */
export const PACK_TTL_SECONDS = 10 * 24 * 3600;
/** Étapes du Fil où l'apprenant suit effectivement les cours (même règle que le planning). */
const IN_CLASS_STEPS = ["formation", "examen"];

/** Début de la journée (fuseau de La Réunion, UTC+4 sans heure d'été) contenant `d`. */
export function reunionDayStart(d = new Date()): Date {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return new Date(`${ymd}T00:00:00+04:00`);
}

export type Viewer = { userId: string; name: string; role: string };

/** Rôle de l'utilisateur dans l'espace du poste (null s'il n'en est pas membre). */
export async function roleInOrg(userId: string, orgId: string): Promise<string | null> {
  const [m] = await db.select({ role: member.role }).from(member)
    .where(and(eq(member.userId, userId), eq(member.organizationId, orgId))).limit(1);
  return m?.role ?? null;
}

export function canTakeAttendance(role: string | null): boolean {
  return isStaff(role) || role === "formateur";
}

export async function buildOfflinePack(device: DeviceContext, viewer: Viewer, days: number) {
  const orgId = device.token.org;
  const from = reunionDayStart();
  const to = new Date(from.getTime() + days * 86_400_000);
  const own = !isStaff(viewer.role); // formateur : uniquement ses cours

  const courses = await db
    .select({
      id: course.id, title: course.title, module: course.module, sessionId: course.sessionId,
      sessionName: trainingSession.name, formationTitle: formation.title,
      trainerName: course.trainerName, trainerUserId: course.trainerUserId,
      roomName: room.name, siteName: site.name, siteCity: site.city,
      startsAt: course.startsAt, endsAt: course.endsAt, mode: course.mode, status: course.status,
    })
    .from(course)
    .innerJoin(trainingSession, eq(trainingSession.id, course.sessionId))
    .leftJoin(formation, eq(formation.id, trainingSession.formationId))
    .leftJoin(room, eq(room.id, course.roomId))
    .leftJoin(site, eq(site.id, room.siteId))
    .where(and(
      eq(course.organizationId, orgId),
      gte(course.startsAt, from),
      lt(course.startsAt, to),
      ne(course.status, "annulee"),
      ...(own ? [eq(course.trainerUserId, viewer.userId)] : []),
    ))
    .orderBy(asc(course.startsAt))
    .limit(500);

  const sessionIds = [...new Set(courses.map((c) => c.sessionId))];
  const learners = sessionIds.length
    ? await db
      .select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, sessionId: learner.sessionId, disability: learner.disability })
      .from(learner)
      .where(and(eq(learner.organizationId, orgId), inArray(learner.sessionId, sessionIds), inArray(learner.filStep, IN_CLASS_STEPS)))
      .orderBy(asc(learner.lastName), asc(learner.firstName))
    : [];

  const courseIds = courses.map((c) => c.id);
  const existing = courseIds.length
    ? await db
      .select({ courseId: attendance.courseId, learnerId: attendance.learnerId, status: attendance.status, method: attendance.method, signedAt: attendance.signedAt })
      .from(attendance)
      .where(and(eq(attendance.organizationId, orgId), inArray(attendance.courseId, courseIds)))
    : [];

  const bySession = new Map<string, string[]>();
  for (const l of learners) {
    if (!l.sessionId) continue;
    const list = bySession.get(l.sessionId) ?? [];
    list.push(l.id);
    bySession.set(l.sessionId, list);
  }

  const iat = nowSeconds();
  const pack: PackTokenPayload = {
    typ: "pack", org: orgId, aid: device.token.aid, uid: viewer.userId,
    from: from.toISOString(), to: to.toISOString(), own, iat, exp: iat + PACK_TTL_SECONDS,
  };

  return {
    ok: true as const,
    generatedAt: new Date(iat * 1000).toISOString(),
    expiresAt: new Date(pack.exp * 1000).toISOString(),
    period: { from: pack.from, to: pack.to, days },
    organization: device.org,
    user: { id: viewer.userId, name: viewer.name, role: viewer.role, ownCoursesOnly: own },
    packToken: signToken(pack),
    courses: courses.map(({ trainerUserId: _t, ...c }) => ({
      ...c,
      startsAt: c.startsAt.toISOString(),
      endsAt: c.endsAt.toISOString(),
      learnerIds: bySession.get(c.sessionId) ?? [],
    })),
    learners: learners.map(({ sessionId: _s, ...l }) => l),
    attendance: existing.map((a) => ({ ...a, signedAt: a.signedAt?.toISOString() ?? null })),
  };
}

/* =====================================================================
 * Synchronisation des émargements faits hors ligne
 * ===================================================================== */

export type SyncOutcome = "cree" | "mis_a_jour" | "deja_a_jour" | "conserve" | "rejete";
export type SyncResult = { clientId: string; result: SyncOutcome; message?: string };

const PRESENT = new Set(["present", "retard"]);

export async function syncAttendance(device: DeviceContext, pack: PackTokenPayload, records: SyncRecord[]) {
  const orgId = device.token.org;
  const results: SyncResult[] = [];
  const from = new Date(pack.from).getTime();
  const to = new Date(pack.to).getTime();
  const maxFuture = Date.now() + 10 * 60_000;

  // Plusieurs saisies pour le même apprenant et le même cours : seule la plus récente compte.
  const latest = new Map<string, SyncRecord>();
  for (const r of records) {
    const k = `${r.courseId}|${r.learnerId}`;
    const prev = latest.get(k);
    if (!prev || new Date(r.signedAt).getTime() >= new Date(prev.signedAt).getTime()) {
      if (prev) results.push({ clientId: prev.clientId, result: "deja_a_jour", message: "Remplacé par une saisie plus récente du même envoi." });
      latest.set(k, r);
    } else {
      results.push({ clientId: r.clientId, result: "deja_a_jour", message: "Remplacé par une saisie plus récente du même envoi." });
    }
  }
  const unique = [...latest.values()];
  const courseIds = [...new Set(unique.map((r) => r.courseId))];
  const learnerIds = [...new Set(unique.map((r) => r.learnerId))];

  const counts: Record<SyncOutcome, number> = { cree: 0, mis_a_jour: 0, deja_a_jour: 0, conserve: 0, rejete: 0 };

  await db.transaction(async (tx) => {
    const courses = await tx.select({ id: course.id, sessionId: course.sessionId, startsAt: course.startsAt, status: course.status, trainerUserId: course.trainerUserId })
      .from(course).where(and(eq(course.organizationId, orgId), inArray(course.id, courseIds)));
    const learners = await tx.select({ id: learner.id, sessionId: learner.sessionId })
      .from(learner).where(and(eq(learner.organizationId, orgId), inArray(learner.id, learnerIds)));
    const existing = await tx.select().from(attendance)
      .where(and(eq(attendance.organizationId, orgId), inArray(attendance.courseId, courseIds), inArray(attendance.learnerId, learnerIds)));

    const cMap = new Map(courses.map((c) => [c.id, c]));
    const lMap = new Map(learners.map((l) => [l.id, l]));
    const eMap = new Map(existing.map((a) => [`${a.courseId}|${a.learnerId}`, a]));

    for (const r of unique) {
      const reject = (message: string) => results.push({ clientId: r.clientId, result: "rejete", message });
      const c = cMap.get(r.courseId);
      if (!c) { reject("Cours introuvable dans cet espace."); continue; }
      if (c.status === "annulee") { reject("Ce cours a été annulé."); continue; }
      const t = c.startsAt.getTime();
      if (t < from || t >= to) { reject("Ce cours ne fait pas partie du pack hors ligne de ce poste."); continue; }
      if (pack.own && c.trainerUserId !== pack.uid) { reject("Ce cours n'est pas l'un des vôtres."); continue; }
      const l = lMap.get(r.learnerId);
      if (!l) { reject("Apprenant introuvable dans cet espace."); continue; }
      if (l.sessionId !== c.sessionId) { reject("Cet apprenant n'est pas inscrit dans le groupe de ce cours."); continue; }
      const signedAt = new Date(r.signedAt);
      if (signedAt.getTime() > maxFuture) { reject("Date d'émargement dans le futur : vérifiez l'horloge du poste."); continue; }

      const present = PRESENT.has(r.status);
      const values = {
        status: r.status,
        method: present ? r.method : null,
        signedAt: present ? signedAt : null,
        justification: r.status === "excuse" || r.status === "absent" ? (r.justification ?? null) : null,
        justificationStatus: r.justification && !present ? "en_attente" : null,
        syncedFromOffline: true,
      };

      const prev = eMap.get(`${r.courseId}|${r.learnerId}`);
      if (!prev) {
        const inserted = await tx.insert(attendance)
          .values({ organizationId: orgId, courseId: r.courseId, learnerId: r.learnerId, ...values })
          .onConflictDoNothing({ target: [attendance.courseId, attendance.learnerId] })
          .returning({ id: attendance.id });
        const outcome: SyncOutcome = inserted.length ? "cree" : "deja_a_jour";
        results.push({ clientId: r.clientId, result: outcome, ...(inserted.length ? {} : { message: "Un émargement existait déjà ; il est conservé." }) });
        continue;
      }
      // Une signature de l'apprenant (QR code, signature) est une preuve : elle n'est jamais écrasée.
      if (prev.method === "qr" || prev.method === "signature") {
        results.push({ clientId: r.clientId, result: "conserve", message: "L'apprenant avait déjà signé lui-même ; sa signature est conservée." });
        continue;
      }
      if (prev.status === values.status && prev.method === values.method) {
        results.push({ clientId: r.clientId, result: "deja_a_jour" });
        continue;
      }
      const prevAt = (prev.signedAt ?? prev.createdAt).getTime();
      if (prevAt > signedAt.getTime()) {
        results.push({ clientId: r.clientId, result: "conserve", message: "Une saisie plus récente existe déjà en ligne ; elle est conservée." });
        continue;
      }
      await tx.update(attendance).set(values).where(and(eq(attendance.id, prev.id), eq(attendance.organizationId, orgId)));
      results.push({ clientId: r.clientId, result: "mis_a_jour" });
    }

    for (const r of results) counts[r.result]++;
    await tx.insert(auditLog).values({
      organizationId: orgId,
      actorUserId: pack.uid,
      actorLabel: `Poste ${device.activation?.deviceName ?? "desktop"}`,
      action: "Synchronisation d'émargements hors ligne",
      target: `${records.length} saisie(s)`,
      result: counts.rejete ? "erreur" : "ok",
      meta: { activationId: device.token.aid, ...counts },
    });
  });

  return { ok: true as const, results, counts, syncedAt: new Date().toISOString() };
}
