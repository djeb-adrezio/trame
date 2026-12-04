import "server-only";
import { DOMAINES, FIL_STEPS, NIVEAUX, OPCOS } from "@trame/core";
import { z } from "zod";
import {
  quickCreateCompany, quickCreateFormation, quickCreateLearner, quickCreateSession, quickCreateTemplate, quickCreateTutor,
} from "@/app/app/_components/creatable-actions";
import { moveCard } from "@/app/app/(gestion)/fil/actions";
import { saveOffer } from "@/app/app/(gestion)/entreprises/actions";
import { sendThreadMessage } from "@/app/app/(gestion)/messagerie/actions";
import { createApplication } from "@/app/app/(gestion)/recrutement/actions";
import { saveCourse } from "@/app/app/(pedago)/planning/actions";
import type { NavIcon } from "@/lib/app/nav";
import type { ActionResult } from "@/lib/app/result";
import type { BoostActionResult, BoostFieldType } from "@/lib/api/types";
import { DOC_KINDS } from "@/lib/pedago/templates";
import type { OrgContext } from "@/lib/session";
import { resolveRef, resolveTrainer, type RefKind } from "./resolve";

/**
 * Outils d'ÉCRITURE de Boost. Le modèle ne fait que PROPOSER : la carte d'action est
 * affichée à l'utilisateur, et l'exécution n'a lieu qu'à sa confirmation (route dédiée).
 * Chaque exécution passe par la Server Action existante (mêmes validations, même
 * contrôle de session, de rôle, de module et d'espace que l'interface).
 */

export type Param = {
  label: string;
  /** Description pour le modèle. */
  doc: string;
  type?: BoostFieldType;
  options?: readonly { value: string; label: string }[];
  max?: number;
  pattern?: RegExp;
  patternMessage?: string;
  /** Référence vers un élément de l'espace (id ou nom accepté). */
  ref?: RefKind;
  /** Valeur par défaut si le modèle ne la donne pas. */
  default?: string;
};

export type Args = Record<string, string>;
type Labels = Record<string, string>;
type RunResult = BoostActionResult & { target?: string };

export type WriteTool = {
  name: string;
  title: string;
  confirmLabel: string;
  description: string;
  /** Écran dont l'accès est requis (mêmes règles que le menu). */
  nav: NavIcon;
  /** Module à activer en plus (s'il n'est pas déjà porté par l'écran). */
  module?: string;
  params: Record<string, Param>;
  required: string[];
  formHref: string;
  summary: (a: Args, l: Labels) => string;
  /** Contrôle supplémentaire avant proposition (doublon, cohérence…). */
  check?: (ctx: OrgContext, a: Args) => Promise<string | null>;
  run: (ctx: OrgContext, a: Args) => Promise<RunResult>;
};

const YMD = /^\d{4}-\d{2}-\d{2}$/;
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const opts = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));
const FIL_OPTIONS = FIL_STEPS.map((s) => ({ value: s.key, label: s.label }));
const KIND_OPTIONS = [{ value: "apprentissage", label: "Apprentissage" }, { value: "continue", label: "Formation continue" }, { value: "les_deux", label: "Mixte" }];
const LEVEL_OPTIONS = Object.entries(NIVEAUX).map(([k, v]) => ({ value: k, label: v }));
const MODE_OPTIONS = [{ value: "presentiel", label: "Présentiel" }, { value: "distanciel", label: "Distanciel" }, { value: "entreprise", label: "En entreprise" }];
const CHANNEL_OPTIONS = [{ value: "app", label: "Messagerie de l'application" }, { value: "email", label: "E-mail" }];
const DEST_OPTIONS = [{ value: "apprenant", label: "Apprenant" }, { value: "tuteur", label: "Tuteur / maître d'apprentissage" }, { value: "entreprise", label: "Entreprise" }];
const TEMPLATE_KINDS = DOC_KINDS.filter((k) => !["pv", "releve", "cerfa", "justificatif"].includes(k.key)).map((k) => ({ value: k.key, label: k.label }));

