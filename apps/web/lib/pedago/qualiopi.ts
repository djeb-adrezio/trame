import "server-only";
import type { OrgContext } from "@/lib/session";
import { indicatorsFor, pourcent, QUALIOPI_CRITERIA, type QualiopiIndicator } from "@trame/core";
import {
  and, application, attendance, company, complaint, count, course, db, document, eq, evaluation, examResult, examSession, formation, gte,
  learner, livretEntry, qualiopiProof, reportCard, sql, survey,
} from "@trame/db";

export type AutoEvidence = { title: string; detail: string; ok: boolean; href?: string };
export type Proof = typeof qualiopiProof.$inferSelect;
export type IndicatorState = "conforme" | "a_revoir" | "manquant";

export const STATE_LABEL: Record<IndicatorState, string> = { conforme: "Conforme", a_revoir: "À consolider", manquant: "Preuve manquante" };
export const PROOF_STATUS_LABEL: Record<string, string> = { ok: "Validée", a_revoir: "À revoir", manquant: "À produire" };

/** Où produire la preuve dans trame, selon la source de l'indicateur. */
export const SOURCE_HREF: Record<string, { label: string; href: string }> = {
  catalogue: { label: "Catalogue", href: "/app/catalogue" },
  examens: { label: "Examens", href: "/app/examens" },
  candidature: { label: "Recrutement", href: "/app/recrutement" },
  documents: { label: "Documents", href: "/app/documents" },
  suivi: { label: "Apprenants", href: "/app/apprenants" },
  evaluations: { label: "Évaluations", href: "/app/evaluations" },
  emargement: { label: "Émargement", href: "/app/emargement" },
  livret: { label: "Apprenants", href: "/app/apprenants" },
  planning: { label: "Planning", href: "/app/planning" },
  parametres: { label: "Paramètres", href: "/app/parametres" },
  entreprises: { label: "Entreprises", href: "/app/entreprises" },
  certification: { label: "Le Fil", href: "/app/fil" },
  enquetes: { label: "Enquêtes", href: "/app/qualiopi?vue=enquetes" },
  reclamations: { label: "Réclamations", href: "/app/qualiopi?vue=reclamations" },
};

/** Pistes de preuves (repli si Boost est indisponible). */
export const FALLBACK_SUGGESTIONS: Record<string, Array<{ title: string; why: string }>> = {
  catalogue: [{ title: "Fiche formation publiée avec délais d'accès, tarifs et accessibilité", why: "L'auditeur vérifie l'information accessible au public." }, { title: "Indicateurs de résultats affichés (réussite, satisfaction)", why: "Ils doivent être à jour et datés." }],
  examens: [{ title: "PV de jury signés de la dernière session", why: "Ils établissent le taux d'obtention." }, { title: "Convocations aux épreuves", why: "Elles prouvent l'information sur les modalités de certification." }],
  candidature: [{ title: "Grille d'entretien de positionnement", why: "Elle trace l'analyse du besoin." }, { title: "Résultats des tests de positionnement", why: "Ils objectivent les acquis à l'entrée." }],
  documents: [{ title: "Livret d'accueil remis aux apprenants", why: "Il informe sur les conditions de déroulement." }, { title: "Règlement intérieur signé", why: "Il précise droits et devoirs." }],
  suivi: [{ title: "Comptes rendus d'entretiens de suivi", why: "Ils montrent l'adaptation du parcours." }, { title: "Plan d'accompagnement individualisé", why: "Utile pour les apprenants en difficulté ou en situation de handicap." }],
  evaluations: [{ title: "Bulletins semestriels publiés", why: "Ils prouvent l'évaluation de l'atteinte des objectifs." }, { title: "Grilles d'évaluation par compétence", why: "Elles relient évaluation et référentiel." }],
  emargement: [{ title: "Feuilles d'émargement signées", why: "Elles prouvent l'assiduité." }, { title: "Procédure de suivi des absences et relances employeur", why: "Elle montre la prévention des ruptures." }],
  livret: [{ title: "Livrets d'apprentissage signés par les tuteurs", why: "Ils prouvent la coordination centre-entreprise." }, { title: "Comptes rendus de visites en entreprise", why: "Ils complètent le livret." }],
  planning: [{ title: "Planning des formations avec salles et intervenants", why: "Il montre l'adéquation des moyens." }, { title: "Réunions de coordination des formateurs", why: "Elles prouvent la coordination des intervenants." }],
  parametres: [{ title: "Désignation des référents handicap et mobilité", why: "Exigée pour les CFA." }, { title: "Compte rendu du conseil de perfectionnement", why: "Il trace la gouvernance pédagogique." }],
  equipe: [{ title: "CV et diplômes des formateurs", why: "Ils prouvent les compétences des personnels." }, { title: "Plan de développement des compétences de l'équipe", why: "Il montre la formation continue des salariés." }],
  veille: [{ title: "Registre de veille daté (légale, métiers, pédagogie)", why: "L'auditeur attend une veille exploitée." }, { title: "Abonnements et participations à des réseaux professionnels", why: "Ils alimentent la veille." }],
  entreprises: [{ title: "Liste des entreprises partenaires et conventions", why: "Elle prouve le réseau pour la formation en situation de travail." }],
  certification: [{ title: "Enquête d'insertion à 6 mois", why: "Elle mesure l'insertion et la poursuite d'études." }],
  enquetes: [{ title: "Enquêtes de satisfaction à chaud et à froid", why: "Elles recueillent les appréciations des parties prenantes." }, { title: "Synthèse annuelle des enquêtes", why: "Elle montre leur exploitation." }],
  reclamations: [{ title: "Registre des réclamations et réponses apportées", why: "Il prouve le traitement des difficultés." }],
  amelioration: [{ title: "Plan d'actions d'amélioration daté", why: "Il relie retours, réclamations et mesures prises." }],
};

