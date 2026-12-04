import "server-only";
import { BOOST_KNOWLEDGE, KNOWLEDGE_THEMES } from "@trame/ai";
import { CONTRACT_STATUSES, CONTRACT_TYPES, FIL_NEXT_ACTION, FIL_STEPS, QUALIOPI_INDICATORS, dateCourte, fullName, type FilStepKey } from "@trame/core";
import {
  and, application, asc, attendance, company, contract, count, course, db, desc, eq, evaluation, filEvent, formation, grade, gte, ilike, inArray, jobOffer,
  learner, or, sql, trainingSession, tutor,
} from "@trame/db";
import type { NavIcon } from "@/lib/app/nav";
import { boostFacts, loadDashboardData } from "@/lib/app/dashboard-data";
import { APPLICATION_STATUSES } from "@/lib/app/recrutement";
import { OFFER_STATUSES } from "@/lib/app/entreprises";
import type { BoostLink } from "@/lib/api/types";
import type { OrgContext } from "@/lib/session";
import { navItems, navKeys } from "./policy";
import { resolveRef } from "./resolve";

/**
 * Outils de LECTURE de Boost, exécutés directement (aucune écriture).
 * Toutes les requêtes filtrent par l'espace actif et respectent le menu de l'utilisateur.
 */
export type ReadTool = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  /** L'outil est disponible si au moins un de ces écrans est accessible. */
  nav: NavIcon[];
  run: (ctx: OrgContext, args: Record<string, unknown>) => Promise<{ content: unknown; links?: BoostLink[] }>;
};

