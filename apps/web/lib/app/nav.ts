/**
 * Navigation du back-office (/app), organisée selon le parcours de l'apprenant (« la trame ») :
 * Pilotage › Recrutement › Alternance › Formation › Certification › Qualité et gestion › Organisation.
 *
 * - `module` : entrée masquée si le module n'est pas actif pour l'espace.
 * - `roles` : rôles de l'équipe qui voient l'entrée (par défaut : toute l'équipe).
 * - `cfa` : entrée propre à l'alternance, masquée pour un organisme de formation (`tenant.type = "of"`).
 * - `match` : autres préfixes d'URL qui rendent l'entrée active (sous-pages rattachées).
 */
export type NavIcon =
  | "dashboard" | "fil" | "boost" | "messagerie"
  | "catalogue" | "recrutement" | "offres"
  | "entreprises" | "tuteurs" | "contrats"
  | "apprenants" | "promotions" | "planning" | "emargement" | "evaluations"
  | "examens"
  | "qualiopi" | "documents" | "facturation"
  | "equipe" | "formateurs" | "salles" | "parametres";

type StaffRole = "owner" | "direction" | "pedagogie" | "relations_entreprises" | "scolarite" | "qualite" | "handicap";

export type NavItem = { key: NavIcon; label: string; href: string; module?: string; roles?: StaffRole[]; cfa?: boolean; match?: string[] };
export type NavSection = { key: string; title: string; items: NavItem[] };

const DIR: StaffRole[] = ["owner", "direction"];

type Def = Omit<NavItem, "label"> & { label: string; labelOf?: string };
type SectionDef = { key: string; title: string; titleOf?: string; items: Def[] };

/** Ordre du parcours. Pour un organisme de formation, les libellés `…Of` remplacent les libellés CFA. */
const SECTIONS: SectionDef[] = [
  { key: "pilotage", title: "Pilotage", items: [
    { key: "dashboard", label: "Tableau de bord", href: "/app" },
    { key: "fil", label: "Le Fil", href: "/app/fil" },
    { key: "boost", label: "Boost", href: "/app/boost" },
    { key: "messagerie", label: "Messagerie", href: "/app/messagerie" },
  ] },
  { key: "recrutement", title: "Recrutement", titleOf: "Inscriptions", items: [
    { key: "catalogue", label: "Catalogue & formations", href: "/app/catalogue", module: "catalogue" },
    { key: "recrutement", label: "Candidatures", href: "/app/recrutement", module: "recrutement" },
    { key: "offres", label: "Offres d'alternance", href: "/app/offres", cfa: true, roles: [...DIR, "relations_entreprises", "pedagogie", "scolarite"] },
  ] },
  { key: "alternance", title: "Alternance", titleOf: "Clients & financements", items: [
    { key: "entreprises", label: "Entreprises", labelOf: "Entreprises clientes", href: "/app/entreprises" },
    { key: "tuteurs", label: "Maîtres d'apprentissage", href: "/app/tuteurs", cfa: true, roles: [...DIR, "relations_entreprises", "pedagogie", "scolarite", "handicap"] },
    { key: "contrats", label: "Contrats & OPCO", labelOf: "Conventions & financements", href: "/app/contrats", module: "contrats", roles: [...DIR, "relations_entreprises", "scolarite", "pedagogie"] },
  ] },
  { key: "formation", title: "Formation", items: [
    { key: "apprenants", label: "Apprenants", href: "/app/apprenants" },
    { key: "promotions", label: "Promotions", labelOf: "Sessions", href: "/app/promotions" },
    { key: "planning", label: "Planning", href: "/app/planning", module: "planning" },
    { key: "emargement", label: "Émargement", href: "/app/emargement", module: "emargement", roles: [...DIR, "pedagogie", "scolarite", "qualite", "handicap"] },
    { key: "evaluations", label: "Évaluations", href: "/app/evaluations", module: "evaluations", roles: [...DIR, "pedagogie", "scolarite", "qualite", "handicap"] },
  ] },
  { key: "certification", title: "Certification", items: [
    { key: "examens", label: "Examens & PV", href: "/app/examens", module: "examens", roles: [...DIR, "pedagogie", "scolarite", "qualite", "handicap"] },
  ] },
  { key: "qualite", title: "Qualité & gestion", items: [
    { key: "qualiopi", label: "Qualiopi", href: "/app/qualiopi", module: "qualiopi", roles: [...DIR, "pedagogie", "qualite", "handicap"] },
    { key: "documents", label: "Documents", href: "/app/documents" },
    { key: "facturation", label: "Facturation", href: "/app/facturation", module: "facturation", roles: [...DIR, "scolarite"] },
  ] },
  { key: "organisation", title: "Organisation", items: [
    { key: "equipe", label: "Équipe", href: "/app/equipe", roles: DIR },
    { key: "formateurs", label: "Formateurs", href: "/app/formateurs", roles: [...DIR, "pedagogie", "scolarite", "qualite"] },
    { key: "salles", label: "Salles", href: "/app/salles", module: "planning", roles: [...DIR, "pedagogie", "scolarite"] },
    { key: "parametres", label: "Paramètres", href: "/app/parametres" },
  ] },
];

/** Ordre des sections pour un organisme de formation : la partie « clients » passe après la formation. */
const OF_ORDER = ["pilotage", "recrutement", "formation", "certification", "alternance", "qualite", "organisation"];

/** Menu visible pour un espace (type, modules actifs) et un rôle donnés. */
export function navFor({ modules, role, tenantType }: { modules: string[]; role: string; tenantType: string }): NavSection[] {
  const of = tenantType === "of";
  const order = of ? OF_ORDER.map((k) => SECTIONS.find((s) => s.key === k)!) : SECTIONS;
  return order
    .map((s) => ({
      key: s.key,
      title: of && s.titleOf ? s.titleOf : s.title,
      items: s.items
        .filter((i) => !i.module || modules.includes(i.module))
        .filter((i) => !i.roles || (i.roles as string[]).includes(role))
        .filter((i) => !(of && i.cfa))
        .map(({ labelOf, ...i }) => ({ ...i, label: of && labelOf ? labelOf : i.label })),
    }))
    .filter((s) => s.items.length > 0);
}

/** Écrans du menu qui servent à chaque étape du Fil (la trame), dans l'ordre du parcours. */
export const FIL_TOOLS: { step: string; label: string; keys: NavIcon[] }[] = [
  { step: "decouverte", label: "Découverte", keys: ["catalogue"] },
  { step: "candidature", label: "Candidature", keys: ["recrutement"] },
  { step: "entreprise", label: "Entreprise", keys: ["offres", "entreprises", "tuteurs"] },
  { step: "contrat", label: "Contrat", keys: ["contrats"] },
  { step: "formation", label: "Formation", keys: ["promotions", "planning", "emargement", "evaluations"] },
  { step: "examen", label: "Examen", keys: ["examens"] },
  { step: "certification", label: "Certification", keys: ["documents", "qualiopi"] },
];

/** Entrée active pour une URL : le préfixe le plus long l'emporte (les sous-pages restent rattachées). */
export function activeNav(nav: NavSection[], pathname: string): { section: NavSection; item: NavItem } | null {
  let best: { section: NavSection; item: NavItem; len: number } | null = null;
  for (const section of nav) {
    for (const item of section.items) {
      for (const p of [item.href, ...(item.match ?? [])]) {
        const hit = p === "/app" ? pathname === "/app" : pathname === p || pathname.startsWith(`${p}/`);
        if (hit && (!best || p.length > best.len)) best = { section, item, len: p.length };
      }
    }
  }
  return best ? { section: best.section, item: best.item } : null;
}
