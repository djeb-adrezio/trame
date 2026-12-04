"use server";

import { asStaff, audit, bool, fail, ok, optStr, str, type ActionState } from "@/lib/pedago/action";
import { conflictsFor } from "@/lib/pedago/planning";
import { addDaysYmd, atReunion, fmtYmd, isHhmm, isYmd, todayYmd } from "@/lib/pedago/time";
import { and, attendance, count, course, cycloneAlert, db, desc, eq, gte, inArray, learner, lt, member, notification, room, trainingSession, user } from "@trame/db";
import { revalidatePath } from "next/cache";

const MODES = ["presentiel", "distanciel", "entreprise"] as const;

/** Création ou modification d'un cours (avec répétition hebdomadaire et contrôle des conflits). */
export async function saveCourse(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const id = optStr(fd, "id");
    const sessionId = str(fd, "sessionId");
    const title = str(fd, "title");
    const date = str(fd, "date");
    const start = str(fd, "start");
    const end = str(fd, "end");
    const mode = str(fd, "mode") as (typeof MODES)[number];
    const roomId = optStr(fd, "roomId");
    const trainer = str(fd, "trainer");
    const repeat = Math.min(30, Math.max(0, Number(str(fd, "repeat") || 0) || 0));
    const force = bool(fd, "forcer");

    if (!sessionId) return fail("Choisissez la session concernée.");
    if (!title) return fail("Indiquez l'intitulé du cours.");
    if (!isYmd(date)) return fail("La date du cours est invalide.");
    if (!isHhmm(start) || !isHhmm(end)) return fail("Les heures de début et de fin sont invalides.");
    if (end <= start) return fail("L'heure de fin doit être après l'heure de début.");
    if (!MODES.includes(mode)) return fail("Modalité inconnue.");

    const [sess] = await db.select({ id: trainingSession.id }).from(trainingSession).where(and(eq(trainingSession.id, sessionId), eq(trainingSession.organizationId, ctx.org.id)));
    if (!sess) return fail("Session introuvable dans votre espace.");
    if (roomId) {
      const [r] = await db.select({ id: room.id }).from(room).where(and(eq(room.id, roomId), eq(room.organizationId, ctx.org.id)));
      if (!r) return fail("Salle introuvable dans votre espace.");
    }

    // Formateur : membre de l'espace (« user:<id> ») ou intervenant externe (nom libre).
    let trainerUserId: string | null = null;
    let trainerName: string | null = null;
    if (trainer.startsWith("user:")) {
      const uid = trainer.slice(5);
      const [m] = await db.select({ name: user.name }).from(member).innerJoin(user, eq(user.id, member.userId)).where(and(eq(member.organizationId, ctx.org.id), eq(member.userId, uid)));
      if (!m) return fail("Ce formateur n'appartient pas à votre espace.");
      trainerUserId = uid;
      trainerName = m.name;
    } else if (trainer === "externe") {
      trainerName = optStr(fd, "trainerName");
      if (!trainerName) return fail("Indiquez le nom de l'intervenant.");
    }

    const occurrences = id ? [date] : Array.from({ length: repeat + 1 }, (_, i) => addDaysYmd(date, i * 7));
    const slots = occurrences.map((d) => ({ startsAt: atReunion(d, start), endsAt: atReunion(d, end) }));

    if (!force) {
      const issues: string[] = [];
      for (const s of slots) {
        const c = await conflictsFor(ctx.org.id, { id: id ?? undefined, roomId, mode, trainerUserId, trainerName, ...s });
        issues.push(...c);
        if (issues.length >= 4) break;
      }
      if (issues.length) return fail(issues.slice(0, 3).join(" ") + (issues.length > 3 ? " …" : ""), { conflict: true });
    }

    const values = { sessionId, title, module: optStr(fd, "module"), trainerUserId, trainerName, roomId, mode };
    if (id) {
      const status = str(fd, "status");
      const res = await db.update(course)
        .set({ ...values, ...slots[0]!, ...(["prevue", "terminee", "annulee"].includes(status) ? { status } : {}) })
        .where(and(eq(course.id, id), eq(course.organizationId, ctx.org.id)))
        .returning({ id: course.id });
      if (!res.length) return fail("Cours introuvable.");
      revalidatePath("/app/planning");
      revalidatePath("/app/emargement");
      return ok("Cours mis à jour.");
    }
    await db.insert(course).values(slots.map((s) => ({ organizationId: ctx.org.id, ...values, ...s, status: "prevue" })));
    revalidatePath("/app/planning");
    revalidatePath("/app/emargement");
    return ok(slots.length > 1 ? `${slots.length} cours planifiés (chaque semaine).` : "Cours planifié.");
  });
}