const s = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const like = (v: string) => `%${v.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
const stepLabel = (k: string) => FIL_STEPS.find((x) => x.key === k)?.label ?? k;

/* ---------- rechercher ---------- */
const SEARCH_TYPES: Record<string, NavIcon[]> = {
  apprenants: ["apprenants"],
  entreprises: ["entreprises"],
  tuteurs: ["tuteurs", "entreprises"],
  contrats: ["contrats"],
  formations: ["catalogue", "promotions"],
  promotions: ["promotions"],
  offres: ["offres"],
  candidatures: ["recrutement"],
};

async function search(ctx: OrgContext, args: Record<string, unknown>) {
  const type = s(args.type, 20);
  const allowed = SEARCH_TYPES[type];
  if (!allowed) return { content: { erreur: `Type inconnu. Types possibles : ${Object.keys(SEARCH_TYPES).join(", ")}.` } };
  const keys = navKeys(ctx);
  if (!allowed.some((k) => keys.has(k))) return { content: { erreur: `Votre rôle n'a pas accès aux ${type} dans cet espace.` } };
  const q = s(args.texte, 80);
  const statut = s(args.statut, 30);
  const limit = Math.min(Math.max(Number(args.limite) || 10, 1), 25);
  const org = ctx.org.id;
  const p = like(q);
  let items: Record<string, unknown>[] = [];

  if (type === "apprenants") {
    const rows = await db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, email: learner.email, step: learner.filStep, alert: learner.filAlert, reason: learner.filAlertReason, formation: formation.title, session: trainingSession.name, company: company.name })
      .from(learner).leftJoin(formation, eq(formation.id, learner.formationId)).leftJoin(trainingSession, eq(trainingSession.id, learner.sessionId)).leftJoin(company, eq(company.id, learner.companyId))
      .where(and(eq(learner.organizationId, org), q ? or(ilike(sql`${learner.firstName} || ' ' || ${learner.lastName}`, p), ilike(sql`${learner.lastName} || ' ' || ${learner.firstName}`, p), ilike(learner.email, p), ilike(formation.title, p)) : undefined, statut ? eq(learner.filStep, statut) : undefined))
      .orderBy(desc(learner.updatedAt)).limit(limit);
    items = rows.map((r) => ({ id: r.id, nom: fullName(r), email: r.email, etape_fil: stepLabel(r.step), alerte: r.alert ? r.reason ?? "oui" : undefined, formation: r.formation, promotion: r.session, entreprise: r.company, lien: `/app/apprenants/${r.id}` }));
  } else if (type === "entreprises") {
    const rows = await db.select({ id: company.id, name: company.name, city: company.city, opco: company.opco, siret: company.siret, contact: company.contactName, email: company.email, partner: company.partner })
      .from(company).where(and(eq(company.organizationId, org), q ? or(ilike(company.name, p), ilike(company.city, p), ilike(company.siret, p), ilike(company.sector, p)) : undefined)).orderBy(asc(company.name)).limit(limit);
    items = rows.map((r) => ({ id: r.id, nom: r.name, commune: r.city, opco: r.opco, siret: r.siret, contact: r.contact, email: r.email, partenaire: r.partner, lien: `/app/entreprises/${r.id}` }));
  } else if (type === "tuteurs") {
    const rows = await db.select({ id: tutor.id, firstName: tutor.firstName, lastName: tutor.lastName, email: tutor.email, jobTitle: tutor.jobTitle, companyId: company.id, company: company.name })
      .from(tutor).innerJoin(company, eq(company.id, tutor.companyId))
      .where(and(eq(tutor.organizationId, org), q ? or(ilike(sql`${tutor.firstName} || ' ' || ${tutor.lastName}`, p), ilike(company.name, p)) : undefined)).orderBy(asc(tutor.lastName)).limit(limit);
    items = rows.map((r) => ({ id: r.id, nom: fullName(r), fonction: r.jobTitle, email: r.email, entreprise: r.company, entreprise_id: r.companyId, lien: `/app/entreprises/${r.companyId}` }));
  } else if (type === "contrats") {
    const rows = await db.select({ id: contract.id, type: contract.type, status: contract.status, start: contract.startDate, end: contract.endDate, trial: contract.trialEndDate, deposited: contract.depositedAt, funder: contract.funder, npec: contract.npecCents, firstName: learner.firstName, lastName: learner.lastName, learnerId: learner.id, company: company.name })
      .from(contract).innerJoin(learner, eq(learner.id, contract.learnerId)).leftJoin(company, eq(company.id, contract.companyId))
      .where(and(eq(contract.organizationId, org), q ? or(ilike(sql`${learner.firstName} || ' ' || ${learner.lastName}`, p), ilike(company.name, p), ilike(contract.funder, p)) : undefined, statut && statut in CONTRACT_STATUSES ? eq(contract.status, statut) : undefined))
      .orderBy(desc(contract.updatedAt)).limit(limit);
    items = rows.map((r) => ({
      id: r.id, apprenant: fullName(r), apprenant_id: r.learnerId, entreprise: r.company, type: CONTRACT_TYPES[r.type as keyof typeof CONTRACT_TYPES] ?? r.type,
      statut: CONTRACT_STATUSES[r.status as keyof typeof CONTRACT_STATUSES] ?? r.status, debut: r.start, fin: r.end, fin_periode_essai: r.trial,
      depose_le: r.deposited ? dateCourte(r.deposited) : null, financeur: r.funder, npec_euros: r.npec ? Math.round(r.npec / 100) : null, lien: `/app/contrats/${r.id}`,
    }));
  } else if (type === "formations") {
    const rows = await db.select({ id: formation.id, title: formation.title, kind: formation.kind, level: formation.level, domain: formation.domain, rncp: formation.rncpCode, published: formation.published, sessions: count(trainingSession.id) })
      .from(formation).leftJoin(trainingSession, eq(trainingSession.formationId, formation.id))
      .where(and(eq(formation.organizationId, org), q ? or(ilike(formation.title, p), ilike(formation.domain, p), ilike(formation.rncpCode, p)) : undefined)).groupBy(formation.id).orderBy(asc(formation.title)).limit(limit);
    items = rows.map((r) => ({ id: r.id, intitule: r.title, type: r.kind, niveau: r.level, domaine: r.domain, rncp: r.rncp, publiee: r.published, sessions: Number(r.sessions), lien: `/app/catalogue/${r.id}` }));
  } else if (type === "promotions") {
    const rows = await db.select({ id: trainingSession.id, name: trainingSession.name, start: trainingSession.startDate, end: trainingSession.endDate, capacity: trainingSession.capacity, status: trainingSession.status, formation: formation.title, inscrits: count(learner.id) })
      .from(trainingSession).innerJoin(formation, eq(formation.id, trainingSession.formationId)).leftJoin(learner, eq(learner.sessionId, trainingSession.id))
      .where(and(eq(trainingSession.organizationId, org), q ? or(ilike(trainingSession.name, p), ilike(formation.title, p)) : undefined, statut ? eq(trainingSession.status, statut) : undefined))
      .groupBy(trainingSession.id, formation.title).orderBy(desc(trainingSession.startDate)).limit(limit);
    items = rows.map((r) => ({ id: r.id, nom: r.name, formation: r.formation, debut: r.start, fin: r.end, capacite: r.capacity, inscrits: Number(r.inscrits), statut: r.status, lien: `/app/promotions/${r.id}` }));
  } else if (type === "offres") {
    const rows = await db.select({ id: jobOffer.id, title: jobOffer.title, city: jobOffer.city, start: jobOffer.startDate, status: jobOffer.status, company: company.name, formation: formation.title })
      .from(jobOffer).innerJoin(company, eq(company.id, jobOffer.companyId)).leftJoin(formation, eq(formation.id, jobOffer.formationId))
      .where(and(eq(jobOffer.organizationId, org), q ? or(ilike(jobOffer.title, p), ilike(company.name, p), ilike(jobOffer.city, p)) : undefined, statut ? eq(jobOffer.status, statut) : undefined))
      .orderBy(desc(jobOffer.createdAt)).limit(limit);
    items = rows.map((r) => ({ id: r.id, intitule: r.title, entreprise: r.company, commune: r.city, debut: r.start, statut: OFFER_STATUSES[r.status as keyof typeof OFFER_STATUSES] ?? r.status, formation: r.formation, lien: `/app/offres/${r.id}` }));
  } else if (type === "candidatures") {
    const rows = await db.select({ id: application.id, status: application.status, score: application.score, missing: application.missingDocuments, interviewAt: application.interviewAt, firstName: learner.firstName, lastName: learner.lastName, formation: formation.title, createdAt: application.createdAt })
      .from(application).innerJoin(learner, eq(learner.id, application.learnerId)).innerJoin(formation, eq(formation.id, application.formationId))
      .where(and(eq(application.organizationId, org), q ? or(ilike(sql`${learner.firstName} || ' ' || ${learner.lastName}`, p), ilike(formation.title, p)) : undefined, statut ? eq(application.status, statut) : undefined))
      .orderBy(desc(application.createdAt)).limit(limit);
    items = rows.map((r) => ({ id: r.id, candidat: fullName(r), formation: r.formation, statut: APPLICATION_STATUSES[r.status as keyof typeof APPLICATION_STATUSES] ?? r.status, score: r.score, pieces_manquantes: r.missing, entretien: r.interviewAt ? dateCourte(r.interviewAt) : null, depose_le: dateCourte(r.createdAt), lien: `/app/recrutement/${r.id}` }));
  }
  return { content: { type, recherche: q || null, nombre: items.length, resultats: items, note: items.length === limit ? "Liste limitée : affinez la recherche si besoin." : undefined } };
}

