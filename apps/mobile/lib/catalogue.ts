import type { PublicFormation } from "@api/types";

/** Libellés et badges du catalogue public. */
export const MODE_LABEL: Record<string, string> = { apprentissage: "Alternance", continue: "Formation continue", les_deux: "Alternance ou continue" };

export function fundingBadge(f: PublicFormation): { label: string; tone: "ink" | "roi" | "outline" } | null {
  if (f.kind === "apprentissage" || f.fundings.includes("apprentissage")) return { label: "0 € pour l'apprenti", tone: "ink" };
  if (f.cpf) return { label: "Éligible CPF", tone: "roi" };
  if (f.priceLabel) return { label: f.priceLabel, tone: "outline" };
  return null;
}
