/**
 * Boost — l'assistant IA de trame (Groq).
 * Sans GROQ_API_KEY, chaque fonction renvoie une réponse de repli
 * déterministe marquée `fallback: true` : l'interface reste utilisable.
 * Chaque appel réel est journalisé dans la table ai_usage (quota par espace).
 */
import { aiUsage, getDb } from "@trame/db";
import { env } from "@trame/env";
import Groq from "groq-sdk";
import { boostAgent, type AgentEvent, type AgentMessage, type AgentToolDef, type AgentToolResult } from "./agent";
import { BOOST_CORE, TRAME_VOCABULARY } from "./expertise";

export { boostAudience, BOOST_CORE, BOOST_EXPERTISE, BOOST_KNOWLEDGE, KNOWLEDGE_THEMES, TRAME_VOCABULARY } from "./expertise";
export type { AgentEvent, AgentMessage, AgentToolDef, AgentToolResult } from "./agent";

/** Modèles Groq disponibles (vérifiés le 4 décembre 2026 via /openai/v1/models). */
export const BOOST_MODEL = "openai/gpt-oss-120b";
export const BOOST_FAST_MODEL = "openai/gpt-oss-20b";
/** Les modèles gpt-oss raisonnent avant de répondre : effort bas et marge de jetons. */
const REASONING = { reasoning_effort: "low" as const };
const budget = (n: number) => Math.max(600, n * 2 + 400);

const SYSTEM = `Tu es Boost, l'assistant de trame, logiciel de gestion pour les CFA et organismes de formation à La Réunion.
Tu réponds toujours en français, de façon concise, concrète et professionnelle.
Tu es expert de la formation professionnelle : Code du travail (6e partie), apprentissage (CERFA FA13, NPEC, OPCO), Qualiopi (7 critères, 32 indicateurs), CPF et EDOF, France Compétences, handicap, spécificités de La Réunion.
Tu n'inventes jamais de chiffres : tu t'appuies uniquement sur les données fournies. Si une donnée manque, dis-le. Un montant, un taux ou une date réglementaire incertains sont signalés « à vérifier » avec la source officielle.`;

/** Bloc d'expertise complet (assistant conversationnel). */
const EXPERT = `${BOOST_CORE}\n\n${TRAME_VOCABULARY}`;

export type BoostContext = { organizationId?: string | null; userId?: string | null; feature: string };
export type BoostResult<T = string> = { ok: boolean; fallback: boolean; data: T; model?: string; latencyMs?: number; error?: string };

let client: Groq | null = null;
export function boostEnabled(): boolean {
  return !!env.GROQ_API_KEY;
}
function groq(): Groq {
  client ??= new Groq({ apiKey: env.GROQ_API_KEY });
  return client;
}

async function logUsage(ctx: BoostContext, model: string, tokensIn: number, tokensOut: number, latencyMs: number) {
  try {
    await getDb().insert(aiUsage).values({
      organizationId: ctx.organizationId ?? null, userId: ctx.userId ?? null, feature: ctx.feature, model, tokensIn, tokensOut, latencyMs,
    });
  } catch (e) {
    console.warn("[boost] journalisation impossible", (e as Error).message);
  }
}

/** Réponse texte libre. */
export async function boostText(ctx: BoostContext, prompt: string, opts: { system?: string; fast?: boolean; maxTokens?: number; fallback?: string; expert?: boolean } = {}): Promise<BoostResult<string>> {
  const fallback = opts.fallback ?? "Boost n'est pas encore activé sur cette installation (clé Groq manquante).";
  if (!boostEnabled()) return { ok: true, fallback: true, data: fallback };
  const model = opts.fast ? BOOST_FAST_MODEL : BOOST_MODEL;
  const t0 = Date.now();
  try {
    const res = await groq().chat.completions.create({
      model,
      temperature: 0.3,
      max_completion_tokens: budget(opts.maxTokens ?? 700),
      ...REASONING,
      messages: [
        { role: "system", content: [SYSTEM, opts.expert ? EXPERT : null, opts.system].filter(Boolean).join("\n\n") },
        { role: "user", content: prompt },
      ],
    });
    const latencyMs = Date.now() - t0;
    await logUsage(ctx, model, res.usage?.prompt_tokens ?? 0, res.usage?.completion_tokens ?? 0, latencyMs);
    return { ok: true, fallback: false, data: res.choices[0]?.message?.content?.trim() ?? "", model, latencyMs };
  } catch (e) {
    return { ok: false, fallback: true, data: fallback, error: (e as Error).message };
  }
}