function fd(values: Record<string, string | null | undefined>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) if (v !== undefined && v !== null && v !== "") f.set(k, v);
  return f;
}

function fromAction(r: ActionResult<unknown>, fallbackHref: string): RunResult {
  if (!r.ok) return { ok: false, message: r.error, fieldErrors: r.fieldErrors };
  const data = r.data as { id?: string; href?: string } | undefined;
  return { ok: true, message: r.message ?? "C'est fait.", href: data?.href ?? r.redirect ?? fallbackHref, target: data?.id ?? r.redirect?.split("/").pop() };
}

const e = (v: string | undefined) => (v ? ` · ${v}` : "");

export const WRITE_TOOLS: WriteTool[] = [
  {
    name: "creer_entreprise",
    title: "Créer une entreprise",
    confirmLabel: "Créer l'entreprise",
    description: "Propose de créer une entreprise partenaire (employeur, client). N'exécute rien : affiche une carte de confirmation. Vérifie d'abord avec « rechercher » qu'elle n'existe pas déjà.",
    nav: "entreprises",
    params: {
      nom: { label: "Raison sociale", doc: "Nom de l'entreprise", max: 120 },
      commune: { label: "Commune", doc: "Commune (ex. Saint-Denis)", max: 80 },
      opco: { label: "OPCO", doc: "OPCO de l'entreprise, parmi la liste", type: "select", options: opts(OPCOS) },
      siret: { label: "SIRET", doc: "SIRET à 14 chiffres", pattern: /^\d{14}$/, patternMessage: "Le SIRET doit comporter 14 chiffres." },
      email: { label: "E-mail", doc: "Adresse e-mail de contact", type: "email", max: 160 },
    },
    required: ["nom"],
    formHref: "/app/entreprises",
    summary: (a) => `${a.nom ?? "Nouvelle entreprise"}${e(a.commune)}${e(a.opco)}`,
    run: async (_ctx, a) => fromAction(await quickCreateCompany(fd({ name: a.nom, city: a.commune, opco: a.opco, siret: a.siret?.replace(/\s/g, ""), email: a.email })), "/app/entreprises"),
  },
  {
    name: "creer_maitre_apprentissage",
    title: "Ajouter un maître d'apprentissage",
    confirmLabel: "Ajouter le tuteur",
    description: "Propose d'ajouter un maître d'apprentissage ou tuteur à une entreprise existante (donner le nom exact ou l'identifiant de l'entreprise). N'exécute rien : affiche une carte de confirmation.",
    nav: "entreprises",
    params: {
      entreprise: { label: "Entreprise", doc: "Identifiant ou nom exact de l'entreprise", ref: "entreprise", type: "select" },
      prenom: { label: "Prénom", doc: "Prénom", max: 80 },
      nom: { label: "Nom", doc: "Nom de famille", max: 80 },
      email: { label: "E-mail", doc: "Adresse e-mail", type: "email", max: 160 },
      telephone: { label: "Téléphone", doc: "Téléphone", type: "tel", max: 30 },
      fonction: { label: "Fonction", doc: "Fonction dans l'entreprise", max: 120 },
    },
    required: ["entreprise", "prenom", "nom"],
    formHref: "/app/tuteurs",
    summary: (a, l) => `${[a.prenom, a.nom].filter(Boolean).join(" ")} chez ${l.entreprise ?? "?"}${e(a.fonction)}`,
    run: async (_ctx, a) => fromAction(await quickCreateTutor(fd({ companyId: a.entreprise, firstName: a.prenom, lastName: a.nom, email: a.email, phone: a.telephone, jobTitle: a.fonction })), "/app/tuteurs"),
  },
  {
    name: "creer_formation",
    title: "Créer une formation",
    confirmLabel: "Créer la formation",
    description: "Propose de créer une formation du catalogue (créée en brouillon, non publiée). N'exécute rien : affiche une carte de confirmation.",
    nav: "catalogue",
    params: {
      intitule: { label: "Intitulé", doc: "Intitulé de la formation", max: 160 },
      domaine: { label: "Domaine", doc: "Domaine, parmi la liste", type: "select", options: opts(DOMAINES) },
      type: { label: "Type", doc: "apprentissage, continue ou les_deux", type: "select", options: KIND_OPTIONS, default: "apprentissage" },
      niveau: { label: "Niveau", doc: "Niveau de qualification de 3 à 7 (vide si aucun)", type: "select", options: LEVEL_OPTIONS },
    },
    required: ["intitule", "domaine"],
    formHref: "/app/catalogue",
    summary: (a) => `${a.intitule ?? "Nouvelle formation"}${e(a.domaine)}${a.niveau ? ` · niveau ${a.niveau}` : ""}`,
    run: async (_ctx, a) => fromAction(await quickCreateFormation(fd({ title: a.intitule, domain: a.domaine, kind: a.type, level: a.niveau })), "/app/catalogue"),
  },
  {
    name: "creer_promotion",
    title: "Créer une promotion / session",
    confirmLabel: "Créer la session",
    description: "Propose de créer une promotion (CFA) ou session (OF) d'une formation existante, avec dates de début et de fin (AAAA-MM-JJ). N'exécute rien : affiche une carte de confirmation.",
    nav: "promotions",
    module: "catalogue",
    params: {
      formation: { label: "Formation", doc: "Identifiant ou intitulé exact de la formation", ref: "formation", type: "select" },
      nom: { label: "Nom", doc: "Nom de la promotion, ex. « BTS MCO 2027-2029 »", max: 160 },
      debut: { label: "Début", doc: "Date de début AAAA-MM-JJ", type: "date", pattern: YMD, patternMessage: "Date de début invalide." },
      fin: { label: "Fin", doc: "Date de fin AAAA-MM-JJ", type: "date", pattern: YMD, patternMessage: "Date de fin invalide." },
      capacite: { label: "Capacité", doc: "Nombre de places (1 à 500)", type: "number", pattern: /^\d{1,3}$/, default: "20" },
      site: { label: "Site", doc: "Identifiant ou nom du site (facultatif)", ref: "site", type: "select" },
    },
    required: ["formation", "nom", "debut", "fin"],
    formHref: "/app/promotions",
    summary: (a, l) => `${a.nom ?? "Nouvelle session"} · ${l.formation ?? "?"}${a.debut ? ` · du ${a.debut} au ${a.fin ?? "?"}` : ""}`,
    run: async (_ctx, a) => fromAction(await quickCreateSession(fd({ formationId: a.formation, name: a.nom, startDate: a.debut, endDate: a.fin, capacity: a.capacite, siteId: a.site })), "/app/promotions"),
  },
  {
    name: "creer_candidature",
    title: "Créer une candidature",
    confirmLabel: "Créer la candidature",
    description: "Propose d'enregistrer une candidature pour une formation (crée ou réutilise la fiche apprenant, étape Candidature du Fil). E-mail obligatoire. N'exécute rien : affiche une carte de confirmation.",
    nav: "recrutement",
    params: {
      prenom: { label: "Prénom", doc: "Prénom", max: 80 },
      nom: { label: "Nom", doc: "Nom", max: 80 },
      email: { label: "E-mail", doc: "Adresse e-mail (obligatoire)", type: "email", max: 160 },
      telephone: { label: "Téléphone", doc: "Téléphone", type: "tel", max: 30 },
      commune: { label: "Commune", doc: "Commune", max: 80 },
      formation: { label: "Formation", doc: "Identifiant ou intitulé de la formation visée", ref: "formation", type: "select" },
      session: { label: "Session", doc: "Identifiant ou nom de la promotion (facultatif)", ref: "session", type: "select" },
    },
    required: ["prenom", "nom", "email", "formation"],
    formHref: "/app/recrutement",
    summary: (a, l) => `${[a.prenom, a.nom].filter(Boolean).join(" ")} → ${l.formation ?? "?"}${e(a.email)}`,
    run: async (_ctx, a) => fromAction(await createApplication(null, fd({ firstName: a.prenom, lastName: a.nom, email: a.email?.toLowerCase(), phone: a.telephone, city: a.commune, formationId: a.formation, sessionId: a.session })), "/app/recrutement"),
  },
  {
    name: "creer_apprenant",
    title: "Créer une fiche apprenant",
    confirmLabel: "Créer la fiche",
    description: "Propose de créer une fiche apprenant (une seule fiche suit la personne sur tout le Fil). E-mail obligatoire. Vérifie d'abord avec « rechercher » qu'elle n'existe pas. N'exécute rien : affiche une carte de confirmation.",
    nav: "apprenants",
    params: {
      prenom: { label: "Prénom", doc: "Prénom", max: 80 },
      nom: { label: "Nom", doc: "Nom", max: 80 },
      email: { label: "E-mail", doc: "Adresse e-mail (obligatoire)", type: "email", max: 160 },
      telephone: { label: "Téléphone", doc: "Téléphone", type: "tel", max: 30 },
      etape: { label: "Étape du Fil", doc: "Étape de départ (clé)", type: "select", options: FIL_OPTIONS, default: "preinscription" },
      formation: { label: "Formation", doc: "Identifiant ou intitulé de la formation (facultatif)", ref: "formation", type: "select" },
      session: { label: "Session", doc: "Identifiant ou nom de la promotion (facultatif)", ref: "session", type: "select" },
    },
    required: ["prenom", "nom", "email"],
    formHref: "/app/apprenants",
    summary: (a, l) => `${[a.prenom, a.nom].filter(Boolean).join(" ")}${e(a.email)}${l.formation ? ` · ${l.formation}` : ""}`,
    run: async (_ctx, a) => fromAction(await quickCreateLearner(fd({ firstName: a.prenom, lastName: a.nom, email: a.email?.toLowerCase(), phone: a.telephone, filStep: a.etape, formationId: a.formation, sessionId: a.session })), "/app/apprenants"),
  },
  {
    name: "planifier_cours",
    title: "Planifier un cours",
    confirmLabel: "Planifier",
    description: "Propose de planifier un cours pour une promotion/session : date AAAA-MM-JJ, heures HH:MM (heure de La Réunion), modalité, salle et formateur facultatifs, répétition hebdomadaire facultative. Les conflits de salle ou de formateur sont vérifiés à la confirmation. N'exécute rien : affiche une carte de confirmation.",
    nav: "planning",
    params: {
      session: { label: "Promotion / session", doc: "Identifiant ou nom de la promotion", ref: "session", type: "select" },
      intitule: { label: "Intitulé", doc: "Intitulé du cours", max: 160 },
      date: { label: "Date", doc: "Date AAAA-MM-JJ", type: "date", pattern: YMD, patternMessage: "Date invalide." },
      debut: { label: "Début", doc: "Heure de début HH:MM", type: "time", pattern: HHMM, patternMessage: "Heure de début invalide." },
      fin: { label: "Fin", doc: "Heure de fin HH:MM", type: "time", pattern: HHMM, patternMessage: "Heure de fin invalide." },
      modalite: { label: "Modalité", doc: "presentiel, distanciel ou entreprise", type: "select", options: MODE_OPTIONS, default: "presentiel" },
      salle: { label: "Salle", doc: "Identifiant ou nom de la salle (facultatif)", ref: "salle", type: "select" },
      formateur: { label: "Formateur", doc: "Nom du formateur (membre de l'équipe ou intervenant extérieur), facultatif", max: 80 },
      module: { label: "Module", doc: "Module ou bloc de compétences (facultatif)", max: 120 },
      repetition: { label: "Répéter (semaines)", doc: "Nombre de répétitions hebdomadaires supplémentaires, 0 à 30", type: "number", pattern: /^\d{1,2}$/, default: "0" },
    },
    required: ["session", "intitule", "date", "debut", "fin"],
    formHref: "/app/planning",
    summary: (a, l) => `${a.intitule ?? "Cours"} · ${l.session ?? "?"} · ${a.date ?? "?"} ${a.debut ?? ""}–${a.fin ?? ""}${l.salle ? ` · ${l.salle}` : ""}`,
    check: async (_ctx, a) => (a.debut && a.fin && a.fin <= a.debut ? "L'heure de fin doit être après l'heure de début." : null),
    run: async (ctx, a) => {
      const t = await resolveTrainer(ctx, a.formateur);
      const r = await saveCourse(null, fd({
        sessionId: a.session, title: a.intitule, date: a.date, start: a.debut, end: a.fin, mode: a.modalite || "presentiel", roomId: a.salle,
        trainer: t.trainer, trainerName: t.trainerName, module: a.module, repeat: a.repetition, forcer: a.forcer === "true" ? "1" : undefined,
      }));
      if (!r) return { ok: false, message: "Le cours n'a pas pu être planifié." };
      return { ok: r.ok, message: r.message, conflict: r.conflict, href: `/app/planning${a.date ? `?date=${a.date}` : ""}` };
    },
  },
  {
    name: "envoyer_message",
    title: "Envoyer un message",
    confirmLabel: "Envoyer",
    description: "Propose d'envoyer un message (messagerie de l'application ou e-mail) à un apprenant, un tuteur ou une entreprise de l'espace. Rédige un texte complet et poli (vouvoiement). N'exécute rien : l'utilisateur relit et confirme l'envoi.",
    nav: "messagerie",
    params: {
      destinataire_type: { label: "Type de destinataire", doc: "apprenant, tuteur ou entreprise", type: "select", options: DEST_OPTIONS, default: "apprenant" },
      destinataire: { label: "Destinataire", doc: "Identifiant ou nom du destinataire" },
      canal: { label: "Canal", doc: "app (messagerie) ou email", type: "select", options: CHANNEL_OPTIONS, default: "app" },
      objet: { label: "Objet", doc: "Objet (surtout pour un e-mail)", max: 160 },
      texte: { label: "Message", doc: "Corps du message", type: "textarea", max: 5000 },
    },
    required: ["destinataire_type", "destinataire", "texte"],
    formHref: "/app/messagerie",
    summary: (a, l) => `À ${l.destinataire ?? a.destinataire ?? "?"} par ${a.canal === "email" ? "e-mail" : "la messagerie"}`,
    run: async (_ctx, a) => {
      const r = await sendThreadMessage(a.destinataire!, null, fd({ body: a.texte, channel: a.canal || "app", subject: a.objet }));
      return fromAction(r, `/app/messagerie?fil=${encodeURIComponent(a.destinataire!)}`);
    },
  },
  {
    name: "creer_offre",
    title: "Créer une offre d'alternance",
    confirmLabel: "Publier l'offre",
    description: "Propose de créer une offre d'alternance pour une entreprise existante (formation visée facultative). N'exécute rien : affiche une carte de confirmation.",
    nav: "offres",
    params: {
      entreprise: { label: "Entreprise", doc: "Identifiant ou nom exact de l'entreprise", ref: "entreprise", type: "select" },
      intitule: { label: "Intitulé", doc: "Intitulé du poste", max: 140 },
      commune: { label: "Commune", doc: "Commune (par défaut celle de l'entreprise)", max: 80 },
      debut: { label: "Début", doc: "Date de début souhaitée AAAA-MM-JJ", type: "date", pattern: YMD, patternMessage: "Date de début invalide." },
      formation: { label: "Formation visée", doc: "Identifiant ou intitulé de la formation (facultatif)", ref: "formation", type: "select" },
      description: { label: "Description", doc: "Missions, profil recherché", type: "textarea", max: 4000 },
    },
    required: ["entreprise", "intitule"],
    formHref: "/app/offres",
    summary: (a, l) => `${a.intitule ?? "Offre"} chez ${l.entreprise ?? "?"}${l.formation ? ` · ${l.formation}` : ""}`,
    run: async (_ctx, a) => fromAction(await saveOffer(null, fd({ companyId: a.entreprise, title: a.intitule, city: a.commune, startDate: a.debut, description: a.description, formationId: a.formation, status: "ouverte" })), "/app/offres"),
  },
  {
    name: "changer_etape_fil",
    title: "Changer l'étape du Fil",
    confirmLabel: "Déplacer",
    description: "Propose de déplacer un apprenant vers une autre étape du Fil (parcours). N'exécute rien : affiche une carte de confirmation.",
    nav: "fil",
    params: {
      apprenant: { label: "Apprenant", doc: "Identifiant, nom ou e-mail de l'apprenant", ref: "apprenant" },
      etape: { label: "Nouvelle étape", doc: "Clé de l'étape cible", type: "select", options: FIL_OPTIONS },
    },
    required: ["apprenant", "etape"],
    formHref: "/app/fil",
    summary: (a, l) => `${l.apprenant ?? "?"} → ${FIL_STEPS.find((s) => s.key === a.etape)?.label ?? "?"}`,
    run: async (_ctx, a) => {
      const r = await moveCard(a.apprenant!, a.etape!);
      return fromAction(r, `/app/apprenants/${a.apprenant}`);
    },
  },
  {
    name: "rediger_document",
    title: "Enregistrer un brouillon de document",
    confirmLabel: "Enregistrer le brouillon",
    description: "Propose d'enregistrer un document ou courrier rédigé par toi comme modèle brouillon dans Documents › Modèles (convocation, attestation, convention, règlement, programme, livret…). Variables autorisées dans le texte : {{prenom}}, {{nom}}, {{nom_complet}}, {{formation}}, {{session}}, {{date_debut}}, {{date_fin}}, {{entreprise}}, {{centre}}, {{ville}}, {{date}}, {{heure}}, {{aujourdhui}}, {{signataire}}. Aucune autre accolade. N'exécute rien : affiche une carte de confirmation.",
    nav: "documents",
    params: {
      type: { label: "Type de document", doc: "Type parmi la liste", type: "select", options: TEMPLATE_KINDS, default: "convocation" },
      titre: { label: "Nom du modèle", doc: "Nom court du document", max: 120 },
      texte: { label: "Texte", doc: "Texte complet du document (20 caractères au moins)", type: "textarea", max: 20000 },
    },
    required: ["type", "titre", "texte"],
    formHref: "/app/documents?vue=modeles",
    summary: (a) => `${a.titre ?? "Document"} (${TEMPLATE_KINDS.find((k) => k.value === a.type)?.label ?? a.type ?? "?"})`,
    run: async (_ctx, a) => fromAction(await quickCreateTemplate(fd({ kind: a.type, name: a.titre, body: a.texte })), "/app/documents?vue=modeles"),
  },
];

