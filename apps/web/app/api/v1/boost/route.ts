import { boostEnabled, boostJson } from "@trame/ai";
import { dateLongue, FIL_STEPS, roleLabel } from "@trame/core";
import { and, course, db, eq, gte } from "@trame/db";
import { z } from "zod";
import { apiContext, learnerOf } from "@/lib/api/context";
import { ApiError, handle, ok, readJson } from "@/lib/api/http";
import { learnerProfile } from "@/lib/api/people";
import { dayStart, reunionYmd } from "@/lib/api/time";
import type { BoostQuiz, BoostResponse } from "@/lib/api/types";
import { collectBoost } from "@/lib/boost/engine";
import { QUOTA_MESSAGE, quotaReached } from "@/lib/boost/policy";
import type { OrgContext } from "@/lib/session";

const Body = z.object({
  mode: z.enum(["chat", "quiz", "suggestions"]).default("chat"),
  question: z.string().trim().max(2000, "Question trop longue (2 000 caractères maximum).").default(""),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) }))
    .max(20)
    .default([]),
  /** Pour les réponses suggérées : derniers messages de la conversation. */
  context: z.string().max(3000).optional(),
});

const FALLBACK_QUIZ: BoostQuiz = {
  question: "Quelle méthode aide le mieux à retenir un cours sur la durée ?",
  options: ["Relire tout le cours une fois la veille", "Se tester régulièrement et espacer les révisions", "Surligner le cours en entier"],
  answer: 1,
  explanation: "Le rappel actif (se poser des questions) et la répétition espacée sont les méthodes les plus efficaces pour mémoriser.",
};

/** Contexte métier transmis à Boost (jamais de données d'un autre espace). */
async function facts(ctx: OrgContext) {
  const lines = [`Utilisateur : ${ctx.user.name}, ${roleLabel(ctx.role).toLowerCase()} chez ${ctx.org.name} (La Réunion).`, `Nous sommes le ${dateLongue(new Date())}.`];
  if (ctx.role === "apprenant" || ctx.role === "candidat") {
    const l = await learnerOf(ctx);
    if (l) {
      const p = await learnerProfile(ctx.org.id, l);
      if (p.formation) lines.push(`Formation suivie : ${p.formation.title}${p.session ? ` (promotion ${p.session.name})` : ""}.`);
      lines.push(`Étape du parcours (Le Fil) : ${FIL_STEPS[p.filStepIndex]?.label ?? p.filStep}.`);
      if (p.company) lines.push(`Entreprise d'accueil : ${p.company.name}.`);
      if (l.sessionId) {
        const upcoming = await db
          .select({ title: course.title })
          .from(course)
          .where(and(eq(course.organizationId, ctx.org.id), eq(course.sessionId, l.sessionId), gte(course.startsAt, dayStart(reunionYmd()))))
          .limit(6);
        if (upcoming.length) lines.push(`Prochains cours : ${[...new Set(upcoming.map((u) => u.title))].join(" ; ")}.`);
      }
    }
  }
  return lines.join("\n");
}

async function assertQuota(ctx: OrgContext) {
  if (await quotaReached(ctx)) throw new ApiError(429, QUOTA_MESSAGE);
}

/**
 * POST /api/v1/boost — l'assistant IA.
 * - `{ mode: "chat", question, history? }` : réponse experte ; pour l'équipe, Boost peut aussi
 *   consulter les données (outils de lecture) et proposer des actions (`proposals`), exécutées
 *   seulement après confirmation via `POST /api/v1/boost/action` ;
 * - `{ mode: "quiz", question? }` : une question de quiz (QCM) sur le sujet demandé ;
 * - `{ mode: "suggestions", context }` : deux réponses courtes suggérées pour la messagerie.
 */
export const POST = handle(async (req) => {
  const ctx = await apiContext();
  const body = await readJson(req, Body);
  if (body.mode === "quiz" && !body.question) body.question = "les notions vues récemment en cours";
  if (body.mode === "chat" && !body.question) throw new ApiError(422, "Posez votre question à Boost.");
  await assertQuota(ctx);
  const aiCtx = { organizationId: ctx.org.id, userId: ctx.user.id, feature: `mobile.boost.${body.mode}` };
  const system = `Contexte (données de trame) :\n${await facts(ctx)}\nVouvoie toujours l'utilisateur. Réponds en quelques phrases, adaptées à un écran de téléphone.`;

  if (body.mode === "quiz") {
    const res = await boostJson<BoostQuiz>(
      aiCtx,
      `Prépare UNE question de quiz à choix multiple pour réviser ce sujet : « ${body.question} ».
Réponds en JSON : {"question": string, "options": [3 propositions courtes], "answer": index de la bonne réponse (0 à 2), "explanation": une phrase}.`,
      FALLBACK_QUIZ,
      { system, fast: true, maxTokens: 400 },
    );
    const q = res.data;
    const valid = q && typeof q.question === "string" && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 5 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length;
    const quiz = valid ? { question: q.question, options: q.options.map(String), answer: q.answer, explanation: String(q.explanation ?? "") } : FALLBACK_QUIZ;
    const body2: BoostResponse = { answer: "Voici une question pour vous entraîner :", fallback: res.fallback || !valid, quiz };
    return ok(body2);
  }

  if (body.mode === "suggestions") {
    const fallback = { suggestions: ["Merci, c'est noté.", "Je reviens vers vous rapidement."] };
    const res = await boostJson<{ suggestions: string[] }>(
      aiCtx,
      `Voici la fin d'une conversation dans la messagerie du centre :\n${body.context ?? ""}\n\nPropose deux réponses très courtes (moins de 12 mots), polies, que l'utilisateur pourrait envoyer. JSON : {"suggestions": [string, string]}.`,
      fallback,
      { system, fast: true, maxTokens: 160 },
    );
    const s = Array.isArray(res.data?.suggestions) ? res.data.suggestions.filter((x) => typeof x === "string" && x.trim()).slice(0, 3) : [];
    const out: BoostResponse = { answer: "", fallback: res.fallback || !s.length, suggestions: s.length ? s : fallback.suggestions };
    return ok(out);
  }

  const fallbackAnswer = "Boost n'est pas disponible pour le moment. Votre équipe pédagogique reste joignable depuis la messagerie.";
  if (!boostEnabled()) return ok({ answer: fallbackAnswer, fallback: true } satisfies BoostResponse);
  const messages = [...body.history.slice(-8).filter((h) => h.content.trim()), { role: "user" as const, content: body.question }];
  try {
    const r = await collectBoost(ctx, messages, { channel: "mobile", feature: aiCtx.feature, extraSystem: system });
    const out: BoostResponse = {
      answer: r.answer || (r.proposals.length ? "Voici ce que je vous propose : vérifiez puis confirmez." : fallbackAnswer),
      fallback: !r.answer && !r.proposals.length,
      proposals: r.proposals.length ? r.proposals : undefined,
      links: r.links.length ? r.links : undefined,
      actionEndpoint: r.proposals.length ? "/boost/action" : undefined,
    };
    return ok(out);
  } catch (e) {
    console.warn("[api/v1/boost] repli :", (e as Error).message);
    return ok({ answer: fallbackAnswer, fallback: true } satisfies BoostResponse);
  }
});
