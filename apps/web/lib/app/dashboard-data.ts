import "server-only";
import { FIL_STEPS, fullName, indicatorsFor, type FilStepKey } from "@trame/core";
import {
  and, application, attendance, asc, contract, count, course, db, desc, eq, formation, gte, inArray, invoice, isNotNull, isNull,
  learner, lt, lte, ne, or, qualiopiProof, room, sql, trainingSession,
} from "@trame/db";
import { cache } from "react";
import type { OrgContext } from "./ctx";

const DAY = 86_400_000;

/** Date du jour à La Réunion (AAAA-MM-JJ) et bornes de la journée. */
export function reunionToday(now = new Date()) {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Indian/Reunion", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const start = new Date(`${ymd}T00:00:00+04:00`);
  return { ymd, start, end: new Date(start.getTime() + DAY) };
}
export function ymdPlus(ymd: string, days: number): string {
  return new Date(new Date(`${ymd}T12:00:00+04:00`).getTime() + days * DAY).toISOString().slice(0, 10);
}

const num = (v: unknown) => Number(v ?? 0) || 0;

/**
 * Chiffres de l'espace pour le tableau de bord, le briefing et Boost.
 * Toutes les requêtes sont filtrées par l'espace courant.
 */
export const loadDashboardData = cache(async (ctx: OrgContext) => {
  const org = ctx.org.id;
  const { ymd: today, start, end } = reunionToday();
  const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+04:00`);
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const weekAgo = new Date(Date.now() - 7 * DAY);
  const twoWeeksAgo = new Date(Date.now() - 14 * DAY);
  const in15 = ymdPlus(today, 15);
  const fiveDaysAgo = ymdPlus(today, -5);

  const [
    steps, [newMonth], contractsByStatus, lateDeposits, trialEnding, attWeek, attPrev, proofs, [inv], lateInvoices, [lateInvAgg],
    alerts, coursesToday, interviewsToday, recentApps, [appsPending], awaitingOpco,
  ] = await Promise.all([
    db.select({ step: learner.filStep, n: count(), alerts: sql<string>`sum(case when ${learner.filAlert} then 1 else 0 end)` })
      .from(learner).where(eq(learner.organizationId, org)).groupBy(learner.filStep),
    db.select({ n: count() }).from(learner).where(and(eq(learner.organizationId, org), gte(learner.createdAt, monthStart))),
    db.select({ status: contract.status, n: count() }).from(contract).where(eq(contract.organizationId, org)).groupBy(contract.status),
    db.select({ id: contract.id, startDate: contract.startDate, funder: contract.funder, firstName: learner.firstName, lastName: learner.lastName, learnerId: learner.id })
      .from(contract).innerJoin(learner, eq(learner.id, contract.learnerId))
      .where(and(eq(contract.organizationId, org), inArray(contract.status, ["signe", "a_signer"]), isNull(contract.depositedAt), isNotNull(contract.startDate), lt(contract.startDate, fiveDaysAgo)))
      .orderBy(asc(contract.startDate)).limit(8),
    db.select({ id: contract.id, trialEndDate: contract.trialEndDate, firstName: learner.firstName, lastName: learner.lastName, learnerId: learner.id })
      .from(contract).innerJoin(learner, eq(learner.id, contract.learnerId))
      .where(and(eq(contract.organizationId, org), gte(contract.trialEndDate, today), lte(contract.trialEndDate, in15), inArray(contract.status, ["signe", "depose", "accepte"])))
      .orderBy(asc(contract.trialEndDate)).limit(8),
    db.select({ status: attendance.status, n: count() }).from(attendance).innerJoin(course, eq(course.id, attendance.courseId))
      .where(and(eq(attendance.organizationId, org), gte(course.startsAt, weekAgo), lt(course.startsAt, end))).groupBy(attendance.status),
    db.select({ status: attendance.status, n: count() }).from(attendance).innerJoin(course, eq(course.id, attendance.courseId))
      .where(and(eq(attendance.organizationId, org), gte(course.startsAt, twoWeeksAgo), lt(course.startsAt, weekAgo))).groupBy(attendance.status),
    db.select({ indicator: qualiopiProof.indicator, status: qualiopiProof.status }).from(qualiopiProof).where(eq(qualiopiProof.organizationId, org)),
    db.select({
      billed: sql<string>`coalesce(sum(case when ${invoice.status} in ('emise','payee','en_retard') then ${invoice.amountCents} else 0 end),0)`,
      paid: sql<string>`coalesce(sum(case when ${invoice.status} = 'payee' then ${invoice.amountCents} else 0 end),0)`,
      pending: sql<string>`coalesce(sum(case when ${invoice.status} in ('emise','en_retard') then ${invoice.amountCents} else 0 end),0)`,
    }).from(invoice).where(and(eq(invoice.organizationId, org), gte(invoice.issuedAt, yearStart))),
    db.select({ id: invoice.id, number: invoice.number, payerName: invoice.payerName, payerType: invoice.payerType, amountCents: invoice.amountCents, dueAt: invoice.dueAt })
      .from(invoice)
      .where(and(eq(invoice.organizationId, org), or(eq(invoice.status, "en_retard"), and(eq(invoice.status, "emise"), lt(invoice.dueAt, today)))))
      .orderBy(asc(invoice.dueAt)).limit(6),
    db.select({ n: count(), total: sql<string>`coalesce(sum(${invoice.amountCents}),0)` }).from(invoice)
      .where(and(eq(invoice.organizationId, org), or(eq(invoice.status, "en_retard"), and(eq(invoice.status, "emise"), lt(invoice.dueAt, today))))),
    db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, reason: learner.filAlertReason, step: learner.filStep, updatedAt: learner.updatedAt, formation: formation.title })
      .from(learner).leftJoin(formation, eq(formation.id, learner.formationId))
      .where(and(eq(learner.organizationId, org), eq(learner.filAlert, true))).orderBy(desc(learner.updatedAt)).limit(8),
    db.select({ id: course.id, title: course.title, startsAt: course.startsAt, endsAt: course.endsAt, trainerName: course.trainerName, mode: course.mode, status: course.status, room: room.name, session: trainingSession.name })
      .from(course).leftJoin(room, eq(room.id, course.roomId)).leftJoin(trainingSession, eq(trainingSession.id, course.sessionId))
      .where(and(eq(course.organizationId, org), gte(course.startsAt, start), lt(course.startsAt, end), ne(course.status, "annulee"))).orderBy(asc(course.startsAt)).limit(12),
    db.select({ id: application.id, interviewAt: application.interviewAt, firstName: learner.firstName, lastName: learner.lastName, formation: formation.title })
      .from(application).innerJoin(learner, eq(learner.id, application.learnerId)).innerJoin(formation, eq(formation.id, application.formationId))
      .where(and(eq(application.organizationId, org), gte(application.interviewAt, start), lt(application.interviewAt, end))).orderBy(asc(application.interviewAt)).limit(8),
    db.select({ id: application.id, status: application.status, score: application.score, createdAt: application.createdAt, firstName: learner.firstName, lastName: learner.lastName, formation: formation.title, missing: application.missingDocuments })
      .from(application).innerJoin(learner, eq(learner.id, application.learnerId)).innerJoin(formation, eq(formation.id, application.formationId))
      .where(eq(application.organizationId, org)).orderBy(desc(application.createdAt)).limit(6),
    db.select({ n: count() }).from(application).where(and(eq(application.organizationId, org), inArray(application.status, ["nouvelle", "a_completer", "test", "entretien"]))),
    db.select({ id: contract.id, depositedAt: contract.depositedAt, funder: contract.funder, npecCents: contract.npecCents, firstName: learner.firstName, lastName: learner.lastName })
      .from(contract).innerJoin(learner, eq(learner.id, contract.learnerId))
      .where(and(eq(contract.organizationId, org), eq(contract.status, "depose"))).orderBy(asc(contract.depositedAt)).limit(8),
  ]);

  /* Le Fil */
  const byStep = new Map(steps.map((s) => [s.step, { n: num(s.n), alerts: num(s.alerts) }]));
  const fil = FIL_STEPS.map((s) => ({ key: s.key as FilStepKey, label: s.label, n: byStep.get(s.key)?.n ?? 0, alerts: byStep.get(s.key)?.alerts ?? 0 }));
  const filTotal = fil.reduce((a, s) => a + s.n, 0);
  const enFormation = byStep.get("formation")?.n ?? 0;
  const sansEntreprise = (byStep.get("admission")?.n ?? 0) + (byStep.get("entreprise")?.n ?? 0);

  /* Contrats */
  const cs = Object.fromEntries(contractsByStatus.map((c) => [c.status, num(c.n)])) as Record<string, number>;
  const contratsATraiter = (cs.brouillon ?? 0) + (cs.a_signer ?? 0) + (cs.signe ?? 0);

  /* Assiduité */
  const rate = (rows: { status: string; n: number }[]) => {
    const total = rows.reduce((a, r) => a + num(r.n), 0);
    const ok = rows.filter((r) => r.status === "present" || r.status === "retard").reduce((a, r) => a + num(r.n), 0);
    return { total, rate: total ? ok / total : null, absents: rows.filter((r) => r.status === "absent").reduce((a, r) => a + num(r.n), 0) };
  };
  const att = rate(attWeek);
  const attPrevious = rate(attPrev);

  /* Qualiopi */
  const indicators = indicatorsFor((ctx.tenant.type as "cfa" | "of" | "cfa_of") ?? "of");
  const okSet = new Set(proofs.filter((p) => p.status === "ok").map((p) => p.indicator));
  const reviewSet = new Set(proofs.filter((p) => p.status === "a_revoir").map((p) => p.indicator));
  const covered = indicators.filter((i) => okSet.has(i.n)).length;
  const byCriterion = [1, 2, 3, 4, 5, 6, 7].map((c) => {
    const inds = indicators.filter((i) => i.criterion === c);
    return { criterion: c, total: inds.length, ok: inds.filter((i) => okSet.has(i.n)).length };
  });
  const missingIndicators = indicators.filter((i) => !okSet.has(i.n) && !reviewSet.has(i.n)).map((i) => i.n);

  return {
    today,
    fil, filTotal, enFormation, sansEntreprise, newThisMonth: num(newMonth?.n),
    contrats: { byStatus: cs, aTraiter: contratsATraiter, lateDeposits, trialEnding, awaitingOpco, deposes: cs.depose ?? 0, acceptes: cs.accepte ?? 0 },
    assiduite: { ...att, previous: attPrevious.rate },
    qualiopi: { covered, total: indicators.length, rate: indicators.length ? covered / indicators.length : 0, byCriterion, missing: missingIndicators, review: reviewSet.size, nextAuditAt: ctx.tenant.nextAuditAt },
    factures: { billed: num(inv?.billed), paid: num(inv?.paid), pending: num(inv?.pending), late: lateInvoices, lateCount: num(lateInvAgg?.n), lateTotal: num(lateInvAgg?.total) },
    alerts: alerts.map((a) => ({ ...a, name: fullName(a) })),
    agenda: [
      ...coursesToday.map((c) => ({ kind: "cours" as const, id: c.id, at: c.startsAt, end: c.endsAt, title: c.title, sub: [c.session, c.room, c.trainerName].filter(Boolean).join(" · "), mode: c.mode })),
      ...interviewsToday.map((i) => ({ kind: "entretien" as const, id: i.id, at: i.interviewAt as Date, end: null, title: `Entretien — ${fullName(i)}`, sub: i.formation, mode: "entretien" })),
    ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime()),
    candidatures: { recent: recentApps.map((a) => ({ ...a, name: fullName(a) })), pending: num(appsPending?.n) },
  };
});

export type DashboardData = Awaited<ReturnType<typeof loadDashboardData>>;

/** Faits chiffrés transmis à Boost (briefing et assistant). Aucune donnée nominative superflue. */
export function boostFacts(d: DashboardData, modules: string[]) {
  const facts: Record<string, unknown> = {
    "Parcours sur le Fil": d.filTotal,
    "Répartition par étape": Object.fromEntries(d.fil.map((s) => [s.label, s.n])),
    "Parcours en alerte": d.fil.reduce((a, s) => a + s.alerts, 0),
    "Admis sans entreprise": d.sansEntreprise,
    "Nouvelles fiches ce mois-ci": d.newThisMonth,
    "Cours aujourd'hui": d.agenda.filter((a) => a.kind === "cours").length,
    "Entretiens aujourd'hui": d.agenda.filter((a) => a.kind === "entretien").length,
  };
  if (modules.includes("recrutement")) facts["Candidatures en cours d'étude"] = d.candidatures.pending;
  if (modules.includes("contrats")) {
    facts["Contrats à signer ou à déposer"] = d.contrats.aTraiter;
    facts["Contrats hors délai de dépôt (plus de 5 jours)"] = d.contrats.lateDeposits.length;
    facts["Fins de période d'essai sous 15 jours"] = d.contrats.trialEnding.length;
    facts["Contrats déposés en attente de l'OPCO"] = d.contrats.deposes;
  }
  if (d.assiduite.rate !== null) facts["Assiduité sur 7 jours (%)"] = Math.round(d.assiduite.rate * 100);
  if (modules.includes("qualiopi")) facts["Indicateurs Qualiopi couverts"] = `${d.qualiopi.covered}/${d.qualiopi.total}`;
  if (modules.includes("facturation")) {
    facts["Factures en retard"] = d.factures.lateCount;
    facts["Montant en retard (€)"] = Math.round(d.factures.lateTotal / 100);
    facts["Facturé depuis janvier (€)"] = Math.round(d.factures.billed / 100);
  }
  return facts;
}

/**
 * Briefing de repli, calculé sans IA quand Boost est indisponible :
 * 4 priorités concrètes, chacune avec un lien.
 */
export function localBriefing(d: DashboardData, modules: string[]): { text: string; href: string }[] {
  const out: { text: string; href: string; weight: number }[] = [];
  const alerts = d.fil.reduce((a, s) => a + s.alerts, 0);
  const plural = (n: number, s: string, p = /[sxz]$/.test(s) ? s : `${s}s`) => (n > 1 ? p : s);
  if (alerts) out.push({ weight: 90, href: "/app/fil", text: `${alerts} ${plural(alerts, "parcours")} en alerte sur le Fil : contactez en priorité les personnes concernées.` });
  if (modules.includes("contrats") && d.contrats.lateDeposits.length) out.push({ weight: 85, href: "/app/contrats", text: `${d.contrats.lateDeposits.length} ${plural(d.contrats.lateDeposits.length, "contrat")} hors délai de dépôt : transmettez-les à l'OPCO aujourd'hui.` });
  if (modules.includes("contrats") && d.contrats.trialEnding.length) out.push({ weight: 80, href: "/app/contrats", text: `${d.contrats.trialEnding.length} ${plural(d.contrats.trialEnding.length, "période")} d'essai ${plural(d.contrats.trialEnding.length, "se termine", "se terminent")} sous 15 jours : planifiez les entretiens de suivi.` });
  if (modules.includes("facturation") && d.factures.lateCount) out.push({ weight: 75, href: "/app/facturation?statut=en_retard", text: `${d.factures.lateCount} ${plural(d.factures.lateCount, "facture")} en retard (${new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(d.factures.lateTotal / 100)}) : envoyez les relances.` });
  if (d.sansEntreprise) out.push({ weight: 70, href: "/app/entreprises?onglet=rapprochement", text: `${d.sansEntreprise} ${plural(d.sansEntreprise, "admis")} sans entreprise : proposez-leur les offres d'alternance ouvertes.` });
  if (modules.includes("recrutement") && d.candidatures.pending) out.push({ weight: 60, href: "/app/recrutement", text: `${d.candidatures.pending} ${plural(d.candidatures.pending, "candidature")} en cours d'étude : faites avancer les dossiers.` });
  const cours = d.agenda.filter((a) => a.kind === "cours").length;
  const entretiens = d.agenda.filter((a) => a.kind === "entretien").length;
  if (cours || entretiens) out.push({ weight: 50, href: "/app/planning", text: `Aujourd'hui : ${cours} ${plural(cours, "cours")} et ${entretiens} ${plural(entretiens, "entretien")} au programme.` });
  if (d.assiduite.rate !== null && d.assiduite.rate < 0.9) out.push({ weight: 65, href: "/app/emargement", text: `Assiduité à ${Math.round(d.assiduite.rate * 100)} % sur 7 jours : vérifiez les absences non justifiées.` });
  if (modules.includes("qualiopi") && d.qualiopi.missing.length) out.push({ weight: 40, href: "/app/qualiopi", text: `${d.qualiopi.missing.length} ${plural(d.qualiopi.missing.length, "indicateur")} Qualiopi sans preuve : complétez le dossier d'audit.` });
  if (out.length === 0) return [{ text: "Rien d'urgent aujourd'hui : tous les parcours avancent normalement.", href: "/app/fil" }];
  return out.sort((a, b) => b.weight - a.weight).slice(0, 4).map(({ text, href }) => ({ text, href }));
}