/* ---------- fiche_apprenant ---------- */
async function learnerCard(ctx: OrgContext, args: Record<string, unknown>) {
  const r = await resolveRef(ctx, "apprenant", s(args.apprenant, 120));
  if (!r.ok) return { content: { erreur: r.error, candidats: r.candidates } };
  const org = ctx.org.id;
  const id = r.ref.id;
  const [row] = await db.select({ l: learner, f: formation.title, rncp: formation.rncpCode, s: trainingSession.name, sStart: trainingSession.startDate, sEnd: trainingSession.endDate, c: company.name, cOpco: company.opco, tFirst: tutor.firstName, tLast: tutor.lastName })
    .from(learner).leftJoin(formation, eq(formation.id, learner.formationId)).leftJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
    .leftJoin(company, eq(company.id, learner.companyId)).leftJoin(tutor, eq(tutor.id, learner.tutorId))
    .where(and(eq(learner.id, id), eq(learner.organizationId, org))).limit(1);
  if (!row) return { content: { erreur: "Apprenant introuvable." } };
  const monthAgo = new Date(Date.now() - 30 * 86_400_000);
  const [contracts, att, att30, absences, grades, apps, events] = await Promise.all([
    db.select().from(contract).where(and(eq(contract.organizationId, org), eq(contract.learnerId, id))).orderBy(desc(contract.createdAt)).limit(5),
    db.select({ status: attendance.status, n: count() }).from(attendance).where(and(eq(attendance.organizationId, org), eq(attendance.learnerId, id))).groupBy(attendance.status),
    db.select({ status: attendance.status, n: count() }).from(attendance).innerJoin(course, eq(course.id, attendance.courseId))
      .where(and(eq(attendance.organizationId, org), eq(attendance.learnerId, id), gte(course.startsAt, monthAgo))).groupBy(attendance.status),
    db.select({ at: course.startsAt, title: course.title, status: attendance.status, justification: attendance.justificationStatus }).from(attendance).innerJoin(course, eq(course.id, attendance.courseId))
      .where(and(eq(attendance.organizationId, org), eq(attendance.learnerId, id), inArray(attendance.status, ["absent", "retard"]))).orderBy(desc(course.startsAt)).limit(5),
    db.select({ title: evaluation.title, date: evaluation.date, outOf: evaluation.outOf, coef: evaluation.coefficient, score: grade.score, absent: grade.absent })
      .from(grade).innerJoin(evaluation, eq(evaluation.id, grade.evaluationId))
      .where(and(eq(grade.organizationId, org), eq(grade.learnerId, id))).orderBy(desc(evaluation.date)).limit(12),
    db.select({ status: application.status, formation: formation.title, createdAt: application.createdAt, missing: application.missingDocuments }).from(application).innerJoin(formation, eq(formation.id, application.formationId))
      .where(and(eq(application.organizationId, org), eq(application.learnerId, id))).orderBy(desc(application.createdAt)).limit(3),
    db.select({ to: filEvent.toStep, note: filEvent.note, at: filEvent.createdAt, by: filEvent.actorLabel }).from(filEvent).where(and(eq(filEvent.organizationId, org), eq(filEvent.learnerId, id))).orderBy(desc(filEvent.createdAt)).limit(5),
  ]);
  const tally = (rows: { status: string; n: number }[]) => Object.fromEntries(rows.map((x) => [x.status, Number(x.n)]));
  const scored = grades.filter((g) => g.score !== null && !g.absent);
  const totalCoef = scored.reduce((a, g) => a + Number(g.coef || 1), 0);
  const avg = totalCoef ? scored.reduce((a, g) => a + (Number(g.score) / (g.outOf || 20)) * 20 * Number(g.coef || 1), 0) / totalCoef : null;
  const l = row.l;
  const age = l.birthDate ? Math.floor((Date.now() - new Date(l.birthDate).getTime()) / (365.25 * 86_400_000)) : null;
  return {
    content: {
      id, nom: fullName(l), email: l.email, telephone: l.phone, commune: l.city, age, situation: l.situation, handicap_signale: l.disability, financement: l.funding,
      fil: { etape: stepLabel(l.filStep), prochaine_action: FIL_NEXT_ACTION[l.filStep as FilStepKey], alerte: l.filAlert ? l.filAlertReason ?? "oui" : null },
      formation: row.f ? { intitule: row.f, rncp: row.rncp } : null,
      promotion: row.s ? { nom: row.s, debut: row.sStart, fin: row.sEnd } : null,
      entreprise: row.c ? { nom: row.c, opco: row.cOpco, tuteur: row.tFirst ? `${row.tFirst} ${row.tLast}` : null } : null,
      contrats: contracts.map((c) => ({
        id: c.id, type: CONTRACT_TYPES[c.type as keyof typeof CONTRACT_TYPES] ?? c.type, statut: CONTRACT_STATUSES[c.status as keyof typeof CONTRACT_STATUSES] ?? c.status,
        debut: c.startDate, fin: c.endDate, fin_periode_essai: c.trialEndDate, depose_le: c.depositedAt ? dateCourte(c.depositedAt) : null, financeur: c.funder,
        npec_euros: c.npecCents ? Math.round(c.npecCents / 100) : null, lien: `/app/contrats/${c.id}`,
      })),
      assiduite: { total: tally(att), trente_derniers_jours: tally(att30), dernieres_absences_ou_retards: absences.map((a) => ({ date: dateCourte(a.at), cours: a.title, statut: a.status, justificatif: a.justification })) },
      notes: { moyenne_sur_20: avg === null ? null : Math.round(avg * 10) / 10, dernieres: grades.map((g) => ({ evaluation: g.title, date: g.date, note: g.absent ? "absent" : g.score === null ? null : `${Number(g.score)}/${g.outOf}` })) },
      candidatures: apps.map((a) => ({ formation: a.formation, statut: APPLICATION_STATUSES[a.status as keyof typeof APPLICATION_STATUSES] ?? a.status, depose_le: dateCourte(a.createdAt), pieces_manquantes: a.missing })),
      historique_fil: events.map((ev) => ({ vers: stepLabel(ev.to), le: dateCourte(ev.at), note: ev.note, par: ev.by })),
      lien: `/app/apprenants/${id}`,
    },
  };
}

