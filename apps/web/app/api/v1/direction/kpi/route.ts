import { fullName } from "@trame/core";
import { and, attendance, contract, count, course, dashboardLayout, db, desc, eq, gte, inArray, learner, lt, qualiopiProof, trainingSession } from "@trame/db";
import { z } from "zod";
import { apiContext, STAFF } from "@/lib/api/context";
import { ACTIVE_STEPS } from "@/lib/api/courses";
import { handle, ok, readJson } from "@/lib/api/http";
import { addDaysYmd, dayStart, mondayOfYmd, reunionYmd } from "@/lib/api/time";
import type { DirectionKpiResponse, DirectionWidget } from "@/lib/api/types";

const DEFAULT_WIDGETS: DirectionWidget[] = [
  { id: "w1", type: "kpi_apprenants", size: "s" },
  { id: "w2", type: "kpi_assiduite", size: "s" },
  { id: "w3", type: "kpi_contrats", size: "s" },
  { id: "w4", type: "kpi_qualiopi", size: "s" },
  { id: "w5", type: "boost_risques", size: "l" },
  { id: "w6", type: "alertes_absences", size: "l" },
];
const TYPES = ["kpi_apprenants", "kpi_assiduite", "kpi_contrats", "kpi_qualiopi", "kpi_risques", "boost_risques", "alertes_absences"] as const;

/** GET /api/v1/direction/kpi — indicateurs de pilotage de l'espace actif. */
export const GET = handle(async () => {
  const ctx = await apiContext(STAFF);
  const org = ctx.org.id;
  const today = reunionYmd();
  const year = Number(today.slice(0, 4));
  const rentree = dayStart(`${Number(today.slice(5, 7)) >= 9 ? year : year - 1}-09-01`);

  const [active] = await db.select({ n: count() }).from(learner).where(and(eq(learner.organizationId, org), inArray(learner.filStep, ACTIVE_STEPS)));
  const [fresh] = await db.select({ n: count() }).from(learner).where(and(eq(learner.organizationId, org), inArray(learner.filStep, ACTIVE_STEPS), gte(learner.createdAt, rentree)));
  const [risk] = await db.select({ n: count() }).from(learner).where(and(eq(learner.organizationId, org), eq(learner.filStep, "formation"), eq(learner.filAlert, true)));

  const weekStart = dayStart(mondayOfYmd(today));
  const week = await db
    .select({ status: attendance.status, n: count() })
    .from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.organizationId, org), gte(course.startsAt, weekStart), lt(course.startsAt, new Date())))
    .groupBy(attendance.status);
  const total = week.reduce((a, r) => a + r.n, 0);
  const present = week.filter((r) => r.status === "present" || r.status === "retard").reduce((a, r) => a + r.n, 0);

  const signed = await db.select({ startDate: contract.startDate }).from(contract).where(and(eq(contract.organizationId, org), eq(contract.status, "signe")));
  const lateLimit = addDaysYmd(today, -5); // dépôt OPCO attendu dans les 5 jours suivant le début
  const late = signed.filter((c) => c.startDate && c.startDate < lateLimit).length;

  const proofs = await db.select({ indicator: qualiopiProof.indicator, status: qualiopiProof.status }).from(qualiopiProof).where(eq(qualiopiProof.organizationId, org));
  const indicators = new Set(proofs.map((p) => p.indicator));
  const covered = new Set(proofs.filter((p) => p.status === "ok").map((p) => p.indicator));

  const absences = await db
    .select({ learnerId: attendance.learnerId, n: count() })
    .from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.organizationId, org), eq(attendance.status, "absent"), gte(course.startsAt, new Date(Date.now() - 30 * 86_400_000))))
    .groupBy(attendance.learnerId)
    .orderBy(desc(count()))
    .limit(5);
  const people = absences.length
    ? await db
        .select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, sessionName: trainingSession.name })
        .from(learner)
        .leftJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
        .where(and(eq(learner.organizationId, org), inArray(learner.id, absences.map((a) => a.learnerId))))
    : [];

  const [layout] = await db
    .select({ widgets: dashboardLayout.widgets })
    .from(dashboardLayout)
    .where(and(eq(dashboardLayout.userId, ctx.user.id), eq(dashboardLayout.organizationId, org), eq(dashboardLayout.app, "mobile")))
    .limit(1);

  const body: DirectionKpiResponse = {
    orgName: ctx.org.name,
    siteLabel: ctx.tenant.city,
    kpis: {
      activeLearners: active?.n ?? 0,
      newThisYear: fresh?.n ?? 0,
      attendanceWeek: total ? present / total : null,
      contractsToDeposit: signed.length,
      contractsLate: late,
      qualiopi: indicators.size ? covered.size / indicators.size : null,
      nextAudit: ctx.tenant.nextAuditAt,
      atRisk: risk?.n ?? 0,
    },
    absenceAlerts: absences.map((a) => {
      const p = people.find((x) => x.id === a.learnerId);
      return { learnerId: a.learnerId, name: p ? fullName(p) : "Apprenant", sessionName: p?.sessionName ?? null, count: a.n };
    }),
    widgets: layout?.widgets?.length ? layout.widgets : DEFAULT_WIDGETS,
  };
  return ok(body);
});

const Body = z.object({
  widgets: z
    .array(z.object({ id: z.string().min(1).max(20), type: z.enum(TYPES, { message: "Widget inconnu" }), size: z.enum(["s", "m", "l"]) }))
    .max(12, "12 widgets au maximum."),
});

/** POST /api/v1/direction/kpi — enregistre la disposition personnalisée du tableau de bord mobile. */
export const POST = handle(async (req) => {
  const ctx = await apiContext(STAFF);
  const body = await readJson(req, Body);
  await db
    .insert(dashboardLayout)
    .values({ userId: ctx.user.id, organizationId: ctx.org.id, app: "mobile", widgets: body.widgets })
    .onConflictDoUpdate({ target: [dashboardLayout.userId, dashboardLayout.organizationId, dashboardLayout.app], set: { widgets: body.widgets } });
  return ok({ ok: true, widgets: body.widgets });
});
