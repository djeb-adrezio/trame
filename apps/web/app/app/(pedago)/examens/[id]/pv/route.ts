import { DECISION_LABEL, examBlocks, pvNumber } from "@/lib/pedago/exams";
import { noteFr } from "@/lib/pedago/grades";
import { C, fingerprint, orgInfo, PdfBuilder, pdfFileName, pdfResponse } from "@/lib/pedago/pdf";
import { fmtYmd } from "@/lib/pedago/time";
import { orgForApi } from "@/lib/session";
import { fullName, pourcent } from "@trame/core";
import { and, asc, db, eq, examResult, examSession, formation, learner, site, trainingSession } from "@trame/db";

/** Procès-verbal de délibération du jury (PDF). Projet non signé tant que le jury n'a pas signé. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await orgForApi("staff");
  if (!ctx) return new Response("Accès refusé.", { status: 401 });
  const { id } = await params;
  const [row] = await db
    .select({ exam: examSession, sessionName: trainingSession.name, startDate: trainingSession.startDate, endDate: trainingSession.endDate, formationTitle: formation.title, programme: formation.programme, rncp: formation.rncpCode, certifier: formation.certifier, level: formation.level, siteName: site.name, siteCity: site.city })
    .from(examSession)
    .innerJoin(trainingSession, eq(trainingSession.id, examSession.trainingSessionId))
    .innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .leftJoin(site, eq(site.id, trainingSession.siteId))
    .where(and(eq(examSession.id, id), eq(examSession.organizationId, ctx.org.id)));
  if (!row) return new Response("Session d'examen introuvable.", { status: 404 });
  const { exam } = row;
  if (exam.status === "preparation") return new Response("Le PV est disponible à partir de l'ouverture de la délibération.", { status: 409 });

  const results = await db
    .select({ r: examResult, firstName: learner.firstName, lastName: learner.lastName, birthDate: learner.birthDate })
    .from(examResult).innerJoin(learner, eq(learner.id, examResult.learnerId))
    .where(and(eq(examResult.examSessionId, id), eq(examResult.organizationId, ctx.org.id)))
    .orderBy(asc(learner.lastName), asc(learner.firstName));
  const blocks = examBlocks(row.programme, results.map((x) => x.r));
  const signed = !!exam.pvSignedAt;
  const ref = pvNumber(exam, row.formationTitle);
  const long = (ymd: string) => fmtYmd(ymd, { day: "numeric", month: "long", year: "numeric" });

  const present = results.filter((x) => x.r.decision !== "absent");
  const count = (d: string) => results.filter((x) => x.r.decision === d).length;
  const admis = count("admis");

  const pdf = await PdfBuilder.create({
    title: "Procès-verbal de délibération",
    org: orgInfo(ctx),
    subject: `${row.formationTitle} — jury du ${long(exam.date)}`,
    reference: `PV n° ${ref}`,
    keywords: ["PV", "jury", "certification", "Qualiopi", "indicateur 16"],
  });
  pdf.eyebrow(signed ? `PV n° ${ref}` : `Projet de PV n° ${ref} — non signé`);
  pdf.title("Procès-verbal de délibération du jury", 18);
  pdf.keyValues([
    ["Certification", `${row.formationTitle}${row.level ? ` (niveau ${row.level})` : ""}`],
    ["Code RNCP", row.rncp],
    ["Certificateur", row.certifier],
    ["Session de formation", `${row.sessionName} (du ${long(row.startDate)} au ${long(row.endDate)})`],
    ["Date du jury", fmtYmd(exam.date, { weekday: "long", day: "numeric", month: "long", year: "numeric" })],
    ["Lieu", [row.siteName, row.siteCity].filter(Boolean).join(", ") || ctx.tenant.address || ctx.org.name],
  ]);

  if (!signed) {
    pdf.callout([
      { text: "Document de travail", bold: true, size: 11, color: C.rouge },
      { text: "Ce projet de PV n'a pas encore été signé par le jury : il n'a aucune valeur officielle.", size: 9.5 },
    ], { accent: C.rouge });
  }

  pdf.heading("Composition du jury");
  pdf.table(
    [{ label: "Membre", width: 0.45 }, { label: "Qualité", width: 0.55 }],
    exam.jury.map((j) => [j.name, j.role]),
    { zebra: true },
  );

  pdf.heading("Synthèse");
  pdf.callout([
    { text: `${results.length} candidat${results.length > 1 ? "s" : ""} inscrit${results.length > 1 ? "s" : ""} · ${present.length} présent${present.length > 1 ? "s" : ""}`, size: 11, bold: true, color: C.ink },
    { text: `Admis : ${admis} · validation partielle : ${count("admis_partiel")} · ajournés : ${count("ajourne")} · absents : ${count("absent")}`, size: 9.5 },
    { text: `Taux de réussite (présents) : ${present.length ? pourcent(admis / present.length) : "—"}`, size: 9.5 },
  ]);

  pdf.heading("Résultats nominatifs");
  const showBlocks = blocks.length <= 4;
  const blockW = showBlocks ? Math.min(0.11, 0.44 / Math.max(1, blocks.length)) : 0;
  const nameW = 1 - blockW * (showBlocks ? blocks.length : 0) - 0.12 - 0.2 - 0.14 - (showBlocks ? 0 : 0.1);
  pdf.table(
    [
      { label: "Candidat", width: nameW },
      ...(showBlocks ? blocks.map((_b, i) => ({ label: `B${i + 1}`, width: blockW, align: "right" as const })) : [{ label: "Blocs validés", width: 0.1, align: "right" as const }]),
      { label: "Moyenne", width: 0.12, align: "right" },
      { label: "Mention", width: 0.14 },
      { label: "Décision", width: 0.2 },
    ],
    results.map(({ r, firstName, lastName }) => {
      const scores = blocks.map((b) => (r.blocks ?? []).find((x) => x.block === b));
      return [
        fullName({ firstName, lastName }),
        ...(showBlocks ? scores.map((s) => (s ? noteFr(s.score, 2) : "—")) : [`${scores.filter((s) => s?.validated).length} / ${blocks.length}`]),
        r.average === null ? "—" : noteFr(Number(r.average), 2),
        r.mention ?? "—",
        r.decision ? DECISION_LABEL[r.decision] ?? r.decision : "À délibérer",
      ];
    }),
    { zebra: true, size: 8.5, rowColors: results.map(({ r }) => (r.decision === "admis" ? C.emeraude : r.decision === "ajourne" ? C.rouge : undefined)) },
  );
  if (showBlocks) pdf.note(blocks.map((b, i) => `B${i + 1} : ${b}`).join(" · "));
  pdf.note("Notes sur 20. Un bloc est validé à partir de 10/20 ; l'admission est prononcée sur la moyenne des blocs (compensation), sous réserve des règles du certificateur.");

  pdf.signatures(exam.jury.map((j) => ({ name: j.name, role: j.role, signedAt: exam.pvSignedAt })), { title: signed ? "Signatures du jury" : "Signatures du jury (en attente)" });
  const print = await fingerprint({ id: exam.id, signedAt: exam.pvSignedAt, jury: exam.jury, results: results.map((x) => [x.r.learnerId, x.r.average, x.r.decision, x.r.mention, x.r.blocks]) });
  pdf.note(`${signed ? `PV signé le ${new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", dateStyle: "long", timeStyle: "short" }).format(exam.pvSignedAt!)}` : "PV non signé"}${exam.pvDepositedAt ? ` · déposé auprès du certificateur le ${new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", dateStyle: "long" }).format(exam.pvDepositedAt)}` : ""} · empreinte d'intégrité ${print}.`);

  return pdfResponse(await pdf.finish(), pdfFileName("pv", row.formationTitle, exam.date));
}
