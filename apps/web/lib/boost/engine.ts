import "server-only";
import { boostAudience, boostChat, type AgentMessage, type AgentToolDef } from "@trame/ai";
import { dateLongue, isStaff, roleLabel } from "@trame/core";
import { auditLog, db } from "@trame/db";
import { boostFacts, loadDashboardData } from "@/lib/app/dashboard-data";
import type { NavIcon } from "@/lib/app/nav";
import type { BoostActionResult, BoostField, BoostLink, BoostProposal, BoostStreamEvent } from "@/lib/api/types";
import type { OrgContext } from "@/lib/session";
import { canWrite, navKeys } from "./policy";
import { READ_TOOL_BY_NAME, READ_TOOLS, type ReadTool } from "./read-tools";
import { refOptions, resolveRef, type RefKind } from "./resolve";
import { cleanArgs, PROPOSE_TOOL, proposeToolDef, resolveArgs, WRITE_TOOL_BY_NAME, WRITE_TOOLS, zodFor, type Args, type WriteTool } from "./write-tools";

/**
 * Moteur de Boost : outils autorisés pour l'utilisateur, propositions d'action,
 * confirmation (seul point d'exécution des écritures) et conversation outillée.
 */

export type Channel = "web" | "mobile";

function hasModule(ctx: OrgContext, m?: string) {
  return !m || (ctx.tenant.modules ?? []).includes(m);
}

/** Outils proposés au modèle pour cet utilisateur (rôle, modules, type d'espace, état de l'espace). */
export function availableTools(ctx: OrgContext): { read: ReadTool[]; write: WriteTool[] } {
  // Hors équipe (apprenant, tuteur, formateur, candidat) : seulement les fiches de référence.
  if (!isStaff(ctx.role)) return { read: READ_TOOLS.filter((t) => t.nav.length === 0), write: [] };
  const keys = navKeys(ctx);
  const read = READ_TOOLS.filter((t) => t.nav.length === 0 || t.nav.some((k) => keys.has(k)));
  const write = canWrite(ctx) ? WRITE_TOOLS.filter((t) => keys.has(t.nav) && hasModule(ctx, t.module)) : [];
  return { read, write };
}

function writeAllowed(ctx: OrgContext, t: WriteTool) {
  return canWrite(ctx) && navKeys(ctx).has(t.nav) && hasModule(ctx, t.module);
}

async function audit(ctx: OrgContext, action: string, target: string | null, result: "ok" | "bloque" | "erreur", meta: Record<string, unknown>) {
  try {
    await db.insert(auditLog).values({ organizationId: ctx.org.id, actorUserId: ctx.user.id, actorLabel: `${ctx.user.name} (via Boost)`, action, target, result, meta: { via: "boost", ...meta } });
  } catch (e) {
    console.warn("[boost] audit impossible", (e as Error).message);
  }
}

/* ---------- Propositions ---------- */

type Proposed = { ok: true; proposal: BoostProposal; invalid: string[]; warning: string | null } | { ok: false; error: string; candidates?: unknown };

/** Construit la carte d'action (rien n'est exécuté). */
/** Créations à surveiller : un élément du même nom existe-t-il déjà dans l'espace ? */
const DUPLICATE: Record<string, { kind: RefKind; name: (a: Args) => string; label: string }> = {
  creer_entreprise: { kind: "entreprise", name: (a) => a.nom ?? "", label: "Une entreprise" },
  creer_formation: { kind: "formation", name: (a) => a.intitule ?? "", label: "Une formation" },
  creer_apprenant: { kind: "apprenant", name: (a) => `${a.prenom ?? ""} ${a.nom ?? ""}`.trim(), label: "Une personne" },
  creer_maitre_apprentissage: { kind: "tuteur", name: (a) => `${a.prenom ?? ""} ${a.nom ?? ""}`.trim(), label: "Un maître d'apprentissage" },
};

async function duplicateWarning(ctx: OrgContext, t: WriteTool, a: Args): Promise<string | null> {
  const d = DUPLICATE[t.name];
  const name = d?.name(a);
  if (!d || !name) return null;
  const r = await resolveRef(ctx, d.kind, name);
  return r.ok && r.ref.label.trim().toLowerCase() === name.toLowerCase() ? `${d.label} porte déjà ce nom dans l'espace : vérifiez qu'il ne s'agit pas d'un doublon avant de confirmer.` : null;
}

