/**
 * Boucle d'outils de Boost (appel de fonctions Groq, format OpenAI).
 *
 * - Le modèle peut appeler des outils ; l'application les exécute via `execute`.
 * - Les outils d'écriture ne font qu'afficher une proposition : c'est l'application
 *   qui le garantit (l'exécution réelle n'a lieu qu'au clic de l'utilisateur).
 * - Le nombre d'allers-retours est borné ; au dernier tour, les outils sont retirés
 *   pour obliger le modèle à répondre.
 * - Le texte est diffusé au fil de l'eau ; un seul enregistrement `ai_usage` par demande.
 */
import type Groq from "groq-sdk";

export type AgentToolDef = {
  name: string;
  description: string;
  /** Schéma JSON des arguments (objet). */
  parameters: Record<string, unknown>;
};

export type AgentMessage = { role: "user" | "assistant"; content: string };

/** Résultat d'un outil : contenu renvoyé au modèle + données éventuelles pour l'interface. */
export type AgentToolResult = { content: unknown; emit?: unknown[] };

export type AgentEvent =
  | { type: "text"; delta: string }
  | { type: "tool"; name: string; args: unknown }
  | { type: "data"; data: unknown }
  | { type: "done"; steps: number; tokensIn: number; tokensOut: number; model: string };

export type AgentOptions = {
  client: Groq;
  model: string;
  system: string;
  messages: AgentMessage[];
  tools: AgentToolDef[];
  execute: (name: string, args: unknown) => Promise<AgentToolResult>;
  /** Nombre maximal d'appels au modèle (outils compris). */
  maxSteps?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Modèle de secours si le quota de jetons par minute du modèle principal est atteint. */
  fallbackModel?: string;
};

const RATE_LIMIT = /rate.?limit|tokens per minute|Request too large|\b429\b|\b413\b/i;
const TOOL_FAILED = /tool_use_failed|tool call validation|failed to call a function/i;

/** Taille maximale d'un résultat d'outil renvoyé au modèle. */
const MAX_TOOL_CHARS = 7000;

function toolContent(v: unknown): string {
  const s = typeof v === "string" ? v : JSON.stringify(v);
  return s.length > MAX_TOOL_CHARS ? `${s.slice(0, MAX_TOOL_CHARS)}… (résultat tronqué)` : s;
}

/** Délai demandé par Groq (« try again in 4.02s »), s'il est assez court pour patienter. */
function retryDelay(msg: string): number | null {
  const m = /try again in (?:(\d+)m)?(\d+(?:\.\d+)?)s/i.exec(msg);
  if (!m) return null;
  const ms = (Number(m[1] ?? 0) * 60 + Number(m[2])) * 1000 + 250;
  return ms <= 20_000 ? ms : null;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error("Demande annulée."));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener("abort", () => { clearTimeout(t); reject(new Error("Demande annulée.")); }, { once: true });
  });
}

function parseArgs(raw: string): unknown {
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return { __invalide: raw.slice(0, 500) };
  }
}

type Msg = Groq.Chat.Completions.ChatCompletionMessageParam;
type ToolCall = { id: string; name: string; args: string };

