import { ATT_LABEL, METHOD_LABEL, totals } from "@/lib/pedago/attendance";
import { learnersOfSession } from "@/lib/pedago/data";
import { C, fingerprint, orgInfo, PdfBuilder, pdfFileName, pdfResponse } from "@/lib/pedago/pdf";
import { fmtYmd, heureFr, hoursBetween, ymdOf } from "@/lib/pedago/time";
import { orgForApi } from "@/lib/session";
import { fullName, nombre } from "@trame/core";
import { and, attendance, course, db, eq, formation, inArray, learner, room, site, trainingSession } from "@trame/db";

/** Export PDF de la feuille d'émargement d'un cours (signatures, statuts, horodatage). */
export async function GET(_req: Request, { params }: { params: Promise<{ courseId: string }> }) {
  const ctx = await orgForApi("staff");
  if (!ctx) return new Response("Accès refusé.", { status: 401 });
  const { courseId } = await params;
  const [c] = await db
    .select({ course, sessionName: trainingSession.name, formationTitle: formation.title, roomName: room.name, siteName: site.name, siteCity: site.city })
    .from(course)
    .innerJoin(trainingSession, eq(trainingSession.id, course.sessionId))
    .innerJoin(formation, eq(formation.id, trainingSession.formationId))
    .leftJoin(room, eq(room.id, course.roomId))
    .leftJoin(site, eq(site.id, room.siteId))
    .where(and(eq(course.id, courseId), eq(course.organizationId, ctx.org.id)));
  if (!c) return new Response("Cours introuvable.", { status: 404 });

  const rows = await db.select().from(attendance).where(and(eq(attendance.courseId, c.course.id), eq(attendance.organizationId, ctx.org.id)));
  const enrolled = await learnersOfSession(ctx.org.id, c.course.sessionId, ["formation", "examen"]);
  const missingIds = rows.map((r) => r.learnerId).filter((id) => !enrolled.some((l) => l.id === id));
  const extra = missingIds.length ? await db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName }).from(learner).where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.id, missingIds))) : [];
  const people = [...enrolled.map((l) => ({ id: l.id, name: l.name })), ...extra.map((l) => ({ id: l.id, name: fullName(l) }))].sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const byLearner = new Map(rows.map((r) => [r.learnerId, r]));

  const day = ymdOf(c.course.startsAt);
  const t = totals(rows);
  const closed = c.course.status === "terminee";
  const pdf = await PdfBuilder.create({ title: "Feuille d'émargement", org: orgInfo(ctx), subject: `${c.sessionName} — ${c.course.title}`, reference: `${fmtYmd(day, { day: "2-digit", month: "2-digit", year: "numeric" })} · ${heureFr(c.course.startsAt)} – ${heureFr(c.course.endsAt)}`, keywords: ["émargement", "Qualiopi", "indicateur 12"] });
  pdf.eyebrow(`Émargement · ${closed ? "feuille clôturée" : c.course.status === "annulee" ? "cours annulé" : "feuille en cours"}`);
  pdf.title(c.course.title, 18);
  pdf.keyValues([
    ["Session", c.sessionName],
    ["Formation", c.formationTitle],
    ["Date", fmtYmd(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" })],
    ["Horaire", `${heureFr(c.course.startsAt)} – ${heureFr(c.course.endsAt)} (${nombre(hoursBetween(c.course.startsAt, c.course.endsAt), 1)} h)`],
    ["Lieu", c.course.mode === "distanciel" ? "Classe virtuelle (à distance)" : c.course.mode === "entreprise" ? "En entreprise" : [c.roomName, c.siteName].filter(Boolean).join(" · ") || "—"],
    ["Formateur", c.course.trainerName ?? "—"],
    ["Module", c.course.module ?? "—"],
  ]);
  pdf.callout([
    { text: `${t.present} présent${t.present > 1 ? "s" : ""} · ${t.retard} en retard · ${t.absent} absent${t.absent > 1 ? "s" : ""} · ${t.excuse} excusé${t.excuse > 1 ? "s" : ""} · ${people.length - rows.length} sans émargement`, bold: true, color: C.ink },
    { text: t.rate === null ? "Aucun émargement enregistré." : `Taux de présence : ${nombre(t.rate * 100)} %`, size: 9 },
  ], { accent: C.mauve });

  const fmtTime = (d: Date | null) => (d ? new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", hour: "2-digit", minute: "2-digit" }).format(d) : "");
  pdf.table(
    [
      { label: "Apprenant", width: 0.3 },
      { label: "Statut", width: 0.14 },
      { label: "Heure", width: 0.1, align: "center" },
      { label: "Mode", width: 0.16 },
      { label: "Signature / justificatif", width: 0.3 },
    ],
    people.map((p) => {
      const r = byLearner.get(p.id);
      if (!r) return [p.name, "Non émargé", "", "", ""];
      const sig = r.status === "present" || r.status === "retard"
        ? `Signé ${r.method === "qr" ? "par QR code" : r.method === "signature" ? "sur tablette" : "(saisie formateur)"}${r.syncedFromOffline ? " · hors ligne" : ""}`
        : r.justification ? `${r.justification}${r.justificationStatus === "acceptee" ? " (accepté)" : r.justificationStatus === "en_attente" ? " (à valider)" : r.justificationStatus === "refusee" ? " (refusé)" : ""}` : "";
      return [p.name, ATT_LABEL[r.status] ?? r.status, fmtTime(r.signedAt), r.method ? METHOD_LABEL[r.method] ?? r.method : "", sig];
    }),
    { zebra: true, size: 8.5 },
  );

  pdf.signatures([{ name: c.course.trainerName ?? "Formateur", role: "Formateur · atteste l'exactitude de la feuille", signedAt: closed ? c.course.endsAt : null }, { name: ctx.org.name, role: "Cachet du centre de formation" }]);
  const hash = await fingerprint({ c: c.course.id, rows: rows.map((r) => [r.learnerId, r.status, r.signedAt, r.method]) });
  pdf.note(`Empreinte d'intégrité : ${hash}. Les signatures par QR code sont horodatées et liées au compte personnel de chaque apprenant (méthode « qr »). Document conservé au titre de l'indicateur 12 du référentiel Qualiopi.`);

  return pdfResponse(await pdf.finish(), pdfFileName("emargement", c.sessionName, day, heureFr(c.course.startsAt)));
}