export async function proposeAction(ctx: OrgContext, t: WriteTool, raw: unknown): Promise<Proposed> {
  const args: Args = cleanArgs(t, raw);
  const invalid: string[] = [];
  const partial = zodFor(t, true).safeParse(args);
  if (!partial.success) {
    for (const issue of partial.error.issues) {
      const k = String(issue.path[0] ?? "");
      if (k in args) {
        delete args[k];
        invalid.push(issue.message);
      }
    }
  }
  const res = await resolveArgs(ctx, t, args);
  if (!res.ok) return { ok: false, error: res.error, candidates: res.candidates };
  const missing = t.required.filter((k) => !res.args[k]);
  const warning = !missing.length && t.check ? await t.check(ctx, res.args) : null;
  const duplicate = await duplicateWarning(ctx, t, res.args);
  const fields: BoostField[] = [];
  for (const [k, p] of Object.entries(t.params)) {
    const value = res.args[k] ?? "";
    const lockedRef = (p.ref && (p.ref === "apprenant" || p.ref === "tuteur")) || (t.name === "envoyer_message" && (k === "destinataire" || k === "destinataire_type"));
    let options = p.ref ? await refOptions(ctx, p.ref) : p.options ? [...p.options] : null;
    if (options && value && !options.some((o) => o.value === value)) options = [{ value, label: res.labels[k] ?? value }, ...options];
    fields.push({
      key: k, label: p.label, value, display: res.labels[k] ?? p.options?.find((o) => o.value === value)?.label,
      type: lockedRef ? "text" : options ? "select" : p.type ?? "text",
      options: lockedRef ? undefined : options ?? undefined,
      required: t.required.includes(k), readOnly: lockedRef || undefined,
    });
  }
  const proposal: BoostProposal = {
    id: crypto.randomUUID(), tool: t.name, title: t.title, summary: t.summary(res.args, res.labels), fields, args: res.args,
    missing: missing.map((k) => t.params[k]!.label), confirmLabel: t.confirmLabel, formHref: t.formHref,
    ...(duplicate || warning ? { warning: [duplicate, warning].filter(Boolean).join(" ") } : {}),
  };
  return { ok: true, proposal, invalid, warning: proposal.warning ?? null };
}

/** SEUL point d'exécution des écritures : appelé au clic « Confirmer » de l'utilisateur. */
export async function confirmAction(ctx: OrgContext, toolName: string, rawArgs: unknown, channel: Channel): Promise<BoostActionResult & { denied?: boolean }> {
  const t = WRITE_TOOL_BY_NAME.get(toolName);
  if (!t) return { ok: false, message: "Action inconnue.", denied: true };
  if (!writeAllowed(ctx, t)) {
    await audit(ctx, `boost.${t.name}`, null, "bloque", { canal: channel, motif: "droits insuffisants" });
    return { ok: false, denied: true, message: canWrite(ctx) ? "Votre rôle ne permet pas cette action dans cet espace." : "Votre rôle ou l'état de l'espace ne permet pas de modifier les données." };
  }
  const parsed = zodFor(t).safeParse(cleanArgs(t, rawArgs));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) {
      const k = String(i.path[0] ?? "");
      if (k && !fieldErrors[k]) fieldErrors[k] = i.message;
    }
    const first = parsed.error.issues[0];
    const missingKey = first && first.code === "invalid_type" ? t.params[String(first.path[0])]?.label : null;
    return { ok: false, message: missingKey ? `${missingKey} : information obligatoire.` : first?.message ?? "Informations invalides.", fieldErrors };
  }
  const res = await resolveArgs(ctx, t, parsed.data as Args);
  if (!res.ok) return { ok: false, message: res.error };
  const warning = t.check ? await t.check(ctx, res.args) : null;
  if (warning) return { ok: false, message: warning };
  let out: Awaited<ReturnType<WriteTool["run"]>>;
  try {
    out = await t.run(ctx, res.args);
  } catch (e) {
    console.error("[boost] exécution en échec", e);
    out = { ok: false, message: "Une erreur inattendue est survenue. Réessayez dans un instant." };
  }
  await audit(ctx, `boost.${t.name}`, out.target ?? null, out.ok ? "ok" : "erreur", { canal: channel, resume: t.summary(res.args, res.labels), message: out.message });
  return { ok: out.ok, message: out.message, href: out.href, conflict: out.conflict, fieldErrors: out.fieldErrors };
}

/* ---------- Conversation ---------- */

function stepLabel(name: string, args: unknown): string {
  const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
  const q = typeof a.texte === "string" && a.texte ? ` « ${a.texte.slice(0, 40)} »` : "";
  switch (name) {
    case "rechercher": return `Recherche dans les ${String(a.type ?? "données")}${q}`;
    case "fiche_apprenant": return `Lecture de la fiche de ${String(a.apprenant ?? "l'apprenant").slice(0, 40)}`;
    case "lister_alertes": return "Analyse des points d'attention";
    case "statistiques": return "Lecture du tableau de bord";
    case "ouvrir_page": return "Préparation du lien";
    case "consulter_reglementation": return `Consultation de la fiche « ${String(a.theme ?? "réglementation").replace(/_/g, " ")} »`;
    case PROPOSE_TOOL: return `Préparation : ${WRITE_TOOL_BY_NAME.get(String(a.action ?? ""))?.title.toLowerCase() ?? "action"}`;
    default: return "Recherche";
  }
}

