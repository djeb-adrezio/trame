import { dateCourte, euros, pourcent } from "@trame/core";
import { fundingLabel, getCentre, getFormationBySlug, kindModes, levelLong } from "@/lib/public/catalog";
import { buildPdf, pdfContactLine, pdfResponse, type PdfBlock } from "@/lib/public/pdf";

/** Programme détaillé d'une formation en PDF (information du public, Qualiopi ind. 1). */
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string; formation: string }> }) {
  const { slug, formation } = await params;
  const centre = await getCentre(slug);
  if (!centre || centre.tenant.status === "suspendu") return new Response("Catalogue introuvable.", { status: 404 });
  const f = await getFormationBySlug(centre.org.id, formation);
  if (!f) return new Response("Formation introuvable.", { status: 404 });
  const ind = f.indicators ?? {};
  const blocks: PdfBlock[] = [
    {
      rows: [
        ["Niveau", levelLong(f.level) ?? "Formation courte"],
        ["Modalités", kindModes(f.kind).join(" ou ")],
        ["Durée", [f.durationLabel, f.durationHours ? `${f.durationHours} heures` : null].filter(Boolean).join(" · ") || "—"],
        ["Rythme", f.rhythm ?? "—"],
        ["Lieu", f.cities.join(", ") || centre.tenant.city || "La Réunion"],
        ...(f.rncpCode ? [["Certification", `${f.rncpCode}${f.certifier ? ` — ${f.certifier}` : ""}`] as [string, string]] : []),
        ["Tarif", f.kind === "apprentissage" ? "Gratuit pour l'apprenti (prise en charge OPCO)" : f.priceCents ? `${euros(f.priceCents)} TTC` : f.priceLabel ?? "Nous consulter"],
        ["Financements", f.fundings.map(fundingLabel).join(", ") || "—"],
      ],
    },
    { heading: "Objectifs", bullets: f.objectives.map((o) => o.replace(/^Être capable de\s*:\s*/i, "")) },
    { heading: "Public et prérequis", text: `${f.audience ?? "Tout public"}. Prérequis : ${f.prerequisites ?? "aucun"}.` },
    { heading: "Délais d'accès", text: f.accessDelay ?? "Nous consulter." },
    ...f.programme.map((b, i) => ({ heading: `Bloc ${i + 1} — ${b.title}${b.hours ? ` (${b.hours} h)` : ""}`, bullets: b.skills })),
    { heading: "Méthodes pédagogiques", text: f.methods ?? "—" },
    { heading: "Modalités d'évaluation", text: f.evaluationMethods ?? "—" },
    { heading: "Accessibilité", text: `${f.accessibility ?? ""}${centre.tenant.referents?.handicap ? ` Référent handicap : ${centre.tenant.referents.handicap}.` : ""}`.trim() || "—" },
    ...(ind.reussite != null ? [{
      heading: `Indicateurs de résultats${ind.annee ? ` (promotion ${ind.annee})` : ""}`,
      rows: [
        ["Taux de réussite", ind.reussite != null ? pourcent(ind.reussite / 100) : "—"],
        ["Satisfaction", ind.satisfaction != null ? pourcent(ind.satisfaction / 100) : "—"],
        ["Insertion à 6 mois", ind.insertion != null ? pourcent(ind.insertion / 100) : "—"],
        ["Taux d'abandon", ind.abandon != null ? pourcent(ind.abandon / 100) : "—"],
      ] as Array<[string, string]>,
    }] : []),
    { heading: "Débouchés", text: f.outcomes ?? "—" },
    { heading: "Prochaines sessions", bullets: f.sessions.length ? f.sessions.map((s) => `Du ${dateCourte(s.startDate)} au ${dateCourte(s.endDate)}${s.city ? ` — ${s.city}` : ""}`) : ["Dates à venir : contactez le centre."] },
    { heading: "Contact", text: [centre.org.name, centre.tenant.phone, centre.tenant.email].filter(Boolean).join(" · ") },
  ];
  const bytes = await buildPdf({
    orgName: centre.org.name, orgId: centre.org.id, contact: pdfContactLine(centre.tenant), brandColor: centre.tenant.brandColor,
    title: f.title, subtitle: "Programme de formation", blocks,
  });
  return pdfResponse(bytes, `Programme ${f.title}`);
}
