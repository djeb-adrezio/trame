import { totals } from "@/lib/pedago/attendance";
import { learnersOfSession } from "@/lib/pedago/data";
import { inPeriod, mention, noteFr, periodRange, weightedAverage } from "@/lib/pedago/grades";
import { C, orgInfo, PdfBuilder, pdfFileName, pdfResponse } from "@/lib/pedago/pdf";
import { atReunion, addDaysYmd, fmtYmd } from "@/lib/pedago/time";
import { orgForApi } from "@/lib/session";
import { fullName, pourcent } from "@trame/core";
import { and, asc, attendance, company, course, db, eq, evaluation, formation, grade, gte, inArray, learner, lt, reportCard, trainingSession } from "@trame/db";

const KIND: Record<string, string> = { controle: "Contrôle", ccf: "CCF", examen_blanc: "Examen blanc", entreprise: "Entreprise" };

/** Bulletin de notes d'un apprenant pour une période (PDF). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await orgForApi("staff");
  if (!ctx) return new Response("Accès refusé.", { status: 401 });
  const { id } = await params;
  const [row] = await db
    .select({ card: reportCard, learner, sessionName: trainingSession.name, formationTitle: formation.title, rncp: formation.rncpCode, companyName: company.name })
    .from(reportCard)
    .innerJoin(learner, eq(learner.id, reportCard.learnerId))
    .innerJoin(trainingSession, eq(trainingSession.id, reportCard.sessionId))
    .innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .leftJoin(company, eq(company.id, learner.companyId))
    .where(and(eq(reportCard.id, id), eq(reportCard.organizationId, ctx.org.id)));
  if (!row) return new Response("Bulletin introuvable.", { status: 404 });
  const { card } = row;

  const evals = (await db.select().from(evaluation).where(and(eq(evaluation.organizationId, ctx.org.id), eq(evaluation.sessionId, card.sessionId))).orderBy(asc(evaluation.block), asc(evaluation.date)))
    .filter((e) => inPeriod(e.date, card.period));
  const peers = await learnersOfSession(ctx.org.id, card.sessionId);
  const grades = evals.length ? await db.select().from(grade).where(and(eq(grade.organizationId, ctx.org.id), inArray(grade.evaluationId, evals.map((e) => e.id)))) : [];
  const lite = evals.map((e) => ({ id: e.id, coefficient: Number(e.coefficient), outOf: e.outOf, block: e.block }));
  const gradeOf = (learnerId: string) => {
    const m = new Map(grades.filter((g) => g.learnerId === learnerId).map((g) => [g.evaluationId, { score: g.score === null ? null : Number(g.score), absent: g.absent }]));
    return (evalId: string) => m.get(evalId);
  };
  const mine = gradeOf(card.learnerId);
  const blocks = [...new Set(evals.map((e) => e.block ?? "Hors bloc"))];
  const groupAvg = (subset: typeof lite) => {
    const list = peers.map((p) => weightedAverage(subset, gradeOf(p.id))).filter((x): x is number => x !== null);
    return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
  };
  const avg = card.average === null ? weightedAverage(lite, mine) : Number(card.average);

  // Assiduité sur la période.
  const range = periodRange(card.period);
  const att = await db.select({ status: attendance.status }).from(attendance).innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.learnerId, card.learnerId), eq(course.sessionId, card.sessionId),
      range ? gte(course.startsAt, atReunion(range.from)) : undefined, range ? lt(course.startsAt, atReunion(addDaysYmd(range.to, 1))) : undefined));
  const t = totals(att);

  const name = fullName(row.learner);
  const pdf = await PdfBuilder.create({ title: "Bulletin de notes", org: orgInfo(ctx), subject: `${name} — ${card.period}`, reference: card.period, keywords: ["bulletin", "évaluations", "Qualiopi", "indicateur 11"] });
  pdf.eyebrow(`Bulletin · ${card.period}`);
  pdf.title(name, 20);
  pdf.keyValues([
    ["Formation", `${row.formationTitle}${row.rncp ? ` (${/^rncp/i.test(row.rncp) ? row.rncp : `RNCP ${row.rncp}`})` : ""}`],
    ["Session", row.sessionName],
    ["Entreprise d'accueil", row.companyName ?? "—"],
    ["Période", range ? `${card.period} (du ${fmtYmd(range.from, { day: "numeric", month: "long", year: "numeric" })} au ${fmtYmd(range.to, { day: "numeric", month: "long", year: "numeric" })})` : card.period],
  ]);

  const g = groupAvg(lite);
  pdf.callout([
    { text: `Moyenne générale : ${noteFr(avg, 2)} / 20${mention(avg) ? ` · mention ${mention(avg)}` : ""}`, size: 13, bold: true, color: C.ink },
    { text: `Moyenne du groupe : ${noteFr(g, 2)} / 20 · ${peers.length} apprenant${peers.length > 1 ? "s" : ""}`, size: 9.5 },
    { text: t.total ? `Assiduité : ${pourcent(t.rate ?? 0)} · ${t.absent} absence${t.absent > 1 ? "s" : ""} non justifiée${t.absent > 1 ? "s" : ""} · ${t.excuse} excusée${t.excuse > 1 ? "s" : ""} · ${t.retard} retard${t.retard > 1 ? "s" : ""}` : "Assiduité : aucun émargement sur la période", size: 9.5 },
  ], { accent: avg !== null && avg < 10 ? C.rouge : C.ink });

  pdf.heading("Moyennes par bloc de compétences");
  pdf.table(
    [{ label: "Bloc", width: 0.5 }, { label: "Moyenne", width: 0.25, align: "right" }, { label: "Groupe", width: 0.25, align: "right" }],
    blocks.map((b) => {
      const subset = lite.filter((e) => (e.block ?? "Hors bloc") === b);
      return [b, `${noteFr(weightedAverage(subset, mine), 2)} / 20`, `${noteFr(groupAvg(subset), 2)} / 20`];
    }),
    { zebra: true },
  );

  pdf.heading("Détail des évaluations");
  if (!evals.length) pdf.paragraph("Aucune évaluation sur cette période.", { italic: true });
  else pdf.table(
    [{ label: "Évaluation", width: 0.44 }, { label: "Type", width: 0.14 }, { label: "Date", width: 0.12, align: "center" }, { label: "Coef.", width: 0.1, align: "right" }, { label: "Note", width: 0.2, align: "right" }],
    evals.map((e) => {
      const gr = mine(e.id);
      const note = !gr ? "—" : gr.absent ? "Absent" : gr.score === null ? "—" : `${noteFr(gr.score, 2)} / ${e.outOf}`;
      return [`${e.block ? `${e.block} · ` : ""}${e.title}`, KIND[e.kind] ?? e.kind, `${e.date.slice(8, 10)}/${e.date.slice(5, 7)}`, noteFr(Number(e.coefficient), 2), note];
    }),
    { zebra: true, size: 8.5 },
  );

  pdf.heading("Appréciation de l'équipe pédagogique");
  pdf.callout([{ text: card.appreciation ?? "Appréciation en cours de rédaction.", size: 10.5, color: C.text2 }], { fill: C.mauveTint, border: C.mauveTint, accent: C.mauve });
  pdf.signatures([{ name: ctx.org.name, role: "La direction pédagogique", signedAt: card.publishedAt }]);
  pdf.note(card.publishedAt ? `Bulletin publié sur le portail de l'apprenant le ${fmtYmd(new Intl.DateTimeFormat("en-CA", { timeZone: "Indian/Reunion" }).format(card.publishedAt), { day: "numeric", month: "long", year: "numeric" })}.` : "Bulletin provisoire : non encore publié à l'apprenant.");
  return pdfResponse(await pdf.finish(), pdfFileName("bulletin", name, card.period));
}