/** Réponse JSON structurée (mode json_object). */
export async function boostJson<T>(ctx: BoostContext, prompt: string, fallback: T, opts: { system?: string; fast?: boolean; maxTokens?: number } = {}): Promise<BoostResult<T>> {
  if (!boostEnabled()) return { ok: true, fallback: true, data: fallback };
  const model = opts.fast ? BOOST_FAST_MODEL : BOOST_MODEL;
  const t0 = Date.now();
  try {
    const res = await groq().chat.completions.create({
      model,
      temperature: 0.2,
      max_completion_tokens: budget(opts.maxTokens ?? 900),
      ...REASONING,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: `${SYSTEM}\n\nRéponds uniquement avec un objet JSON valide.${opts.system ? `\n${opts.system}` : ""}` },
        { role: "user", content: prompt },
      ],
    });
    const latencyMs = Date.now() - t0;
    await logUsage(ctx, model, res.usage?.prompt_tokens ?? 0, res.usage?.completion_tokens ?? 0, latencyMs);
    const raw = res.choices[0]?.message?.content ?? "{}";
    return { ok: true, fallback: false, data: JSON.parse(raw) as T, model, latencyMs };
  } catch (e) {
    return { ok: false, fallback: true, data: fallback, error: (e as Error).message };
  }
}

/** Flux de texte (pour les réponses longues affichées au fil de l'eau). */
export async function boostStream(ctx: BoostContext, prompt: string, opts: { system?: string } = {}): Promise<ReadableStream<Uint8Array>> {
  const enc = new TextEncoder();
  if (!boostEnabled()) {
    return new ReadableStream({ start(c) { c.enqueue(enc.encode("Boost n'est pas encore activé sur cette installation (clé Groq manquante).")); c.close(); } });
  }
  const t0 = Date.now();
  const stream = await groq().chat.completions.create({
    model: BOOST_MODEL, temperature: 0.3, stream: true, ...REASONING,
    messages: [
      { role: "system", content: opts.system ? `${SYSTEM}\n\n${opts.system}` : SYSTEM },
      { role: "user", content: prompt },
    ],
  });
  let out = 0;
  return new ReadableStream({
    async start(c) {
      try {
        for await (const chunk of stream) {
          const t = chunk.choices[0]?.delta?.content ?? "";
          if (t) { out += t.length; c.enqueue(enc.encode(t)); }
        }
      } finally {
        await logUsage(ctx, BOOST_MODEL, Math.round(prompt.length / 4), Math.round(out / 4), Date.now() - t0);
        c.close();
      }
    },
  });
}

/** Nombre maximal d'appels au modèle pour une demande (outils compris). */
export const BOOST_MAX_STEPS = 5;

/**
 * Conversation outillée : Boost expert + appel d'outils, diffusée au fil de l'eau.
 * L'appelant vérifie `boostEnabled()` et ne fournit que les outils autorisés pour l'utilisateur.
 * Un seul enregistrement `ai_usage` est écrit par demande, même interrompue.
 */
export async function* boostChat(ctx: BoostContext, o: {
  system: string;
  messages: AgentMessage[];
  tools?: AgentToolDef[];
  execute?: (name: string, args: unknown) => Promise<AgentToolResult>;
  maxSteps?: number;
  signal?: AbortSignal;
}): AsyncGenerator<AgentEvent> {
  const t0 = Date.now();
  let tokensIn = 0;
  let tokensOut = 0;
  let chars = 0;
  let model = BOOST_MODEL;
  try {
    for await (const ev of boostAgent({
      client: groq(),
      model: BOOST_MODEL,
      system: `${SYSTEM}\n\n${EXPERT}\n\n${o.system}`,
      messages: o.messages,
      tools: o.tools ?? [],
      execute: o.execute ?? (async () => ({ content: { erreur: "Aucun outil disponible." } })),
      maxSteps: o.maxSteps ?? BOOST_MAX_STEPS,
      signal: o.signal,
      fallbackModel: BOOST_FAST_MODEL,
    })) {
      if (ev.type === "text") chars += ev.delta.length;
      if (ev.type === "done") {
        tokensIn = ev.tokensIn;
        tokensOut = ev.tokensOut;
        model = ev.model;
      }
      yield ev;
    }
  } finally {
    await logUsage(ctx, model, tokensIn || Math.round((SYSTEM.length + EXPERT.length + o.system.length) / 4), tokensOut || Math.round(chars / 4), Date.now() - t0);
  }
}