/**
 * Preuves déduites automatiquement des données de l'espace, par numéro d'indicateur.
 * Aucune n'est stockée : elles reflètent l'état réel au moment de la consultation.
 */
export async function autoEvidence(ctx: OrgContext): Promise<Map<number, AutoEvidence[]>> {
  const org = ctx.org.id;
  const since90 = new Date(Date.now() - 90 * 86_400_000);
  const since30 = new Date(Date.now() - 30 * 86_400_000);
  const [
    formations, apps, docs, evals, cards, att, livrets, exams, results, courses, companies, certified, surveys, complaints,
  ] = await Promise.all([
    db.select({
      n: count(), published: sql<number>`count(*) filter (where ${formation.published})::int`,
      access: sql<number>`count(*) filter (where ${formation.published} and ${formation.accessDelay} is not null and ${formation.accessibility} is not null)::int`,
      indicators: sql<number>`count(*) filter (where ${formation.published} and (${formation.indicators}->>'reussite') is not null)::int`,
      objectives: sql<number>`count(*) filter (where jsonb_array_length(${formation.objectives}) > 0)::int`,
      programme: sql<number>`count(*) filter (where jsonb_array_length(${formation.programme}) > 0)::int`,
      rncp: sql<number>`count(*) filter (where ${formation.rncpCode} is not null)::int`,
    }).from(formation).where(eq(formation.organizationId, org)),
    db.select({ n: count(), scored: sql<number>`count(*) filter (where ${application.score} is not null or ${application.testScore} is not null)::int`, needs: sql<number>`count(*) filter (where ${application.needs} is not null or ${application.boostSummary} is not null)::int` })
      .from(application).where(eq(application.organizationId, org)),
    db.select({ kind: document.kind, n: count() }).from(document).where(and(eq(document.organizationId, org), sql`${document.status} <> 'archive'`)).groupBy(document.kind),
    db.select({ n: count() }).from(evaluation).where(eq(evaluation.organizationId, org)),
    db.select({ n: count(), published: sql<number>`count(${reportCard.publishedAt})::int` }).from(reportCard).where(eq(reportCard.organizationId, org)),
    db.select({ status: attendance.status, n: count(), notified: sql<number>`count(${attendance.employerNotifiedAt})::int` })
      .from(attendance).innerJoin(course, eq(course.id, attendance.courseId))
      .where(and(eq(attendance.organizationId, org), gte(course.startsAt, since30))).groupBy(attendance.status),
    db.select({ n: count(), signed: sql<number>`count(${livretEntry.tutorSignedAt})::int` }).from(livretEntry).where(eq(livretEntry.organizationId, org)),
    db.select({ status: examSession.status, n: count() }).from(examSession).where(eq(examSession.organizationId, org)).groupBy(examSession.status),
    db.select({ n: count(), admis: sql<number>`count(*) filter (where ${examResult.decision} = 'admis')::int`, present: sql<number>`count(*) filter (where ${examResult.decision} is not null and ${examResult.decision} <> 'absent')::int` })
      .from(examResult).innerJoin(examSession, eq(examSession.id, examResult.examSessionId))
      .where(and(eq(examResult.organizationId, org), eq(examSession.status, "publie"))),
    db.select({ n: count(), withRoom: sql<number>`count(${course.roomId})::int`, withTrainer: sql<number>`count(*) filter (where ${course.trainerUserId} is not null or ${course.trainerName} is not null)::int`, trainers: sql<number>`count(distinct coalesce(${course.trainerUserId}, ${course.trainerName}))::int` })
      .from(course).where(and(eq(course.organizationId, org), gte(course.startsAt, since90))),
    db.select({ n: count() }).from(company).where(and(eq(company.organizationId, org), eq(company.partner, true))),
    db.select({ n: count() }).from(learner).where(and(eq(learner.organizationId, org), eq(learner.filStep, "certification"))),
    db.select({ kind: survey.kind, respondent: survey.respondent, n: count(), answered: sql<number>`count(${survey.answeredAt})::int` }).from(survey).where(eq(survey.organizationId, org)).groupBy(survey.kind, survey.respondent),
    db.select({ status: complaint.status, n: count(), answered: sql<number>`count(${complaint.response})::int` }).from(complaint).where(eq(complaint.organizationId, org)).groupBy(complaint.status),
  ]);
  const f = formations[0]!;
  const a = apps[0]!;
  const docN = (k: string) => docs.find((d) => d.kind === k)?.n ?? 0;
  const attTotal = att.reduce((s, r) => s + r.n, 0);
  const attOk = att.filter((r) => r.status === "present" || r.status === "retard").reduce((s, r) => s + r.n, 0);
  const absent = att.find((r) => r.status === "absent");
  const examPub = exams.find((e) => e.status === "publie")?.n ?? 0;
  const examAll = exams.reduce((s, e) => s + e.n, 0);
  const r = results[0]!;
  const c = courses[0]!;
  const sv = surveys.reduce((acc, s) => ({ n: acc.n + s.n, answered: acc.answered + s.answered }), { n: 0, answered: 0 });
  const froid = surveys.filter((s) => s.kind === "froid").reduce((acc, s) => acc + s.answered, 0);
  const comp = complaints.reduce((acc, s) => ({ n: acc.n + s.n, treated: acc.treated + (s.status === "traitee" ? s.n : 0), answered: acc.answered + s.answered }), { n: 0, treated: 0, answered: 0 });
  const referents = ctx.tenant.referents ?? {};

  const map = new Map<number, AutoEvidence[]>();
  const add = (n: number, e: AutoEvidence) => map.set(n, [...(map.get(n) ?? []), e]);

  add(1, { title: "Catalogue public", detail: `${f.published} formation${f.published > 1 ? "s" : ""} publiée${f.published > 1 ? "s" : ""} · ${f.access} avec délais d'accès et accessibilité`, ok: f.published > 0 && f.access === f.published, href: "/app/catalogue" });
  add(2, { title: "Indicateurs de résultats publiés", detail: `${f.indicators} formation${f.indicators > 1 ? "s" : ""} publiée${f.indicators > 1 ? "s" : ""} avec taux de réussite affiché`, ok: f.published > 0 && f.indicators > 0, href: "/app/catalogue" });
  add(3, { title: "Taux d'obtention des certifications", detail: r.present ? `${pourcent(r.admis / r.present)} d'admis (${r.admis} / ${r.present}) sur ${examPub} jury${examPub > 1 ? "s" : ""} publié${examPub > 1 ? "s" : ""}` : "Aucun résultat d'examen publié", ok: r.present > 0, href: "/app/examens" });
  add(4, { title: "Analyse du besoin à la candidature", detail: `${a.needs} dossier${a.needs > 1 ? "s" : ""} sur ${a.n} avec besoins ou synthèse renseignés`, ok: a.n > 0 && a.needs / a.n >= 0.5, href: "/app/recrutement" });
  add(5, { title: "Objectifs opérationnels", detail: `${f.objectives} formation${f.objectives > 1 ? "s" : ""} sur ${f.n} avec objectifs`, ok: f.n > 0 && f.objectives === f.n, href: "/app/catalogue" });
  add(6, { title: "Programmes détaillés", detail: `${f.programme} formation${f.programme > 1 ? "s" : ""} sur ${f.n} avec programme par bloc`, ok: f.n > 0 && f.programme === f.n, href: "/app/catalogue" });
  add(7, { title: "Lien avec la certification visée", detail: `${f.rncp} formation${f.rncp > 1 ? "s" : ""} rattachée${f.rncp > 1 ? "s" : ""} à une fiche RNCP`, ok: f.rncp > 0, href: "/app/catalogue" });
  add(8, { title: "Positionnement à l'entrée", detail: `${a.scored} candidature${a.scored > 1 ? "s" : ""} avec test ou score de positionnement`, ok: a.scored > 0, href: "/app/recrutement" });
  add(9, { title: "Convocations et règlement remis", detail: `${docN("convocation")} convocation${docN("convocation") > 1 ? "s" : ""} · ${docN("reglement")} règlement${docN("reglement") > 1 ? "s" : ""} intérieur${docN("reglement") > 1 ? "s" : ""}`, ok: docN("convocation") > 0 && docN("reglement") > 0, href: "/app/documents" });
  add(11, { title: "Évaluations et bulletins", detail: `${evals[0]!.n} évaluation${evals[0]!.n > 1 ? "s" : ""} · ${cards[0]!.published} bulletin${cards[0]!.published > 1 ? "s" : ""} publié${cards[0]!.published > 1 ? "s" : ""}`, ok: evals[0]!.n > 0 && cards[0]!.published > 0, href: "/app/evaluations" });
  add(12, { title: "Assiduité suivie (30 jours)", detail: attTotal ? `${pourcent(attOk / attTotal)} de présence · ${absent?.n ?? 0} absence${(absent?.n ?? 0) > 1 ? "s" : ""}, ${absent?.notified ?? 0} employeur${(absent?.notified ?? 0) > 1 ? "s" : ""} prévenu${(absent?.notified ?? 0) > 1 ? "s" : ""}` : "Aucun émargement sur 30 jours", ok: attTotal > 0, href: "/app/emargement?vue=assiduite" });
  add(13, { title: "Livrets d'apprentissage", detail: `${livrets[0]!.n} entrée${livrets[0]!.n > 1 ? "s" : ""} · ${livrets[0]!.signed} signée${livrets[0]!.signed > 1 ? "s" : ""} par le tuteur`, ok: livrets[0]!.signed > 0, href: "/app/apprenants" });
  add(16, { title: "Présentation aux certifications", detail: `${examAll} session${examAll > 1 ? "s" : ""} d'examen · ${docN("convocation")} convocation${docN("convocation") > 1 ? "s" : ""} · ${docN("pv")} PV signé${docN("pv") > 1 ? "s" : ""}`, ok: examAll > 0 && docN("convocation") > 0, href: "/app/examens" });
  add(17, { title: "Salles affectées aux cours", detail: `${c.withRoom} cours sur ${c.n} avec salle (90 jours)`, ok: c.n > 0 && c.withRoom / c.n >= 0.6, href: "/app/planning" });
  add(18, { title: "Intervenants identifiés", detail: `${c.trainers} intervenant${c.trainers > 1 ? "s" : ""} · ${c.withTrainer} cours sur ${c.n} attribués`, ok: c.n > 0 && c.withTrainer === c.n, href: "/app/planning" });
  add(20, { title: "Référents désignés", detail: `Handicap : ${referents.handicap ?? "non désigné"} · mobilité : ${referents.mobilite ?? "non désigné"}`, ok: !!referents.handicap && !!referents.mobilite, href: "/app/parametres" });
  add(26, { title: "Référent handicap", detail: referents.handicap ? `${referents.handicap}` : "Aucun référent handicap désigné", ok: !!referents.handicap, href: "/app/parametres" });
  add(28, { title: "Réseau d'entreprises partenaires", detail: `${companies[0]!.n} entreprise${companies[0]!.n > 1 ? "s" : ""} partenaire${companies[0]!.n > 1 ? "s" : ""}`, ok: companies[0]!.n > 0, href: "/app/entreprises" });
  add(29, { title: "Suivi de l'insertion", detail: `${certified[0]!.n} diplômé${certified[0]!.n > 1 ? "s" : ""} · ${froid} enquête${froid > 1 ? "s" : ""} à froid`, ok: froid > 0, href: "/app/qualiopi?vue=enquetes" });
  add(30, { title: "Enquêtes de satisfaction", detail: sv.n ? `${sv.answered} réponse${sv.answered > 1 ? "s" : ""} sur ${sv.n} envoyée${sv.n > 1 ? "s" : ""} (${pourcent(sv.answered / sv.n)})` : "Aucune enquête", ok: sv.answered > 0, href: "/app/qualiopi?vue=enquetes" });
  add(31, { title: "Traitement des réclamations", detail: comp.n ? `${comp.treated} traitée${comp.treated > 1 ? "s" : ""} sur ${comp.n}` : "Aucune réclamation enregistrée (registre ouvert)", ok: comp.n === 0 || comp.treated / comp.n >= 0.5, href: "/app/qualiopi?vue=reclamations" });
  add(32, { title: "Mesures d'amélioration tracées", detail: `${comp.answered} réponse${comp.answered > 1 ? "s" : ""} apportée${comp.answered > 1 ? "s" : ""} aux réclamations`, ok: comp.answered > 0, href: "/app/qualiopi?vue=reclamations" });
  return map;
}

