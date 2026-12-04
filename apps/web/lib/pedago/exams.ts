/**
 * Examens : blocs de compétences, calcul des moyennes et décisions de jury.
 * Sans dépendance serveur (utilisable dans la grille de délibération côté client).
 */

export type ExamBlock = { block: string; score: number; validated: boolean };
export type Decision = "admis" | "admis_partiel" | "ajourne" | "absent";

export const EXAM_STATUSES = ["preparation", "deliberation", "pv_signe", "publie"] as const;
export type ExamStatus = (typeof EXAM_STATUSES)[number];

export const EXAM_STATUS_LABEL: Record<string, string> = {
  preparation: "Préparation",
  deliberation: "Délibération",
  pv_signe: "PV signé",
  publie: "Résultats publiés",
};

export const DECISION_LABEL: Record<string, string> = {
  admis: "Admis",
  admis_partiel: "Validation partielle",
  ajourne: "Ajourné",
  absent: "Absent",
};

export const DECISIONS: Decision[] = ["admis", "admis_partiel", "ajourne", "absent"];

/** Seuil de validation d'un bloc et d'admission (sur 20). */
export const PASS_MARK = 10;

/** Blocs évalués : programme de la formation, complété par les blocs déjà saisis. */
export function examBlocks(programme: { title: string }[] | null | undefined, results: Array<{ blocks: ExamBlock[] | null }>): string[] {
  const list = (programme ?? []).map((p) => p.title.trim()).filter(Boolean);
  for (const r of results) for (const b of r.blocks ?? []) if (!list.includes(b.block)) list.push(b.block);
  return list.length ? list : ["Épreuve unique"];
}

export function examMention(avg: number | null): string | null {
  if (avg === null) return null;
  if (avg >= 16) return "Très bien";
  if (avg >= 14) return "Bien";
  if (avg >= 12) return "Assez bien";
  return null;
}

/**
 * Proposition de décision à partir des notes par bloc (moyenne non pondérée, compensation entre blocs).
 * Renvoie `decision: null` tant qu'une note manque.
 */
export function proposeDecision(scores: Array<number | null>, absent = false): { average: number | null; decision: Decision | null; mention: string | null; validated: number } {
  if (absent) return { average: null, decision: "absent", mention: null, validated: 0 };
  const filled = scores.filter((s): s is number => s !== null && Number.isFinite(s));
  const average = filled.length ? Math.round((filled.reduce((a, b) => a + b, 0) / filled.length) * 100) / 100 : null;
  const validated = filled.filter((s) => s >= PASS_MARK).length;
  if (!scores.length || filled.length < scores.length || average === null) return { average, decision: null, mention: null, validated };
  const decision: Decision = average >= PASS_MARK ? "admis" : validated > 0 ? "admis_partiel" : "ajourne";
  return { average, decision, mention: decision === "admis" ? examMention(average) : null, validated };
}

/** Numéro de PV lisible : PV-2026-DWWM-1A2B. */
export function pvNumber(exam: { id: string; date: string }, formationTitle: string): string {
  const code = formationTitle
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .split(/[^A-Za-z0-9]+/).filter((w) => w.length > 2 && !/^(des|les|une|pour|avec|dans)$/i.test(w))
    .map((w) => w[0]!.toUpperCase()).join("").slice(0, 5) || "CERT";
  return `PV-${exam.date.slice(0, 4)}-${code}-${exam.id.slice(0, 4).toUpperCase()}`;
}