export const WRITE_TOOL_BY_NAME = new Map(WRITE_TOOLS.map((t) => [t.name, t]));

/**
 * Outil unique « proposer_action » présenté au modèle : une seule définition compacte
 * pour toutes les actions autorisées (les quotas de jetons par minute de Groq imposent
 * des prompts courts). Chaque action garde sa validation zod côté serveur.
 */
export const PROPOSE_TOOL = "proposer_action";

export function proposeToolDef(tools: WriteTool[]): { name: string; description: string; parameters: Record<string, unknown> } {
  const lines = tools.map((t) => {
    const fields = Object.entries(t.params).map(([k, p]) => {
      const req = t.required.includes(k) ? "*" : "";
      const values = p.options && !p.ref && p.options.length <= 12 ? `=${p.options.map((o) => o.value).join("|")}` : "";
      return `${k}${req}${values}`;
    });
    return `- ${t.name} (${t.title.toLowerCase()}) : ${fields.join(", ")}`;
  });
  return {
    name: PROPOSE_TOOL,
    description: `Propose une action à l'utilisateur : affiche une carte « Confirmer / Modifier / Annuler ». N'EXÉCUTE RIEN. Champs obligatoires marqués * (les autres sont facultatifs : ne les réclame pas), dates AAAA-MM-JJ, heures HH:MM, références (entreprise, formation, session, salle, site, apprenant, destinataire) par nom exact ou identifiant.
${lines.join("\n")}
Pour envoyer_message, rédige un texte complet et poli (vouvoiement). Pour rediger_document, variables autorisées : {{prenom}} {{nom}} {{nom_complet}} {{formation}} {{session}} {{date_debut}} {{date_fin}} {{entreprise}} {{centre}} {{ville}} {{date}} {{heure}} {{aujourdhui}} {{signataire}}.`,
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", enum: tools.map((t) => t.name) },
        champs: { type: "object", description: "Valeurs des champs de l'action (chaînes)", additionalProperties: { type: "string" } },
      },
      required: ["action", "champs"],
    },
  };
}