async function systemPrompt(ctx: OrgContext, tools: { read: ReadTool[]; write: WriteTool[] }, channel: Channel): Promise<string> {
  const modules = ctx.tenant.modules ?? [];
  const staff = isStaff(ctx.role);
  let context = "";
  if (staff) {
    const d = await loadDashboardData(ctx);
    const keys = navKeys(ctx);
    const visible = modules.filter((m) => !["facturation", "contrats", "qualiopi"].includes(m) || keys.has(m as NavIcon));
    context = JSON.stringify({ espace: { nom: ctx.org.name, type: ctx.tenant.type, ville: ctx.tenant.city, statut: ctx.tenant.status, modules }, chiffres_cles: boostFacts(d, visible) });
  }
  const writeList = tools.write.map((t) => `${t.name} (${t.title.toLowerCase()})`).join(", ");
  const denied = WRITE_TOOLS.filter((t) => !tools.write.includes(t)).map((t) => t.title.toLowerCase());
  return `Tu assistes ${ctx.user.name} (${roleLabel(ctx.role)}) de l'espace « ${ctx.org.name} ». ${boostAudience({ orgType: ctx.tenant.type, role: ctx.role, roleLabel: roleLabel(ctx.role) })}
Nous sommes le ${dateLongue(new Date())} (heure de La Réunion, UTC+4). Tu ne travailles QUE sur les données de cet espace.
${context ? `Données clés de l'espace : ${context}` : ""}

## Outils
${tools.read.length ? `- Outils de lecture (${tools.read.map((t) => t.name).join(", ")}) : utilise-les dès qu'une question porte sur des personnes, des dossiers ou des chiffres de l'espace, au lieu de supposer. N'affiche pas les identifiants techniques à l'utilisateur.` : "- Tu n'as accès à aucune donnée de gestion de l'espace : réponds avec ton expertise et le contexte fourni."}
${tools.write.length ? `- Outils d'action disponibles pour cet utilisateur : ${writeList}. Ils n'exécutent RIEN : ils affichent une carte avec « Confirmer », « Modifier » et « Annuler ». Après l'appel, réponds en une ou deux phrases sur le modèle « J'ai préparé la carte : <résumé>. Vérifiez-la puis cliquez sur Confirmer. » N'écris JAMAIS « créé », « enregistré », « envoyé » ou « planifié » : rien n'est fait avant le clic.
- Ne remplis que les champs donnés par l'utilisateur ou lus dans les données de l'espace : ne choisis pas toi-même un OPCO, un SIRET, une adresse ou un montant.
- Avant de créer une entreprise ou un apprenant, vérifie avec « rechercher » qu'il n'existe pas déjà. Pour une référence (entreprise, formation, promotion, apprenant), utilise le nom exact ou l'identifiant trouvé.
- Dès que les champs obligatoires (marqués *) sont connus, appelle l'outil tout de suite : ne demande PAS les champs facultatifs (SIRET, e-mail, OPCO…), l'utilisateur pourra les ajouter avec « Modifier ». Si un champ obligatoire manque (ex. l'e-mail d'un apprenant), demande-le ou appelle l'outil : la carte s'ouvrira pour le compléter. Ne devine jamais une adresse e-mail, un SIRET ou une date.
- Une seule carte par action demandée. Pour plusieurs éléments, une carte par élément.` : `- Aucun outil d'action n'est disponible pour cet utilisateur (${staff ? (canWrite(ctx) ? "rôle sans accès aux écrans concernés" : "espace en lecture seule ou suspendu") : "rôle hors équipe du centre"}).`}
${denied.length ? `- Actions INTERDITES pour cet utilisateur (rôle, modules ou état de l'espace) : ${denied.join(", ")}. Si on te les demande, ne prépare aucune carte, pas même une action voisine : refuse en une phrase.
` : ""}- Si l'utilisateur demande une action qu'aucun de tes outils ne permet, dis clairement que Boost ne peut pas la faire pour son rôle ou dans cet espace, sans rien simuler, et indique à qui s'adresser ou quel écran utiliser si son rôle y a accès.

## Forme
Réponds en français, avec des puces courtes et du **gras** pour les chiffres clés. Pas de tableau Markdown, pas d'émoji. ${channel === "mobile" ? "Réponses brèves, adaptées à un écran de téléphone ; vouvoie l'utilisateur." : "Termine, si c'est utile, par une à trois actions concrètes dans trame."}
N'écris jamais le nom technique d'un outil ni ses paramètres : décris l'action en mots simples (« Je peux préparer le courrier de rupture : voulez-vous ? ») ou appelle directement l'outil.
Ne propose jamais d'envoyer un message sans relecture humaine.`;
}