/* ---------- Fonctions métier prêtes à l'emploi ---------- */

/** Résumé d'une candidature + score de 0 à 100. */
export function summarizeApplication(ctx: BoostContext, dossier: Record<string, unknown>) {
  return boostJson<{ summary: string; score: number; strengths: string[]; risks: string[]; missing: string[] }>(
    { ...ctx, feature: "candidature.resume" },
    `Analyse ce dossier de candidature et renvoie {"summary": string (3 phrases max), "score": number 0-100, "strengths": string[], "risks": string[], "missing": string[] (pièces manquantes)}.\n\nDossier : ${JSON.stringify(dossier)}`,
    { summary: "Résumé indisponible : Boost n'est pas activé.", score: 0, strengths: [], risks: [], missing: [] },
  );
}

/** Briefing du jour pour un tableau de bord. */
export function dailyBriefing(ctx: BoostContext, role: string, facts: Record<string, unknown>) {
  const fallbackLines = Object.entries(facts).slice(0, 4).map(([k, v]) => `• ${k} : ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  return boostText(
    { ...ctx, feature: "dashboard.briefing" },
    `Rédige le briefing du jour (4 puces maximum, une action concrète par puce) pour une personne au rôle « ${role} ». Données : ${JSON.stringify(facts)}`,
    { fast: true, maxTokens: 350, fallback: fallbackLines.join("\n") || "Rien d'urgent aujourd'hui." },
  );
}

/** Pré-remplissage du CERFA FA13 à partir des données connues. */
export function prefillCerfa(ctx: BoostContext, data: Record<string, unknown>) {
  return boostJson<{ fields: Record<string, string>; warnings: string[] }>(
    { ...ctx, feature: "contrat.cerfa" },
    `À partir de ces données, propose les champs du CERFA FA13 (contrat d'apprentissage) que tu peux remplir et liste les points à vérifier. Format {"fields": {nom_du_champ: valeur}, "warnings": string[]}.\nDonnées : ${JSON.stringify(data)}`,
    { fields: {}, warnings: ["Boost n'est pas activé : remplissage manuel."] },
  );
}

/** Appréciation de bulletin. */
export function reportCardComment(ctx: BoostContext, data: { name: string; grades: Array<{ subject: string; value: number | null; avg?: number | null }>; absences?: number }) {
  const avg = data.grades.filter((g) => g.value != null).reduce((a, g, _, arr) => a + (g.value as number) / arr.length, 0);
  return boostText(
    { ...ctx, feature: "bulletin.appreciation" },
    `Rédige une appréciation générale de bulletin (2 phrases, bienveillante et précise) pour ${data.name}. Notes : ${JSON.stringify(data.grades)}. Absences : ${data.absences ?? 0}.`,
    { fast: true, maxTokens: 160, fallback: avg >= 12 ? "Semestre sérieux et régulier. Continuez ainsi." : "Des efforts à poursuivre ; l'équipe reste disponible pour vous accompagner." },
  );
}

/** Proposition de preuves Qualiopi pour un indicateur. */
export function qualiopiSuggestions(ctx: BoostContext, indicator: { number: number; title: string }, existing: string[]) {
  return boostJson<{ suggestions: Array<{ title: string; why: string }> }>(
    { ...ctx, feature: "qualiopi.preuves" },
    `Pour l'indicateur Qualiopi n°${indicator.number} « ${indicator.title} », propose 3 preuves concrètes à produire, en tenant compte des preuves déjà présentes : ${JSON.stringify(existing)}. Format {"suggestions": [{"title": string, "why": string}]}.`,
    { suggestions: [] },
  );
}

/** Rédaction d'un message (relance, convocation, campagne). */
export function draftMessage(ctx: BoostContext, intent: string, context: Record<string, unknown>) {
  return boostText(
    { ...ctx, feature: "message.redaction" },
    `Rédige un message court (vouvoiement) pour : ${intent}. Contexte : ${JSON.stringify(context)}. Pas de formule d'objet, uniquement le corps.`,
    { maxTokens: 400, fallback: "" },
  );
}