/* ---------- lister_alertes ---------- */
const ALERT_CATEGORIES = ["toutes", "contrats", "assiduite", "fil", "factures", "qualiopi", "candidatures"] as const;

async function alerts(ctx: OrgContext, args: Record<string, unknown>) {
  const cat = (ALERT_CATEGORIES as readonly string[]).includes(s(args.categorie, 20)) ? s(args.categorie, 20) : "toutes";
  const keys = navKeys(ctx);
  const want = (c: string, nav: NavIcon) => (cat === "toutes" || cat === c) && keys.has(nav);
  const d = await loadDashboardData(ctx);
  const out: Record<string, unknown> = {};
  if (want("contrats", "contrats")) {
    const notDeposited = await db.select({ id: contract.id, status: contract.status, start: contract.startDate, funder: contract.funder, firstName: learner.firstName, lastName: learner.lastName })
      .from(contract).innerJoin(learner, eq(learner.id, contract.learnerId))
      .where(and(eq(contract.organizationId, ctx.org.id), inArray(contract.status, ["brouillon", "a_signer", "signe"]))).orderBy(asc(contract.startDate)).limit(15);
    out.contrats_non_deposes = notDeposited.map((c) => ({ apprenant: fullName(c), statut: CONTRACT_STATUSES[c.status as keyof typeof CONTRACT_STATUSES], debut: c.start, financeur: c.funder, hors_delai: d.contrats.lateDeposits.some((x) => x.id === c.id), lien: `/app/contrats/${c.id}` }));
    out.regle_depot = "Dépôt à l'OPCO au plus tard 5 jours ouvrables après le début d'exécution (L6224-1).";
    out.fins_periode_essai_15_jours = d.contrats.trialEnding.map((c) => ({ apprenant: fullName(c), fin_essai: c.trialEndDate, lien: `/app/contrats/${c.id}` }));
    out.contrats_deposes_en_attente_opco = d.contrats.awaitingOpco.map((c) => ({ apprenant: fullName(c), depose_le: c.depositedAt ? dateCourte(c.depositedAt) : null, financeur: c.funder, lien: `/app/contrats/${c.id}` }));
  }
  if (want("assiduite", "emargement") || (cat === "assiduite" && keys.has("apprenants"))) {
    const weekAgo = new Date(Date.now() - 7 * 86_400_000);
    const abs = await db.select({ learnerId: learner.id, firstName: learner.firstName, lastName: learner.lastName, n: count() })
      .from(attendance).innerJoin(course, eq(course.id, attendance.courseId)).innerJoin(learner, eq(learner.id, attendance.learnerId))
      .where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.status, "absent"), gte(course.startsAt, weekAgo), or(sql`${attendance.justificationStatus} is null`, sql`${attendance.justificationStatus} <> 'acceptee'`)))
      .groupBy(learner.id).orderBy(desc(count())).limit(10);
    out.assiduite_7_jours = d.assiduite.rate === null ? "Aucun émargement sur 7 jours." : { taux_presence_pct: Math.round(d.assiduite.rate * 100), absences: d.assiduite.absents, semaine_precedente_pct: d.assiduite.previous === null ? null : Math.round(d.assiduite.previous * 100) };
    out.absences_non_justifiees_7_jours = abs.map((a) => ({ apprenant: fullName(a), absences: Number(a.n), lien: `/app/apprenants/${a.learnerId}` }));
  }
  if (want("fil", "fil")) out.parcours_en_alerte = d.alerts.map((a) => ({ apprenant: a.name, etape: stepLabel(a.step), motif: a.reason, formation: a.formation, lien: `/app/apprenants/${a.id}` }));
  if (want("factures", "facturation")) out.factures_en_retard = { nombre: d.factures.lateCount, montant_euros: Math.round(d.factures.lateTotal / 100), liste: d.factures.late.map((f) => ({ numero: f.number, payeur: f.payerName, montant_euros: Math.round(f.amountCents / 100), echeance: f.dueAt })) };
  if (want("qualiopi", "qualiopi")) {
    out.qualiopi = {
      couverts: `${d.qualiopi.covered}/${d.qualiopi.total}`, a_revoir: d.qualiopi.review, prochain_audit: d.qualiopi.nextAuditAt,
      indicateurs_sans_preuve: d.qualiopi.missing.map((n) => ({ numero: n, intitule: QUALIOPI_INDICATORS.find((i) => i.n === n)?.title })),
    };
  }
  if (want("candidatures", "recrutement")) out.candidatures = { en_cours: d.candidatures.pending, recentes: d.candidatures.recent.map((a) => ({ candidat: a.name, formation: a.formation, statut: APPLICATION_STATUSES[a.status as keyof typeof APPLICATION_STATUSES] ?? a.status, pieces_manquantes: a.missing })) };
  if (cat === "toutes" && keys.has("entreprises")) out.admis_sans_entreprise = d.sansEntreprise;
  if (!Object.keys(out).length) return { content: { erreur: "Aucune catégorie d'alerte accessible avec votre rôle pour cette demande." } };
  return { content: out };
}

