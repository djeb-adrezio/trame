import { and, application, db, document, eq } from "@trame/db";
import { NextResponse, type NextRequest } from "next/server";
import { getMyLearner } from "@/lib/public/portal-data";
import { readUpload } from "@/lib/public/uploads";
import { orgForApi } from "@/lib/session";

const BACK = "/portail/candidat/pieces";
const back = (req: NextRequest, q: string) => NextResponse.redirect(new URL(`${BACK}?${q}`, req.url), 303);

/** Dépôt d'une pièce de candidature (formulaire multipart). */
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (origin && origin !== req.nextUrl.origin) return new NextResponse("Origine refusée.", { status: 403 });
  const ctx = await orgForApi(["candidat"]);
  if (!ctx) return NextResponse.redirect(new URL(`/connexion?retour=${BACK}`, req.url), 303);
  const me = await getMyLearner(ctx);
  if (!me) return back(req, "erreur=" + encodeURIComponent("Aucune candidature reliée à ce compte."));

  const form = await req.formData();
  const applicationId = String(form.get("applicationId") ?? "");
  const piece = String(form.get("piece") ?? "").trim();
  const autre = String(form.get("autre") ?? "").trim().slice(0, 100);

  const [app] = await db.select().from(application)
    .where(and(eq(application.id, applicationId), eq(application.organizationId, ctx.org.id), eq(application.learnerId, me.learner.id)))
    .limit(1);
  if (!app) return back(req, "erreur=" + encodeURIComponent("Candidature introuvable."));

  const missing = app.missingDocuments ?? [];
  const title = piece === "__autre" ? autre : piece;
  if (!title) return back(req, "erreur=" + encodeURIComponent("Indiquez de quelle pièce il s'agit."));
  if (piece !== "__autre" && !missing.includes(piece)) return back(req, "erreur=" + encodeURIComponent("Cette pièce n'est pas demandée dans votre dossier."));

  const up = await readUpload(form, "fichier");
  if (!up.ok) return back(req, "erreur=" + encodeURIComponent(up.error));

  await db.insert(document).values({
    organizationId: ctx.org.id, learnerId: me.learner.id, kind: "justificatif", title, content: up.file.dataUrl, status: "genere",
  });
  if (piece !== "__autre") {
    await db.update(application).set({ missingDocuments: missing.filter((m) => m !== piece) })
      .where(and(eq(application.id, app.id), eq(application.organizationId, ctx.org.id)));
  }
  return back(req, "ok=piece");
}