async function setStatus(id: string, status: "prevue" | "annulee") {
  return asStaff(async (ctx) => {
    const res = await db.update(course).set({ status }).where(and(eq(course.id, id), eq(course.organizationId, ctx.org.id))).returning({ id: course.id });
    if (!res.length) return fail("Cours introuvable.");
    revalidatePath("/app/planning");
    revalidatePath("/app/emargement");
    return ok(status === "annulee" ? "Cours annulé." : "Cours rétabli.");
  });
}

export async function cancelCourse(id: string): Promise<ActionState> {
  return setStatus(id, "annulee");
}

export async function restoreCourse(id: string): Promise<ActionState> {
  return setStatus(id, "prevue");
}

export async function deleteCourse(id: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const [{ n } = { n: 0 }] = await db.select({ n: count() }).from(attendance).where(and(eq(attendance.courseId, id), eq(attendance.organizationId, ctx.org.id)));
    if (n > 0) return fail("Ce cours a déjà des émargements : annulez-le plutôt que de le supprimer.");
    const res = await db.delete(course).where(and(eq(course.id, id), eq(course.organizationId, ctx.org.id))).returning({ id: course.id });
    if (!res.length) return fail("Cours introuvable.");
    revalidatePath("/app/planning");
    return ok("Cours supprimé.");
  });
}

/**
 * Plan de repli cyclonique : bascule à distance tous les cours en présentiel prévus
 * sur une plage de jours et prévient les apprenants concernés (notification).
 */
async function switchRange(fromYmd: string, toYmd: string, reason: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const from = atReunion(fromYmd);
    const to = atReunion(addDaysYmd(toYmd, 1));
    const changed = await db.update(course)
      .set({ mode: "distanciel" })
      .where(and(eq(course.organizationId, ctx.org.id), eq(course.mode, "presentiel"), eq(course.status, "prevue"), gte(course.startsAt, from), lt(course.startsAt, to)))
      .returning({ id: course.id, sessionId: course.sessionId });
    if (!changed.length) return ok("Aucun cours en présentiel à basculer sur cette période.");
    const sessionIds = [...new Set(changed.map((c) => c.sessionId))];
    const learners = await db.select({ userId: learner.userId }).from(learner)
      .where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.sessionId, sessionIds), inArray(learner.filStep, ["formation", "examen"])));
    const label = fromYmd === toYmd ? `du ${fmtYmd(fromYmd, { weekday: "long", day: "numeric", month: "long" })}` : `du ${fmtYmd(fromYmd, { day: "numeric", month: "long" })} au ${fmtYmd(toYmd, { day: "numeric", month: "long" })}`;
    const notifs = learners.filter((l) => l.userId).map((l) => ({
      organizationId: ctx.org.id, userId: l.userId!, kind: "alerte", title: "Vos cours passent à distance",
      body: `${reason} Les cours ${label} ont lieu en classe virtuelle. Le lien vous sera communiqué par votre formateur.`, href: "/portail/apprenant",
    }));
    if (notifs.length) await db.insert(notification).values(notifs);
    await audit(ctx, "planning.bascule_distanciel", `${fromYmd}..${toYmd}`, { cours: changed.length });
    revalidatePath("/app/planning");
    revalidatePath("/app/emargement");
    return ok(`${changed.length} cours basculés à distance · ${notifs.length} apprenants prévenus.`);
  });
}

export async function switchDayRemote(_: ActionState, fd: FormData): Promise<ActionState> {
  const from = str(fd, "from");
  const to = str(fd, "to") || from;
  if (!isYmd(from) || !isYmd(to) || to < from) return fail("Choisissez une période valide.");
  return switchRange(from, to, "Mesure de précaution (alerte météo).");
}

/** Bascule à distance pendant l'alerte cyclonique active (aujourd'hui jusqu'à la fin de l'alerte). */
export async function switchAlertRemote(): Promise<ActionState> {
  const [alert] = await db.select().from(cycloneAlert).where(eq(cycloneAlert.active, true)).orderBy(desc(cycloneAlert.startsAt)).limit(1);
  if (!alert) return fail("Aucune alerte cyclonique en cours.");
  const today = todayYmd();
  const end = alert.endsAt ? new Intl.DateTimeFormat("en-CA", { timeZone: "Indian/Reunion" }).format(alert.endsAt) : addDaysYmd(today, 1);
  return switchRange(today, end < today ? today : end, `Alerte cyclonique${alert.name ? ` ${alert.name}` : ""}.`);
}
