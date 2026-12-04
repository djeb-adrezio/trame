/** Catalogue des widgets du tableau de bord web (partagé serveur / client). */
export type WidgetSize = "s" | "m" | "l";
export type WidgetType =
  | "boost_briefing" | "kpi_apprenants" | "kpi_contrats" | "kpi_assiduite" | "kpi_qualiopi" | "kpi_ca"
  | "fil_entonnoir" | "alertes" | "agenda" | "candidatures" | "factures_retard" | "echeances_opco";
export type Widget = { id: string; type: WidgetType; size: WidgetSize };

export type WidgetDef = {
  type: WidgetType;
  label: string;
  description: string;
  category: "Pilotage" | "Parcours" | "Pédagogie" | "Finances" | "Qualité";
  sizes: WidgetSize[];
  defaultSize: WidgetSize;
  module?: string;
};

export const WIDGETS: WidgetDef[] = [
  { type: "boost_briefing", label: "Briefing Boost du jour", description: "Les priorités du jour rédigées par Boost", category: "Pilotage", sizes: ["m", "l"], defaultSize: "l" },
  { type: "kpi_apprenants", label: "Apprenants en formation", description: "Effectif en cours et nouveaux du mois", category: "Pilotage", sizes: ["s", "m"], defaultSize: "s" },
  { type: "kpi_contrats", label: "Contrats à traiter", description: "À signer, à déposer, hors délai", category: "Parcours", sizes: ["s", "m"], defaultSize: "s", module: "contrats" },
  { type: "kpi_assiduite", label: "Assiduité de la semaine", description: "Taux de présence sur 7 jours", category: "Pédagogie", sizes: ["s", "m"], defaultSize: "s", module: "emargement" },
  { type: "kpi_qualiopi", label: "Préparation Qualiopi", description: "Indicateurs couverts par des preuves", category: "Qualité", sizes: ["s", "m", "l"], defaultSize: "s", module: "qualiopi" },
  { type: "kpi_ca", label: "Chiffre d'affaires", description: "Facturé et encaissé depuis janvier", category: "Finances", sizes: ["s", "m"], defaultSize: "s", module: "facturation" },
  { type: "fil_entonnoir", label: "Entonnoir du Fil", description: "Où en sont tous les parcours", category: "Parcours", sizes: ["m", "l"], defaultSize: "l" },
  { type: "alertes", label: "Alertes du Fil", description: "Parcours bloqués ou à risque", category: "Parcours", sizes: ["m", "l"], defaultSize: "m" },
  { type: "agenda", label: "Agenda du jour", description: "Cours et entretiens d'aujourd'hui", category: "Pédagogie", sizes: ["m", "l"], defaultSize: "m" },
  { type: "candidatures", label: "Candidatures récentes", description: "Les derniers dossiers reçus", category: "Parcours", sizes: ["m", "l"], defaultSize: "m", module: "recrutement" },
  { type: "factures_retard", label: "Factures en retard", description: "Échéances dépassées à relancer", category: "Finances", sizes: ["m", "l"], defaultSize: "m", module: "facturation" },
  { type: "echeances_opco", label: "Échéances OPCO", description: "Dépôts, prises en charge, fins d'essai", category: "Finances", sizes: ["m", "l"], defaultSize: "m", module: "contrats" },
];

export const WIDGET_BY_TYPE = Object.fromEntries(WIDGETS.map((w) => [w.type, w])) as Record<WidgetType, WidgetDef>;

export function isWidgetType(t: string): t is WidgetType {
  return t in WIDGET_BY_TYPE;
}

/** Widgets disponibles selon les modules actifs. */
export function availableWidgets(modules: string[]): WidgetDef[] {
  return WIDGETS.filter((w) => !w.module || modules.includes(w.module));
}

const DEFAULTS: Record<string, WidgetType[]> = {
  owner: ["boost_briefing", "kpi_apprenants", "kpi_contrats", "kpi_assiduite", "kpi_ca", "fil_entonnoir", "alertes", "agenda", "factures_retard", "echeances_opco"],
  direction: ["boost_briefing", "kpi_apprenants", "kpi_contrats", "kpi_assiduite", "kpi_ca", "fil_entonnoir", "alertes", "agenda", "factures_retard", "echeances_opco"],
  pedagogie: ["boost_briefing", "kpi_apprenants", "kpi_assiduite", "kpi_qualiopi", "kpi_contrats", "agenda", "alertes", "fil_entonnoir"],
  relations_entreprises: ["boost_briefing", "kpi_contrats", "kpi_apprenants", "fil_entonnoir", "echeances_opco", "candidatures", "alertes"],
  scolarite: ["boost_briefing", "kpi_apprenants", "kpi_assiduite", "kpi_contrats", "candidatures", "agenda", "factures_retard", "alertes"],
  qualite: ["boost_briefing", "kpi_qualiopi", "kpi_assiduite", "kpi_apprenants", "alertes", "fil_entonnoir"],
  handicap: ["boost_briefing", "kpi_apprenants", "kpi_assiduite", "alertes", "agenda"],
};

/** Disposition par défaut selon le rôle (filtrée par les modules actifs). */
export function defaultLayout(role: string, modules: string[]): Widget[] {
  const allowed = new Set(availableWidgets(modules).map((w) => w.type));
  return (DEFAULTS[role] ?? DEFAULTS.direction!)
    .filter((t) => allowed.has(t))
    .map((t, i) => ({ id: `w${i + 1}`, type: t, size: WIDGET_BY_TYPE[t].defaultSize }));
}

/** Nettoie une disposition (types inconnus, modules inactifs, tailles invalides, doublons). */
export function sanitizeLayout(raw: unknown, modules: string[]): Widget[] {
  if (!Array.isArray(raw)) return [];
  const allowed = new Set(availableWidgets(modules).map((w) => w.type));
  const seenIds = new Set<string>();
  const out: Widget[] = [];
  for (const w of raw.slice(0, 30)) {
    if (!w || typeof w !== "object") continue;
    const { id, type, size } = w as Record<string, unknown>;
    if (typeof type !== "string" || !isWidgetType(type) || !allowed.has(type)) continue;
    const def = WIDGET_BY_TYPE[type];
    const sz = (typeof size === "string" && (def.sizes as string[]).includes(size) ? size : def.defaultSize) as WidgetSize;
    let wid = typeof id === "string" && /^[\w-]{1,40}$/.test(id) ? id : `w-${type}`;
    while (seenIds.has(wid)) wid = `${wid}-b`;
    seenIds.add(wid);
    out.push({ id: wid, type, size: sz });
  }
  return out;
}