/* ---------- statistiques ---------- */
async function stats(ctx: OrgContext) {
  const d = await loadDashboardData(ctx);
  const keys = navKeys(ctx);
  const modules = (ctx.tenant.modules ?? []).filter((m) => (m === "facturation" ? keys.has("facturation") : m === "contrats" ? keys.has("contrats") : m === "qualiopi" ? keys.has("qualiopi") : true));
  const facts = boostFacts(d, modules);
  if (keys.has("qualiopi")) facts["Qualiopi par critère"] = d.qualiopi.byCriterion.map((c) => `critère ${c.criterion} : ${c.ok}/${c.total}`);
  if (keys.has("contrats")) facts["Contrats par statut"] = Object.fromEntries(Object.entries(d.contrats.byStatus).map(([k, v]) => [CONTRACT_STATUSES[k as keyof typeof CONTRACT_STATUSES] ?? k, v]));
  return { content: { date: d.today, chiffres: facts } };
}

/* ---------- ouvrir_page ---------- */
const FICHES: Record<string, { nav: NavIcon; kind: "apprenant" | "entreprise" | "formation" | "session" | null; href: (id: string) => string; label: string }> = {
  fiche_apprenant: { nav: "apprenants", kind: "apprenant", href: (id) => `/app/apprenants/${id}`, label: "Fiche de" },
  fiche_entreprise: { nav: "entreprises", kind: "entreprise", href: (id) => `/app/entreprises/${id}`, label: "Fiche de" },
  fiche_formation: { nav: "catalogue", kind: "formation", href: (id) => `/app/catalogue/${id}`, label: "Formation" },
  fiche_promotion: { nav: "promotions", kind: "session", href: (id) => `/app/promotions/${id}`, label: "Promotion" },
};

