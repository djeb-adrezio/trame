import "server-only";
import { and, application, db, eq, formation, learner, trainingSession } from "@trame/db";
import { ActionError, type OrgContext } from "./ctx";

/** Statuts d'une candidature, dans l'ordre du pipeline. */
export const APPLICATION_STATUSES = {
  nouvelle: { label: "Nouvelle", short: "Nouvelles", tone: "roi" },
  a_completer: { label: "Dossier à compléter", short: "À compléter", tone: "rouge" },
  test: { label: "Test à passer", short: "Test", tone: "mauve" },
  entretien: { label: "Entretien", short: "Entretien", tone: "mauve" },
  admise: { label: "Admise", short: "Admises", tone: "emeraude" },
  liste_attente: { label: "Liste d'attente", short: "Liste d'attente", tone: "neutral" },
  refusee: { label: "Refusée", short: "Refusées", tone: "outline" },
  desistement: { label: "Désistement", short: "Désistements", tone: "outline" },
} as const;
export type ApplicationStatus = keyof typeof APPLICATION_STATUSES;
export const APPLICATION_STATUS_KEYS = Object.keys(APPLICATION_STATUSES) as ApplicationStatus[];
export const PIPELINE_COLUMNS: ApplicationStatus[] = ["nouvelle", "a_completer", "test", "entretien", "admise", "liste_attente"];
export const CLOSED_STATUSES: ApplicationStatus[] = ["refusee", "desistement"];

export function isApplicationStatus(v: string): v is ApplicationStatus {
  return (APPLICATION_STATUS_KEYS as string[]).includes(v);
}

export const SOURCE_LABELS: Record<string, string> = {
  catalogue: "Catalogue public", salon: "Salon", recommandation: "Recommandation", france_travail: "France Travail", mobile: "Application mobile",
};

/** Pièces habituellement demandées dans un dossier de candidature. */
export const USUAL_DOCUMENTS = [
  "Pièce d'identité", "CV", "Lettre de motivation", "Relevé de notes de terminale", "Dernier diplôme obtenu",
  "Attestation de recensement (JDC)", "Carte Vitale", "Justificatif de domicile",
];

/** Candidature de l'espace courant (avec apprenant, formation, session), ou erreur. */
export async function applicationOf(ctx: OrgContext, id: string) {
  const [row] = await db
    .select({ a: application, l: learner, f: formation, s: trainingSession })
    .from(application)
    .innerJoin(learner, eq(learner.id, application.learnerId))
    .innerJoin(formation, eq(formation.id, application.formationId))
    .leftJoin(trainingSession, eq(trainingSession.id, application.sessionId))
    .where(and(eq(application.id, id), eq(application.organizationId, ctx.org.id)))
    .limit(1);
  if (!row) throw new ActionError("Candidature introuvable dans cet espace.");
  return row;
}

/** Âge en années à partir d'une date de naissance (AAAA-MM-JJ). */
export function age(birthDate: string | null | undefined): number | null {
  if (!birthDate) return null;
  const b = new Date(birthDate);
  if (Number.isNaN(b.getTime())) return null;
  const now = new Date();
  let a = now.getFullYear() - b.getFullYear();
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) a--;
  return a;
}

/**
 * Résumé Boost stocké en texte lisible : résumé, puis lignes « Points forts : a · b »,
 * « Points de vigilance : … », « Pièces manquantes : … ».
 */
export const BOOST_SECTIONS = { strengths: "Points forts", risks: "Points de vigilance", missing: "Pièces signalées" } as const;

export function formatBoostSummary(r: { summary: string; strengths: string[]; risks: string[]; missing: string[] }): string {
  const lines = [r.summary.trim()];
  if (r.strengths.length) lines.push(`${BOOST_SECTIONS.strengths} : ${r.strengths.join(" · ")}`);
  if (r.risks.length) lines.push(`${BOOST_SECTIONS.risks} : ${r.risks.join(" · ")}`);
  if (r.missing.length) lines.push(`${BOOST_SECTIONS.missing} : ${r.missing.join(" · ")}`);
  return lines.join("\n");
}

export function parseBoostSummary(text: string | null | undefined): { summary: string; strengths: string[]; risks: string[]; missing: string[] } {
  const out = { summary: "", strengths: [] as string[], risks: [] as string[], missing: [] as string[] };
  if (!text) return out;
  const rest: string[] = [];
  for (const line of text.split("\n")) {
    const hit = (Object.entries(BOOST_SECTIONS) as [keyof typeof BOOST_SECTIONS, string][]).find(([, p]) => line.startsWith(`${p} :`));
    if (hit) out[hit[0]] = line.slice(hit[1].length + 2).split(" · ").map((s) => s.trim()).filter(Boolean);
    else if (line.trim()) rest.push(line.trim());
  }
  out.summary = rest.join(" ");
  return out;
}
