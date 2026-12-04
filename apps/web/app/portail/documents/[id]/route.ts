import { dateCourte, dateLongue, fullName } from "@trame/core";
import { and, db, document, eq, formation, learner, trainingSession, tutor } from "@trame/db";
import { NextResponse, type NextRequest } from "next/server";
import { orgForApi } from "@/lib/session";
import { buildPdf, pdfContactLine, pdfResponse } from "@/lib/public/pdf";
import { releveResponse } from "@/lib/pedago/releve";

const KIND_LABEL: Record<string, string> = {
  convention: "Convention de formation", convocation: "Convocation", attestation: "Attestation", certificat_realisation: "Certificat de réalisation",
  cerfa: "Contrat d'apprentissage (CERFA FA13)", livret: "Livret d'apprentissage", justificatif: "Justificatif", pv: "Procès-verbal",
  releve: "Relevé de notes", reglement: "Règlement intérieur", programme: "Programme de formation",
};

/** Téléchargement d'un document depuis un portail (contrôle d'accès strict). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await orgForApi(["apprenant", "candidat", "tuteur", "formateur"]);
  if (!ctx) return NextResponse.redirect(new URL(`/connexion?retour=${encodeURIComponent(req.nextUrl.pathname)}`, req.url));
  const { id } = await params;
  const [doc] = await db.select().from(document).where(and(eq(document.id, id), eq(document.organizationId, ctx.org.id))).limit(1);
  if (!doc) return new NextResponse("Document introuvable.", { status: 404 });

  let owner: typeof learner.$inferSelect | null = null;
  if (doc.learnerId) {
    const [l] = await db.select().from(learner).where(and(eq(learner.id, doc.learnerId), eq(learner.organizationId, ctx.org.id))).limit(1);
    owner = l ?? null;
    let allowed = false;
    if (owner && (ctx.role === "apprenant" || ctx.role === "candidat")) allowed = owner.userId === ctx.user.id;
    if (owner && ctx.role === "tuteur" && owner.tutorId) {
      const mine = await db.select({ id: tutor.id }).from(tutor).where(and(eq(tutor.organizationId, ctx.org.id), eq(tutor.userId, ctx.user.id)));
      allowed = mine.some((t) => t.id === owner!.tutorId);
    }
    if (!allowed) return new NextResponse("Accès refusé.", { status: 403 });
  }

  // Fichier déposé (data URL)
  if (doc.content?.startsWith("data:")) {
    const m = /^data:([^;]+);base64,(.*)$/s.exec(doc.content);
    if (!m) return new NextResponse("Fichier illisible.", { status: 500 });
    const buf = Buffer.from(m[2]!, "base64");
    const ext = m[1] === "application/pdf" ? "pdf" : (m[1]!.split("/")[1] ?? "bin");
    return new Response(buf, {
      headers: {
        "Content-Type": m[1]!,
        "Content-Disposition": `inline; filename="${doc.title.replace(/[^\w.\- ]+/g, "").trim() || "document"}.${ext}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  if (doc.url && /^https:\/\//.test(doc.url)) return NextResponse.redirect(doc.url);

  // Relevé officiel issu d'un PV signé : même PDF que dans le back-office
  const releve = doc.kind === "releve" && doc.url ? /^\/app\/examens\/([^/]+)\/releve\/([^/]+)$/.exec(doc.url) : null;
  if (releve && owner && releve[2] === owner.id) return releveResponse(ctx, releve[1]!, releve[2]!);

  // Document généré à la volée
  let formationTitle: string | null = null;
  let sessionLabel: string | null = null;
  if (owner?.formationId) {
    const [f] = await db.select({ title: formation.title }).from(formation).where(and(eq(formation.id, owner.formationId), eq(formation.organizationId, ctx.org.id)));
    formationTitle = f?.title ?? null;
  }
  if (owner?.sessionId) {
    const [s] = await db.select().from(trainingSession).where(and(eq(trainingSession.id, owner.sessionId), eq(trainingSession.organizationId, ctx.org.id)));
    if (s) sessionLabel = `${s.name} (du ${dateCourte(s.startDate)} au ${dateCourte(s.endDate)})`;
  }
  const who = owner ? fullName(owner) : null;
  const label = KIND_LABEL[doc.kind] ?? "Document";
  const blocks = [
    {
      rows: [
        ...(who ? [["Bénéficiaire", who] as [string, string]] : []),
        ...(formationTitle ? [["Formation", formationTitle] as [string, string]] : []),
        ...(sessionLabel ? [["Session", sessionLabel] as [string, string]] : []),
        ["Statut", doc.status === "signe" ? `Signé${doc.signedAt ? ` le ${dateCourte(doc.signedAt)}` : ""}` : doc.status === "a_signer" ? "En attente de signature" : "Émis"] as [string, string],
        ["Date d'émission", dateLongue(doc.createdAt)] as [string, string],
      ],
    },
    { heading: label, text: doc.content?.trim() || defaultText(doc.kind, ctx.org.name, who, formationTitle) },
  ];
  const bytes = await buildPdf({
    orgName: ctx.org.name, orgId: ctx.org.id, contact: pdfContactLine(ctx.tenant), brandColor: ctx.tenant.brandColor,
    title: doc.title, subtitle: label, blocks,
  });
  return pdfResponse(bytes, doc.title);
}

function defaultText(kind: string, org: string, who: string | null, f: string | null): string {
  const p = who ?? "Le bénéficiaire";
  switch (kind) {
    case "convocation": return `${p} est convoqué(e) par ${org}${f ? ` dans le cadre de la formation ${f}` : ""}. Merci de vous présenter muni(e) d'une pièce d'identité. En cas d'empêchement, prévenez la scolarité au plus tôt.`;
    case "attestation": return `${org} atteste que ${p} est inscrit(e)${f ? ` à la formation ${f}` : ""} pour l'année en cours. Attestation délivrée pour servir et valoir ce que de droit.`;
    case "cerfa": return `Contrat d'apprentissage établi entre l'employeur, ${p} et ${org} (organisme de formation). L'original signé est conservé par le centre et transmis à l'OPCO de l'employeur.`;
    case "reglement": return `Le règlement intérieur de ${org} précise les règles d'hygiène et de sécurité, la discipline, l'assiduité et les modalités de représentation des apprenants. Il s'applique à toute personne présente dans les locaux.`;
    case "releve": return `Relevé des notes obtenues par ${p} aux épreuves de certification. Le détail par bloc de compétences est disponible dans l'espace apprenant.`;
    default: return `Document émis par ${org}.`;
  }
}