/** Schéma JSON des arguments présenté au modèle. */
export function writeToolSchema(t: WriteTool): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  for (const [k, p] of Object.entries(t.params)) {
    const desc = p.options && !p.ref ? `${p.doc}. Valeurs : ${p.options.map((o) => o.value).join(", ")}` : p.doc;
    properties[k] = p.options && !p.ref ? { type: "string", enum: p.options.map((o) => o.value), description: desc } : { type: "string", description: desc };
  }
  return { type: "object", properties, required: t.required };
}

/** Arguments du modèle ou du formulaire → chaînes nettoyées (valeurs vides retirées, clés inconnues ignorées). */
export function cleanArgs(t: WriteTool, raw: unknown): Args {
  const out: Args = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(k in t.params) && !(k === "forcer" && t.name === "planifier_cours")) continue;
    if (v === null || v === undefined) continue;
    const s = typeof v === "string" ? v.trim() : typeof v === "number" || typeof v === "boolean" ? String(v) : "";
    if (s) out[k] = s;
  }
  for (const [k, p] of Object.entries(t.params)) if (!out[k] && p.default) out[k] = p.default;
  return out;
}

/** Schéma zod des arguments (validation stricte avant toute exécution). */
export function zodFor(t: WriteTool, partial = false) {
  const shape: Record<string, z.ZodType> = {};
  for (const [k, p] of Object.entries(t.params)) {
    let s = z.string().trim().min(1, `${p.label} : valeur vide.`).max(p.max ?? 200, `${p.label} : texte trop long.`);
    if (p.type === "email") s = s.email(`${p.label} : adresse invalide.`);
    if (p.pattern) s = s.regex(p.pattern, p.patternMessage ?? `${p.label} : format invalide.`);
    if (p.options && !p.ref) {
      const values = p.options.map((o) => o.value);
      s = s.refine((v) => values.includes(v), `${p.label} : valeur non autorisée.`) as unknown as typeof s;
    }
    shape[k] = partial || !t.required.includes(k) ? s.optional() : s;
  }
  if (t.name === "planifier_cours") shape.forcer = z.enum(["true", "false"]).optional();
  return z.object(shape).strict();
}