async function openPage(ctx: OrgContext, args: Record<string, unknown>) {
  const page = s(args.page, 40);
  const items = navItems(ctx);
  const item = items.find((i) => i.key === page);
  if (item) {
    const link = { href: item.href, label: item.label };
    return { content: { lien: link.href, libelle: link.label, affiche: "Le lien est affiché à l'utilisateur." }, links: [link] };
  }
  const fiche = FICHES[page];
  if (fiche) {
    if (!items.some((i) => i.key === fiche.nav)) return { content: { erreur: "Votre rôle n'a pas accès à cet écran." } };
    const r = await resolveRef(ctx, fiche.kind!, s(args.element, 120));
    if (!r.ok) return { content: { erreur: r.error, candidats: r.candidates } };
    const link = { href: fiche.href(r.ref.id), label: `${fiche.label} ${r.ref.label}` };
    return { content: { lien: link.href, libelle: link.label, affiche: "Le lien est affiché à l'utilisateur." }, links: [link] };
  }
  return { content: { erreur: `Page inconnue ou non accessible. Pages possibles : ${[...items.map((i) => i.key), ...Object.keys(FICHES)].join(", ")}.` } };
}

/* ---------- consulter_reglementation ---------- */
async function knowledge(_ctx: OrgContext, args: Record<string, unknown>) {
  const theme = s(args.theme, 40);
  const fiche = BOOST_KNOWLEDGE[theme];
  if (!fiche) return { content: { erreur: `Thème inconnu. Thèmes : ${KNOWLEDGE_THEMES.join(", ")}.` } };
  return { content: { theme, fiche, rappel: "Valeurs marquées « à vérifier » : ne les affirme pas, renvoie vers la source officielle." } };
}

