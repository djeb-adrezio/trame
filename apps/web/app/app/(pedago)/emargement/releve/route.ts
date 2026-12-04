import { learnersOfSession } from "@/lib/pedago/data";
import { C, orgInfo, PdfBuilder, pdfFileName, pdfResponse } from "@/lib/pedago/pdf";
import { addMonthsYmd, atReunion, fmtYmd, hoursBetween, todayYmd } from "@/lib/pedago/time";
import { orgForApi } from "@/lib/session";
import { nombre } from "@trame/core";
import { and, attendance, course, db, eq, formation, gte, inArray, lt, ne, trainingSession } from "@trame/db";
import type { NextRequest } from "next/server";

/**
 * Relevé mensuel d'assiduité d'une session (justificatif pour l'OPCO) :
 * heures planifiées, heures réalisées et absences par apprenant, calculées depuis l'émargement.
 */
export async function GET(req: NextRequest) {
  const ctx = await orgForApi("staff");
  if (!ctx) return new Response("Accès refusé.", { status: 401 });
  const sessionId = req.nextUrl.searchParams.get("session") ?? "";
  const mois = /^\d{4}-\d{2}$/.test(req.nextUrl.searchParams.get("mois") ?? "") ? req.nextUrl.searchParams.get("mois")! : todayYmd().slice(0, 7);
  const [s] = await db.select({ id: trainingSession.id, name: trainingSession.name, formationTitle: formation.title, rncp: formation.rncpCode })
    .from(trainingSession).innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .where(and(eq(trainingSession.id, sessionId), eq(trainingSession.organizationId, ctx.org.id)));
  if (!s) return new Response("Session introuvable.", { status: 404 });

  const from = atReunion(`${mois}-01`);
  const to = atReunion(addMonthsYmd(`${mois}-01`, 1));
  const courses = await db.select().from(course)
    .where(and(eq(course.organizationId, ctx.org.id), eq(course.sessionId, s.id), ne(course.status, "annulee"), gte(course.startsAt, from), lt(course.startsAt, to)));
  const ids = courses.map((c) => c.id);
  const rows = ids.length ? await db.select().from(attendance).where(and(eq(attendance.organizationId, ctx.org.id), inArray(attendance.courseId, ids))) : [];
  const learners = await learnersOfSession(ctx.org.id, s.id, ["formation", "examen", "certification"]);
  const dur = new Map(courses.map((c) => [c.id, hoursBetween(c.startsAt, c.endsAt)]));
  const planned = courses.reduce((a, c) => a + hoursBetween(c.startsAt, c.endsAt), 0);
  const unclosed = courses.filter((c) => c.status !== "terminee" && c.endsAt.getTime() < Date.now()).length;

  const monthLabel = fmtYmd(`${mois}-01`, { month: "long", year: "numeric" });
  const pdf = await PdfBuilder.create({ title: "Relevé mensuel d'assiduité", org: orgInfo(ctx), subject: `${s.name} — ${monthLabel}`, reference: monthLabel });
  pdf.eyebrow("Assiduité · justificatif financeur");
  pdf.title(`${s.name}`, 17);
  pdf.keyValues([["Formation", s.formationTitle], ["Code RNCP", s.rncp ?? "—"], ["Période", monthLabel], ["Cours planifiés", `${courses.length} (${nombre(planned, 1)} h)`]]);
  if (unclosed) pdf.callout([{ text: `${unclosed} feuille${unclosed > 1 ? "s" : ""} non clôturée${unclosed > 1 ? "s" : ""} : les heures correspondantes ne sont comptées que pour les émargements déjà saisis.`, size: 9, color: C.rouge }], { accent: C.rouge });

  const lines = learners.map((l) => {
    const mine = rows.filter((r) => r.learnerId === l.id);
    const done = mine.filter((r) => r.status === "present" || r.status === "retard").reduce((a, r) => a + (dur.get(r.courseId) ?? 0), 0);
    const abs = mine.filter((r) => r.status === "absent").reduce((a, r) => a + (dur.get(r.courseId) ?? 0), 0);
    const exc = mine.filter((r) => r.status === "excuse").reduce((a, r) => a + (dur.get(r.courseId) ?? 0), 0);
    return [l.name, l.companyName ?? "—", `${nombre(planned, 1)} h`, `${nombre(done, 1)} h`, `${nombre(abs, 1)} h`, `${nombre(exc, 1)} h`, planned ? `${nombre((done / planned) * 100)} %` : "—"];
  });
  pdf.table(
    [{ label: "Apprenant", width: 0.24 }, { label: "Employeur", width: 0.22 }, { label: "Planifiées", width: 0.1, align: "right" }, { label: "Réalisées", width: 0.11, align: "right" }, { label: "Absences", width: 0.11, align: "right" }, { label: "Excusées", width: 0.11, align: "right" }, { label: "Taux", width: 0.11, align: "right" }],
    lines,
    { zebra: true, size: 8.5 },
  );
  pdf.signatures([{ name: ctx.user.name, role: `Pour ${ctx.org.name}`, signedAt: new Date() }]);
  pdf.note("Heures calculées automatiquement à partir des feuilles d'émargement (QR code, signature sur tablette ou saisie du formateur).");
  return pdfResponse(await pdf.finish(), pdfFileName("assiduite", s.name, mois));
}