export type RunOptions = { channel: Channel; signal?: AbortSignal; feature?: string; /** Contexte supplémentaire (ex. parcours de l'apprenant sur mobile). */ extraSystem?: string };

/**
 * Conversation outillée. Diffuse des événements pour l'interface : texte, étapes,
 * propositions d'action et liens. Les propositions ne sont jamais exécutées ici.
 */
export async function* runBoost(ctx: OrgContext, messages: AgentMessage[], opts: RunOptions): AsyncGenerator<BoostStreamEvent> {
  const tools = availableTools(ctx);
  const defs: AgentToolDef[] = [
    ...tools.read.map((t) => ({ name: t.name, description: t.description, parameters: t.parameters })),
    ...(tools.write.length ? [proposeToolDef(tools.write)] : []),
  ];
  const proposed = new Set<string>();
  const system = `${await systemPrompt(ctx, tools, opts.channel)}${opts.extraSystem ? `

## Contexte de l'utilisateur
${opts.extraSystem}` : ""}`;

  const execute = async (name: string, args: unknown) => {
    const read = READ_TOOL_BY_NAME.get(name);
    if (read && tools.read.includes(read)) {
      const r = await read.run(ctx, (args ?? {}) as Record<string, unknown>);
      return { content: r.content, emit: (r.links ?? []).map((l: BoostLink) => ({ t: "link", l }) as BoostStreamEvent) };
    }
    const a = (args && typeof args === "object" ? args : {}) as Record<string, unknown>;
    const write = name === PROPOSE_TOOL ? WRITE_TOOL_BY_NAME.get(String(a.action ?? "")) : WRITE_TOOL_BY_NAME.get(name);
    if (write && tools.write.includes(write)) {
      // Champs attendus dans « champs » ; tolère des champs passés à plat.
      const { action: _action, champs, ...flat } = a;
      const fields = { ...flat, ...(champs && typeof champs === "object" ? (champs as Record<string, unknown>) : {}) };
      const p = await proposeAction(ctx, write, fields);
      if (!p.ok) return { content: { erreur: p.error, candidats: p.candidates, consigne: "Aucune carte n'a été affichée. Corrige la référence (outil « rechercher ») ou demande la précision à l'utilisateur." } };
      const key = `${write.name}:${JSON.stringify(p.proposal.args)}`;
      if (proposed.has(key)) return { content: { statut: "deja_proposee", consigne: "Cette carte est déjà affichée : ne la propose pas une seconde fois." } };
      proposed.add(key);
      return {
        content: {
          statut: "carte_affichee", action: write.title, resume: p.proposal.summary,
          champs_manquants: p.proposal.missing, valeurs_refusees: p.invalid.length ? p.invalid : undefined, alerte: p.warning ?? undefined,
          consigne: "Rien n'est exécuté tant que l'utilisateur n'a pas cliqué sur « Confirmer ». Ne dis pas que c'est fait. S'il manque des champs, demande-les ou invite à compléter la carte.",
        },
        emit: [{ t: "proposal", p: p.proposal } as BoostStreamEvent],
      };
    }
    return { content: { erreur: "Cet outil n'est pas disponible pour votre rôle ou dans cet espace. N'exécute rien et explique-le à l'utilisateur." } };
  };

  for await (const ev of boostChat(
    { organizationId: ctx.org.id, userId: ctx.user.id, feature: opts.feature ?? (opts.channel === "mobile" ? "mobile.boost.chat" : "boost.assistant") },
    { system, messages, tools: defs, execute, signal: opts.signal },
  )) {
    if (ev.type === "text") yield { t: "text", d: ev.delta };
    else if (ev.type === "tool") yield { t: "step", label: stepLabel(ev.name, ev.args) };
    else if (ev.type === "data") yield ev.data as BoostStreamEvent;
  }
  yield { t: "done" };
}

/** Variante non diffusée (API mobile) : texte complet, propositions et liens. */
export async function collectBoost(ctx: OrgContext, messages: AgentMessage[], opts: RunOptions) {
  let answer = "";
  const proposals: BoostProposal[] = [];
  const links: BoostLink[] = [];
  for await (const ev of runBoost(ctx, messages, opts)) {
    if (ev.t === "text") answer += ev.d;
    else if (ev.t === "proposal") proposals.push(ev.p);
    else if (ev.t === "link") links.push(ev.l);
  }
  return { answer: answer.trim(), proposals, links };
}
