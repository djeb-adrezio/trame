import { fingerprint, orgInfo, PdfBuilder, pdfFileName, pdfResponse } from "@/lib/pedago/pdf";
import { DOC_KIND_LABEL, DOC_STATUS_LABEL } from "@/lib/pedago/templates";
import { orgForApi } from "@/lib/session";
import { dateCourte, fullName } from "@trame/core";
import { and, db, document, eq, learner } from "@trame/db";

/** Signataire attendu selon le type de document. */
const SIGNED_BY: Record<string, string> = {
  attestation: "La direction",
  certificat_realisation: "Le représentant légal",
  convocation: "Le service pédagogique",
  convention: "La direction",
};

/** PDF d'un document généré (contenu figé à la génération). Les PV et relevés ont leur propre route. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await orgForApi("staff");
  if (!ctx) return new Response("Accès refusé.", { status: 401 });
  const { id } = await params;
  const [row] = await db
    .select({ d: document, firstName: learner.firstName, lastName: learner.lastName, email: learner.email })
    .from(document).leftJoin(learner, eq(learner.id, document.learnerId))
    .where(and(eq(document.id, id), eq(document.organizationId, ctx.org.id)));
  if (!row) return new Response("Document introuvable.", { status: 404 });
  const { d } = row;
  const own = `/app/documents/${id}/pdf`;
  // PV, relevés… : le PDF officiel est produit par le module d'origine.
  if (d.url && d.url !== own && d.url.startsWith("/app/")) return new Response(null, { status: 302, headers: { Location: d.url } });

  const kind = DOC_KIND_LABEL[d.kind] ?? "Document";
  const name = row.firstName ? fullName({ firstName: row.firstName, lastName: row.lastName }) : null;
  const pdf = await PdfBuilder.create({ title: kind, org: orgInfo(ctx), subject: d.title, reference: `Réf. ${d.id.slice(0, 8).toUpperCase()}`, keywords: [kind, "trame"] });
  pdf.eyebrow(`${kind} · ${dateCourte(d.createdAt)}`);
  pdf.title(d.title.replace(/ — [^—]+$/, ""), 18);
  if (name) pdf.keyValues([["Bénéficiaire", name], ["E-mail", row.email]]);
  pdf.space(6);

  if (d.content) {
    for (const para of d.content.split(/\n\s*\n/)) {
      const text = para.trim();
      if (text) pdf.paragraph(text, { size: 10.5, gap: 8 });
    }
  } else {
    pdf.paragraph("Ce document a été enregistré sans contenu texte dans trame (pièce importée ou produite hors modèle).", { italic: true });
    pdf.paragraph("Le fichier d'origine reste la référence ; cette fiche en atteste l'existence et le suivi.", { size: 9.5 });
  }

  pdf.space(8);
  pdf.signatures([{ name: ctx.org.name, role: SIGNED_BY[d.kind] ?? "Pour l'organisme", signedAt: d.status === "signe" ? (d.signedAt ?? d.createdAt) : null }]);
  const print = await fingerprint({ id: d.id, content: d.content, status: d.status, signedAt: d.signedAt });
  pdf.note(`Statut : ${DOC_STATUS_LABEL[d.status] ?? d.status}${d.signedAt ? `, le ${dateCourte(d.signedAt)}` : ""} · empreinte d'intégrité ${print}.`);
  return pdfResponse(await pdf.finish(), pdfFileName(d.kind, name ?? d.title));
}
