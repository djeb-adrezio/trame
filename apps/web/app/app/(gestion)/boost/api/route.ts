import { boostEnabled } from "@trame/ai";
import { dateCourte } from "@trame/core";
import { z } from "zod";
import { loadDashboardData, localBriefing, type DashboardData } from "@/lib/app/dashboard-data";
import type { BoostStreamEvent } from "@/lib/api/types";
import { runBoost } from "@/lib/boost/engine";
import { QUOTA_MESSAGE, quotaReached } from "@/lib/boost/policy";
import { orgForApi } from "@/lib/session";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(6000) })).min(1).max(24),
});

/** Réponse calculée sans IA, à partir des mêmes données (Boost indisponible). */
function localAnswer(question: string, d: DashboardData, modules: string[]): string {
  const q = question.toLowerCase();
  const lines: string[] = [];
  const euros = (c: number) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(c / 100);
  if (/d[ée]croch|absen|assiduit|risque/.test(q)) {
    lines.push(d.assiduite.rate === null ? "- Aucun émargement enregistré sur les 7 derniers jours." : `- Assiduité sur 7 jours : **${Math.round(d.assiduite.rate * 100)} %** (${d.assiduite.absents} absences).`);
    if (d.alerts.length) lines.push(...d.alerts.slice(0, 6).map((a) => `- **${a.name}** : ${a.reason ?? "parcours en alerte"}`));
    else lines.push("- Aucun parcours n'est signalé en alerte sur le Fil.");
  } else if (/contrat|cerfa|opco|essai|npec/.test(q) && modules.includes("contrats")) {
    lines.push(`- ${d.contrats.aTraiter} contrat(s) à signer ou à déposer, ${d.contrats.deposes} en attente de réponse de l'OPCO.`);
    lines.push(...d.contrats.lateDeposits.slice(0, 5).map((c) => `- **${c.firstName} ${c.lastName}** : dépôt hors délai (début le ${dateCourte(c.startDate)}).`));
    lines.push(...d.contrats.trialEnding.slice(0, 5).map((c) => `- **${c.firstName} ${c.lastName}** : fin de période d'essai le ${dateCourte(c.trialEndDate)}.`));
  } else if (/factur|retard|paie|relance|encaiss/.test(q) && modules.includes("facturation")) {
    lines.push(`- Facturé depuis janvier : **${euros(d.factures.billed)}**, encaissé : ${euros(d.factures.paid)}.`);
    lines.push(`- ${d.factures.lateCount} facture(s) en retard pour ${euros(d.factures.lateTotal)}.`);
    lines.push(...d.factures.late.slice(0, 5).map((f) => `- ${f.number} — ${f.payerName} : ${euros(f.amountCents)}, échue le ${dateCourte(f.dueAt)}.`));
  } else if (/qualiopi|audit|indicateur|preuve/.test(q) && modules.includes("qualiopi")) {
    lines.push(`- **${d.qualiopi.covered}/${d.qualiopi.total}** indicateurs ont une preuve validée.`);
    if (d.qualiopi.missing.length) lines.push(`- Indicateurs sans preuve : ${d.qualiopi.missing.join(", ")}.`);
    if (d.qualiopi.nextAuditAt) lines.push(`- Prochain audit : ${dateCourte(d.qualiopi.nextAuditAt)}.`);
  } else if (/candidat|recrut|admission|entretien/.test(q)) {
    lines.push(`- ${d.candidatures.pending} candidature(s) en cours d'étude.`);
    lines.push(...d.candidatures.recent.slice(0, 5).map((a) => `- **${a.name}** — ${a.formation} (${a.status.replace(/_/g, " ")})`));
  } else {
    lines.push(...localBriefing(d, modules).map((l) => `- ${l.text}`));
  }
  return `Boost (IA) est momentanément indisponible. Voici ce que montrent directement les données de votre espace :\n\n${lines.join("\n")}\n\nVous pouvez ouvrir les écrans concernés depuis les suggestions ci-dessous.`;
}

const enc = new TextEncoder();
const line = (ev: BoostStreamEvent) => enc.encode(`${JSON.stringify(ev)}
`);

/** Réponse de repli diffusée comme un flux (mêmes événements que Boost). */
function localStream(text: string): ReadableStream<Uint8Array> {
  const parts = text.match(/[\s\S]{1,24}/g) ?? [];
  let i = 0;
  return new ReadableStream({
    async pull(c) {
      if (i >= parts.length) { c.enqueue(line({ t: "done", fallback: true })); c.close(); return; }
      c.enqueue(line({ t: "text", d: parts[i++]! }));
      await new Promise((r) => setTimeout(r, 12));
    },
  });
}

/**
 * POST /app/boost/api — assistant du back-office, en flux NDJSON (`BoostStreamEvent`).
 * Lecture : outils exécutés directement. Écriture : cartes d'action seulement,
 * exécutées par /app/boost/api/action après confirmation de l'utilisateur.
 */
export async function POST(req: Request) {
  const ctx = await orgForApi("staff");
  if (!ctx) return Response.json({ error: "Session expirée ou accès refusé." }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Demande invalide." }, { status: 400 });
  const { messages } = parsed.data;
  const question = messages[messages.length - 1]!.content;
  const modules = ctx.tenant.modules ?? [];
  const headers = { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store", "X-Accel-Buffering": "no" };

  if (!boostEnabled()) {
    const d = await loadDashboardData(ctx);
    return new Response(localStream(localAnswer(question, d, modules)), { headers: { ...headers, "X-Boost-Fallback": "1" } });
  }
  if (await quotaReached(ctx)) return Response.json({ error: QUOTA_MESSAGE }, { status: 429 });

  const history = messages.slice(-12).map((m) => ({ role: m.role, content: m.content }));
  const stream = new ReadableStream<Uint8Array>({
    async start(c) {
      let wrote = false;
      try {
        for await (const ev of runBoost(ctx, history, { channel: "web", signal: req.signal })) {
          if (ev.t === "text" || ev.t === "proposal") wrote = true;
          c.enqueue(line(ev));
        }
      } catch (e) {
        if (req.signal.aborted) { c.close(); return; }
        console.warn("[boost] repli local :", (e as Error).message);
        if (!wrote) {
          const d = await loadDashboardData(ctx);
          c.enqueue(line({ t: "text", d: localAnswer(question, d, modules) }));
          c.enqueue(line({ t: "done", fallback: true }));
        } else {
          c.enqueue(line({ t: "error", message: "La réponse a été interrompue. Réessayez dans un instant." }));
        }
      }
      c.close();
    },
  });
  return new Response(stream, { headers });
}