/** État d'un indicateur à partir des preuves manuelles et automatiques. */
export function indicatorState(manual: Proof[], auto: AutoEvidence[]): IndicatorState {
  const hasOk = manual.some((p) => p.status === "ok") || auto.some((a) => a.ok);
  const weak = manual.some((p) => p.status === "a_revoir" || p.status === "manquant");
  if (hasOk) return weak ? "a_revoir" : "conforme";
  if (manual.some((p) => p.status === "a_revoir")) return "a_revoir";
  return "manquant";
}

export type IndicatorView = QualiopiIndicator & { state: IndicatorState; manual: Proof[]; auto: AutoEvidence[] };

/** Vue complète : indicateurs applicables, preuves, score de conformité. */
export async function qualiopiOverview(ctx: OrgContext) {
  const type = (ctx.tenant.type === "cfa" || ctx.tenant.type === "cfa_of" ? ctx.tenant.type : "of") as "cfa" | "of" | "cfa_of";
  const indicators = indicatorsFor(type);
  const [proofs, auto] = await Promise.all([
    db.select().from(qualiopiProof).where(eq(qualiopiProof.organizationId, ctx.org.id)).orderBy(qualiopiProof.indicator, qualiopiProof.createdAt),
    autoEvidence(ctx),
  ]);
  // Les preuves « auto » stockées par la démo sont des instantanés : on les montre avec les preuves manuelles.
  const views: IndicatorView[] = indicators.map((i) => {
    const manual = proofs.filter((p) => p.indicator === i.n);
    const a = auto.get(i.n) ?? [];
    return { ...i, manual, auto: a, state: indicatorState(manual, a) };
  });
  const conforme = views.filter((v) => v.state === "conforme").length;
  const aRevoir = views.filter((v) => v.state === "a_revoir").length;
  const score = views.length ? (conforme + aRevoir * 0.5) / views.length : 0;
  const criteria = QUALIOPI_CRITERIA.map((c) => {
    const list = views.filter((v) => v.criterion === c.n);
    const ok = list.filter((v) => v.state === "conforme").length;
    const mid = list.filter((v) => v.state === "a_revoir").length;
    return { ...c, total: list.length, conforme: ok, aRevoir: mid, score: list.length ? (ok + mid * 0.5) / list.length : 0 };
  });
  return { type, views, score, conforme, aRevoir, manquant: views.length - conforme - aRevoir, criteria, proofs };
}