export async function* boostAgent(o: AgentOptions): AsyncGenerator<AgentEvent> {
  const maxSteps = Math.max(1, Math.min(o.maxSteps ?? 5, 8));
  const history: Msg[] = [{ role: "system", content: o.system }, ...o.messages.map((m) => ({ role: m.role, content: m.content }) as Msg)];
  const tools = o.tools.map((t) => ({ type: "function" as const, function: { name: t.name, description: t.description, parameters: t.parameters } }));
  let tokensIn = 0;
  let tokensOut = 0;
  let step = 0;
  let toolsOff = false;
  const models = [o.model, ...(o.fallbackModel && o.fallbackModel !== o.model ? [o.fallbackModel] : [])];
  let current = 0;

  for (; step < maxSteps; step++) {
    const last = step === maxSteps - 1;
    const withTools = tools.length > 0 && !last && !toolsOff;
    let stream: AsyncIterable<Groq.Chat.Completions.ChatCompletionChunk> | null = null;
    let waited = false;
    for (let attempt = 0; attempt < models.length && !stream; attempt++) {
      try {
        stream = await o.client.chat.completions.create(
          {
            model: models[current]!,
            temperature: 0.3,
            stream: true,
            reasoning_effort: "low",
            max_completion_tokens: o.maxTokens ?? 1200,
            messages: history,
            ...(withTools ? { tools, tool_choice: "auto" as const, parallel_tool_calls: true } : {}),
          },
          { signal: o.signal, maxRetries: 0 },
        );
      } catch (e) {
        const msg = (e as Error).message ?? "";
        // Quota de jetons par minute atteint sur ce modèle : on bascule sur l'autre modèle.
        if (RATE_LIMIT.test(msg) && attempt < models.length - 1) {
          current = (current + 1) % models.length;
          continue;
        }
        // Les deux modèles sont saturés : si Groq indique une attente courte, on patiente une fois.
        const wait = RATE_LIMIT.test(msg) && !waited ? retryDelay(msg) : null;
        if (wait !== null) {
          waited = true;
          await sleep(wait, o.signal);
          attempt--;
          continue;
        }
        // Appel d'outil mal formé côté modèle : on retente sans outils.
        if (withTools && TOOL_FAILED.test(msg)) break;
        throw e;
      }
    }
    if (!stream) {
      if (withTools) {
        toolsOff = true;
        history.push({ role: "system", content: "Ton dernier appel d'outil était invalide. Réponds maintenant en texte, sans outil." });
        continue;
      }
      throw new Error("Boost est momentanément saturé. Réessayez dans une minute.");
    }

    let text = "";
    const calls = new Map<number, ToolCall>();
    let finish: string | null = null;
    try {
      for await (const chunk of stream) {
        const choice = chunk.choices[0];
        const delta = choice?.delta;
        if (delta?.content) {
          text += delta.content;
          yield { type: "text", delta: delta.content };
        }
        for (const tc of delta?.tool_calls ?? []) {
          const cur = calls.get(tc.index) ?? { id: "", name: "", args: "" };
          if (tc.id) cur.id = tc.id;
          if (tc.function?.name) cur.name += tc.function.name;
          if (tc.function?.arguments) cur.args += tc.function.arguments;
          calls.set(tc.index, cur);
        }
        if (choice?.finish_reason) finish = choice.finish_reason;
        const usage = chunk.x_groq?.usage ?? (chunk as { usage?: { prompt_tokens?: number; completion_tokens?: number } }).usage;
        if (usage) {
          tokensIn += usage.prompt_tokens ?? 0;
          tokensOut += usage.completion_tokens ?? 0;
        }
      }
    } catch (e) {
      // Erreur en cours de flux (appel d'outil invalide) : nouvelle tentative sans outils.
      if (withTools && !text && TOOL_FAILED.test((e as Error).message ?? "")) {
        toolsOff = true;
        history.push({ role: "system", content: "Ton dernier appel d'outil était invalide. Réponds maintenant en texte, sans outil." });
        continue;
      }
      throw e;
    }

    const list = [...calls.values()].filter((c) => c.name);
    if (!list.length || finish === "length") break;

    history.push({
      role: "assistant",
      content: text || null,
      tool_calls: list.map((c, i) => ({ id: c.id || `appel_${step}_${i}`, type: "function" as const, function: { name: c.name, arguments: c.args || "{}" } })),
    } as Msg);
    for (const [i, c] of list.entries()) {
      const args = parseArgs(c.args);
      yield { type: "tool", name: c.name, args };
      let result: AgentToolResult;
      try {
        result = await o.execute(c.name, args);
      } catch (e) {
        result = { content: { erreur: (e as Error).message || "Outil indisponible." } };
      }
      for (const d of result.emit ?? []) yield { type: "data", data: d };
      history.push({ role: "tool", tool_call_id: c.id || `appel_${step}_${i}`, content: toolContent(result.content) } as Msg);
    }
  }

  yield { type: "done", steps: Math.min(step + 1, maxSteps), tokensIn, tokensOut, model: models[current]! };
}
