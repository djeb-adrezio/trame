import { and, attendance, course, db, document, eq } from "@trame/db";
import { NextResponse, type NextRequest } from "next/server";
import { getMyLearner } from "@/lib/public/portal-data";
import { jourMoisAnnee } from "@/lib/public/time";
import { readUpload } from "@/lib/public/uploads";
import { orgForApi } from "@/lib/session";

const BACK = "/portail/apprenant/assiduite";

function back(req: NextRequest, q: string) {
  return NextResponse.redirect(new URL(`${BACK}?${q}#a-justifier`, req.url), 303);
}

/** Dépôt d'un justificatif d'absence (formulaire multipart). */
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return new NextResponse("Origine refusée.", { status: 403 });
  const ctx = await orgForApi(["apprenant"]);
  if (!ctx) return NextResponse.redirect(new URL(`/connexion?retour=${BACK}`, req.url), 303);
  const me = await getMyLearner(ctx);
  if (!me) return back(req, "erreur=" + encodeURIComponent("Aucune fiche apprenant reliée à ce compte."));

  const form = await req.formData();
  const attendanceId = String(form.get("attendanceId") ?? "");
  const motif = String(form.get("motif") ?? "").trim().slice(0, 300);
  if (!motif) return back(req, "erreur=" + encodeURIComponent("Indiquez le motif de l'absence."));

  const [row] = await db.select({ a: attendance, c: course }).from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.id, attendanceId), eq(attendance.organizationId, ctx.org.id), eq(attendance.learnerId, me.learner.id)))
    .limit(1);
  if (!row) return back(req, "erreur=" + encodeURIComponent("Absence introuvable."));
  if (row.a.status !== "absent") return back(req, "erreur=" + encodeURIComponent("Ce cours n'est pas noté comme une absence."));
  if (row.a.justificationStatus === "en_attente" || row.a.justificationStatus === "acceptee") {
    return back(req, "erreur=" + encodeURIComponent("Un justificatif a déjà été envoyé pour cette absence."));
  }

  let justificationUrl: string | null = null;
  const f = form.get("fichier");
  if (f && typeof f !== "string" && f.size > 0) {
    const up = await readUpload(form, "fichier");
    if (!up.ok) return back(req, "erreur=" + encodeURIComponent(up.error));
    const [doc] = await db.insert(document).values({
      organizationId: ctx.org.id, learnerId: me.learner.id, kind: "justificatif",
      title: `Justificatif d'absence — ${jourMoisAnnee(row.c.startsAt)}`, content: up.file.dataUrl, status: "genere",
    }).returning({ id: document.id });
    justificationUrl = `/portail/documents/${doc!.id}`;
  }

  await db.update(attendance).set({ justification: motif, justificationUrl, justificationStatus: "en_attente" })
    .where(and(eq(attendance.id, row.a.id), eq(attendance.organizationId, ctx.org.id)));
  return back(req, "ok=justificatif");
}
