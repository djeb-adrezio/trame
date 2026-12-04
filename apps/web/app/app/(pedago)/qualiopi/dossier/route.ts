import { C, orgInfo, PdfBuilder, pdfFileName, pdfResponse } from "@/lib/pedago/pdf";
import { PROOF_STATUS_LABEL, qualiopiOverview, STATE_LABEL } from "@/lib/pedago/qualiopi";
import { daysUntil, fmtYmd, todayYmd } from "@/lib/pedago/time";
import { orgForApi } from "@/lib/session";
import { nombre, pourcent } from "@trame/core";
import { complaint, count, db, eq, sql, survey } from "@trame/db";

/** Dossier de preuves Qualiopi (PDF) : synthèse, critères, indicateurs et preuves, enquêtes, réclamations. */
export async function GET() {
  const ctx = await orgForApi("staff");
  if (!ctx) return new Response("Accès refusé.", { status: 401 });
  const ov = await qualiopiOverview(ctx);
  const [sv, comp] = await Promise.all([
    db.select({ n: count(), answered: sql<number>`count(${survey.answeredAt})::int`, avg: sql<string | null>`avg(${survey.score})` }).from(survey).where(eq(survey.organizationId, ctx.org.id)),
    db.select({ status: complaint.status, n: count(), answered: sql<number>`count(${complaint.response})::int` }).from(complaint).where(eq(complaint.organizationId, ctx.org.id)).groupBy(complaint.status),
  ]);
  const long = (ymd: string) => fmtYmd(ymd, { day: "numeric", month: "long", year: "numeric" });
  const today = todayYmd();

  const pdf = await PdfBuilder.create({ title: "Dossier de preuves Qualiopi", org: orgInfo(ctx), subject: `Référentiel national qualité — ${ctx.org.name}`, reference: `Au ${long(today)}`, keywords: ["Qualiopi", "audit", "RNQ"] });
  pdf.eyebrow("Référentiel national qualité");
  pdf.title("Dossier de preuves Qualiopi", 20);
  pdf.keyValues([
    ["Organisme", ctx.org.name],
    ["Type", ov.type === "of" ? "Organisme de formation" : ov.type === "cfa" ? "Centre de formation d'apprentis" : "CFA et organisme de formation"],
    ["SIRET", ctx.tenant.siret],
    ["Déclaration d'activité", ctx.tenant.nda],
    ["Prochain audit", ctx.tenant.nextAuditAt ? `${long(ctx.tenant.nextAuditAt)} (dans ${daysUntil(ctx.tenant.nextAuditAt)} jours)` : "Non programmé"],
    ["Certificat valable jusqu'au", ctx.tenant.qualiopiExpiresAt ? long(ctx.tenant.qualiopiExpiresAt) : null],
    ["Référente qualité", ctx.tenant.referents?.qualite ?? null],
  ]);
  pdf.callout([
    { text: `Conformité estimée : ${pourcent(ov.score)}`, size: 14, bold: true, color: C.ink },
    { text: `${ov.conforme} indicateurs conformes · ${ov.aRevoir} à consolider · ${ov.manquant} sans preuve validée, sur ${ov.views.length} applicables.`, size: 9.5 },
    { text: "Estimation interne : un indicateur est conforme s'il dispose d'au moins une preuve validée et d'aucune pièce en attente.", size: 8.5, color: C.text4 },
  ], { accent: ov.score >= 0.85 ? C.emeraude : ov.score >= 0.6 ? C.mauve : C.rouge });

  pdf.heading("Synthèse par critère");
  pdf.table(
    [{ label: "Critère", width: 0.58 }, { label: "Indicateurs", width: 0.14, align: "right" }, { label: "Conformes", width: 0.14, align: "right" }, { label: "Score", width: 0.14, align: "right" }],
    ov.criteria.map((c) => [`${c.n}. ${c.title}`, c.total, c.conforme, pourcent(c.score)]),
    { zebra: true },
  );

  for (const c of ov.criteria) {
    const list = ov.views.filter((v) => v.criterion === c.n);
    if (!list.length) continue;
    pdf.heading(`Critère ${c.n} — ${c.title}`);
    pdf.table(
      [{ label: "N°", width: 0.06, align: "center" }, { label: "Indicateur et preuves", width: 0.76 }, { label: "État", width: 0.18 }],
      list.map((v) => {
        const proofs = [
          ...v.auto.map((a) => `${a.ok ? "[ok]" : "[à compléter]"} ${a.title} : ${a.detail}`),
          ...v.manual.map((p) => `[${(PROOF_STATUS_LABEL[p.status] ?? p.status).toLowerCase()}] ${p.title}`),
        ];
        return [v.n, `${v.title}${v.cfa ? " (CFA)" : ""}\n${proofs.length ? proofs.map((p) => `• ${p}`).join("\n") : "• Aucune preuve"}`, STATE_LABEL[v.state]];
      }),
      { size: 8, rowColors: list.map((v) => (v.state === "conforme" ? C.emeraude : v.state === "manquant" ? C.rouge : C.mauve)) },
    );
  }

  pdf.heading("Appréciations et réclamations (critère 7)");
  const s = sv[0]!;
  const cTotal = comp.reduce((a, x) => a + x.n, 0);
  const cTreated = comp.find((x) => x.status === "traitee")?.n ?? 0;
  pdf.keyValues([
    ["Enquêtes de satisfaction", s.n ? `${s.answered} réponses sur ${s.n} (${pourcent(s.answered / s.n)})` : "Aucune enquête"],
    ["Satisfaction moyenne", s.avg === null ? "—" : `${nombre(Number(s.avg), 1)} / 10`],
    ["Réclamations", cTotal ? `${cTotal} enregistrée${cTotal > 1 ? "s" : ""} · ${cTreated} traitée${cTreated > 1 ? "s" : ""} · ${comp.reduce((a, x) => a + x.answered, 0)} avec mesure d'amélioration` : "Registre ouvert, aucune réclamation"],
  ]);
  pdf.note("Les preuves automatiques sont calculées à partir des données de trame à la date d'édition (catalogue, émargements, évaluations, examens, documents, enquêtes, réclamations).");
  return pdfResponse(await pdf.finish(), pdfFileName("dossier-qualiopi", ctx.org.name, today));
}
