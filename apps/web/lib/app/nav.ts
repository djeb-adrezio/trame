/** Navigation du back-office (/app). `module` : entrée masquée si le module n'est pas actif. */
export type NavIcon =
  | "dashboard" | "fil" | "boost" | "recrutement" | "apprenants" | "entreprises" | "contrats"
  | "planning" | "emargement" | "evaluations" | "examens" | "qualiopi" | "documents"
  | "facturation" | "catalogue" | "messagerie" | "parametres";

export type NavItem = { key: NavIcon; label: string; href: string; module?: string };
export type NavSection = { title: string; items: NavItem[] };

export const APP_NAV: NavSection[] = [
  { title: "Pilotage", items: [
    { key: "dashboard", label: "Tableau de bord", href: "/app" },
    { key: "fil", label: "Le Fil", href: "/app/fil" },
    { key: "boost", label: "Boost", href: "/app/boost" },
  ] },
  { title: "Parcours", items: [
    { key: "recrutement", label: "Recrutement", href: "/app/recrutement", module: "recrutement" },
    { key: "apprenants", label: "Apprenants", href: "/app/apprenants" },
    { key: "entreprises", label: "Entreprises", href: "/app/entreprises" },
    { key: "contrats", label: "Contrats", href: "/app/contrats", module: "contrats" },
  ] },
  { title: "Pédagogie", items: [
    { key: "planning", label: "Planning", href: "/app/planning", module: "planning" },
    { key: "emargement", label: "Émargement", href: "/app/emargement", module: "emargement" },
    { key: "evaluations", label: "Évaluations", href: "/app/evaluations", module: "evaluations" },
    { key: "examens", label: "Examens", href: "/app/examens", module: "examens" },
  ] },
  { title: "Qualité & admin", items: [
    { key: "qualiopi", label: "Qualiopi", href: "/app/qualiopi", module: "qualiopi" },
    { key: "documents", label: "Documents", href: "/app/documents" },
    { key: "facturation", label: "Facturation", href: "/app/facturation", module: "facturation" },
    { key: "catalogue", label: "Catalogue", href: "/app/catalogue", module: "catalogue" },
    { key: "messagerie", label: "Messagerie", href: "/app/messagerie" },
    { key: "parametres", label: "Paramètres", href: "/app/parametres" },
  ] },
];

export function navFor(modules: string[]): NavSection[] {
  return APP_NAV.map((s) => ({ ...s, items: s.items.filter((i) => !i.module || modules.includes(i.module)) })).filter((s) => s.items.length > 0);
}