export const READ_TOOLS: ReadTool[] = [
  {
    name: "consulter_reglementation",
    description: "Fiche de référence de Boost sur un thème de la formation professionnelle (règles, articles, points à vérifier). À consulter avant de répondre à une question réglementaire détaillée.",
    parameters: { type: "object", properties: { theme: { type: "string", enum: KNOWLEDGE_THEMES, description: "Thème" } }, required: ["theme"] },
    nav: [],
    run: knowledge,
  },
  {
    name: "rechercher",
    description: "Recherche dans les données de l'espace : apprenants, entreprises, tuteurs, contrats, formations, promotions, offres ou candidatures. Renvoie identifiants, informations clés et liens. Sans texte, liste les éléments les plus récents.",
    parameters: {
      type: "object",
      properties: {
        type: { type: "string", enum: Object.keys(SEARCH_TYPES), description: "Type d'élément recherché" },
        texte: { type: "string", description: "Nom, e-mail, commune, intitulé… (facultatif)" },
        statut: { type: "string", description: "Filtre de statut facultatif : clé d'étape du Fil pour les apprenants (ex. admission), statut de contrat (brouillon, a_signer, signe, depose, accepte, refuse, rompu), de candidature, d'offre (ouverte, pourvue, fermee) ou de promotion" },
        limite: { type: "integer", description: "Nombre maximal de résultats (25 au plus)" },
      },
      required: ["type"],
    },
    nav: Object.values(SEARCH_TYPES).flat(),
    run: search,
  },
  {
    name: "fiche_apprenant",
    description: "Consulte la fiche complète d'un apprenant : étape du Fil et alerte, formation, promotion, entreprise et tuteur, contrats, assiduité, notes, candidatures, historique.",
    parameters: { type: "object", properties: { apprenant: { type: "string", description: "Identifiant, nom complet ou e-mail" } }, required: ["apprenant"] },
    nav: ["apprenants"],
    run: learnerCard,
  },
  {
    name: "lister_alertes",
    description: "Liste les points d'attention de l'espace : contrats non déposés ou hors délai, fins de période d'essai, contrats en attente de l'OPCO, absences non justifiées, parcours en alerte, factures en retard, indicateurs Qualiopi sans preuve, candidatures.",
    parameters: { type: "object", properties: { categorie: { type: "string", enum: [...ALERT_CATEGORIES], description: "Catégorie (toutes par défaut)" } } },
    nav: ["dashboard"],
    run: alerts,
  },
  {
    name: "statistiques",
    description: "Chiffres clés du tableau de bord de l'espace (Fil, recrutement, contrats, assiduité, Qualiopi, facturation selon les droits).",
    parameters: { type: "object", properties: {} },
    nav: ["dashboard"],
    run: (ctx) => stats(ctx),
  },
  {
    name: "ouvrir_page",
    description: "Affiche à l'utilisateur un lien vers un écran de trame (clé du menu : dashboard, fil, messagerie, catalogue, recrutement, offres, entreprises, tuteurs, contrats, apprenants, promotions, planning, emargement, evaluations, examens, qualiopi, documents, facturation, equipe, formateurs, salles, parametres) ou vers une fiche (fiche_apprenant, fiche_entreprise, fiche_formation, fiche_promotion, avec « element » = identifiant ou nom).",
    parameters: {
      type: "object",
      properties: { page: { type: "string", description: "Clé de l'écran ou de la fiche" }, element: { type: "string", description: "Pour une fiche : identifiant ou nom de l'élément" } },
      required: ["page"],
    },
    nav: ["dashboard"],
    run: openPage,
  },
];

export const READ_TOOL_BY_NAME = new Map(READ_TOOLS.map((t) => [t.name, t]));