/** Résout les références (nom → identifiant) ; renvoie les libellés ou une erreur pour le modèle. */
export async function resolveArgs(ctx: OrgContext, t: WriteTool, a: Args): Promise<{ ok: true; args: Args; labels: Labels } | { ok: false; error: string; candidates?: unknown }> {
  const args = { ...a };
  const labels: Labels = {};
  for (const [k, p] of Object.entries(t.params)) {
    if (!p.ref || !args[k]) continue;
    const r = await resolveRef(ctx, p.ref, args[k]);
    if (!r.ok) return { ok: false, error: `${p.label} : ${r.error}`, candidates: r.candidates };
    args[k] = r.ref.id;
    labels[k] = r.ref.label;
  }
  if (t.name === "envoyer_message" && args.destinataire) {
    const kind = args.destinataire_type === "tuteur" ? "tuteur" : args.destinataire_type === "entreprise" ? "entreprise" : "apprenant";
    const prefix = kind === "tuteur" ? "tutor" : kind === "entreprise" ? "company" : "learner";
    const raw = args.destinataire.replace(/^(learner|tutor|company):/, "");
    const r = await resolveRef(ctx, kind, raw);
    if (!r.ok) return { ok: false, error: `Destinataire : ${r.error}`, candidates: r.candidates };
    args.destinataire = `${prefix}:${r.ref.id}`;
    labels.destinataire = r.ref.label;
  }
  if (t.name === "planifier_cours" && args.formateur) labels.formateur = (await resolveTrainer(ctx, args.formateur)).label;
  return { ok: true, args, labels };
}
