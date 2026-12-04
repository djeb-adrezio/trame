import { DECISION_LABEL, examBlocks, pvNumber } from "@/lib/pedago/exams";
import { noteFr } from "@/lib/pedago/grades";
import { C, fingerprint, orgInfo, PdfBuilder, pdfFileName, pdfResponse } from "@/lib/pedago/pdf";
import { fmtYmd } from "@/lib/pedago/time";
import { fullName } from "@trame/core";
import { and, db, eq, examResult, examSession, formation, learner, trainingSession } from "@trame/db";

/** Espace courant, tel que fourni par `orgForApi` (seuls les champs utiles). */
export type ReleveCtx = Parameters<typeof orgInfo>[0] & { org: { id: string; name: string } };

/**
 * Relevé de notes individuel (PDF), disponible après la signature du PV.
 * Utilisé par le back-office et par le portail apprenant (le contrôle d'accès
 * est fait par l'appelant).
 */
export async function releveResponse(ctx: ReleveCtx, id: string, learnerId: string): Promise<Response> {
  const [row] = await db
    .select({ exam: examSession, r: examResult, l: learner, sessionName: trainingSession.name, formationTitle: formation.title, programme: formation.programme, rncp: formation.rncpCode, certifier: formation.certifier, level: formation.level })
    .from(examResult)
    .innerJoin(examSession, eq(examSession.id, examResult.examSessionId))
    .innerJoin(learner, eq(learner.id, examResult.learnerId))
    .innerJoin(trainingSession, eq(trainingSession.id, examSession.trainingSessionId))
    .innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .where(and(eq(examResult.examSessionId, id), eq(examResult.learnerId, learnerId), eq(examResult.organizationId, ctx.org.id), eq(examSession.organizationId, ctx.org.id)));
  if (!row) return new Response("Relevé introuvable.", { status: 404 });
  const { exam, r, l } = row;
  if (exam.status !== "pv_signe" && exam.status !== "publie") return new Response("Le relevé est disponible après la signature du PV.", { status: 409 });

  const name = fullName(l);
  const blocks = examBlocks(row.programme, [r]);
  const long = (ymd: string) => fmtYmd(ymd, { day: "numeric", month: "long", year: "numeric" });
  const avg = r.average === null ? null : Number(r.average);
  const decision = r.decision ? DECISION_LABEL[r.decision] ?? r.decision : "—";
  const president = exam.jury[0];

  const pdf = await PdfBuilder.create({ title: "Relevé de notes", org: orgInfo(ctx), subject: `${name} — ${row.formationTitle}`, reference: `PV n° ${pvNumber(exam, row.formationTitle)}`, keywords: ["relevé de notes", "certification"] });
  pdf.eyebrow(`Session d'examen · jury du ${long(exam.date)}`);
  pdf.title(name, 20);
  pdf.keyValues([
    ["Né(e) le", l.birthDate ? long(l.birthDate) : null],
    ["Certification", `${row.formationTitle}${row.level ? ` (niveau ${row.level})` : ""}`],
    ["Code RNCP", row.rncp],
    ["Certificateur", row.certifier],
    ["Session de formation", row.sessionName],
  ]);

  const good = r.decision === "admis";
  pdf.callout([
    { text: `${decision}${r.mention ? ` · mention ${r.mention}` : ""}`, size: 14, bold: true, color: good ? C.emeraude : r.decision === "ajourne" ? C.rouge : C.ink },
    { text: `Moyenne générale : ${noteFr(avg, 2)} / 20 · ${(r.blocks ?? []).filter((b) => b.validated).length} bloc${blocks.length > 1 ? "s" : ""} validé${blocks.length > 1 ? "s" : ""} sur ${blocks.length}`, size: 10 },
  ], { accent: good ? C.emeraude : r.decision === "ajourne" ? C.rouge : C.ink });

  pdf.heading("Résultats par bloc de compétences");
  const rows = blocks.map((b, i) => {
    const s = (r.blocks ?? []).find((x) => x.block === b);
    return [`Bloc ${i + 1}`, b, s ? `${noteFr(s.score, 2)} / 20` : "—", s ? (s.validated ? "Validé" : "Non validé") : "—"];
  });
  pdf.table(
    [{ label: "Bloc", width: 0.12 }, { label: "Intitulé", width: 0.5 }, { label: "Note", width: 0.18, align: "right" }, { label: "Résultat", width: 0.2 }],
    [...rows, ["Total", "Moyenne générale", `${noteFr(avg, 2)} / 20`, decision]],
    { zebra: true, boldLast: true, rowColors: [...blocks.map((b) => ((r.blocks ?? []).find((x) => x.block === b)?.validated ? C.emeraude : C.rouge)), good ? C.emeraude : undefined] },
  );
  if (r.decision === "admis_partiel") pdf.note("Les blocs validés restent acquis : ils peuvent être capitalisés en vue d'une nouvelle présentation à la certification.");

  pdf.signatures([{ name: president?.name ?? ctx.org.name, role: president?.role ?? "Pour le jury", signedAt: exam.pvSignedAt }]);
  const print = await fingerprint({ exam: exam.id, learner: l.id, average: r.average, decision: r.decision, blocks: r.blocks, signedAt: exam.pvSignedAt });
  pdf.note(`Relevé établi d'après le PV de délibération du ${long(exam.date)}. Empreinte d'intégrité ${print}. Ce relevé ne vaut pas diplôme.`);
  return pdfResponse(await pdf.finish(), pdfFileName("releve", name, row.formationTitle));
}
