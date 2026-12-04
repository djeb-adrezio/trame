import { boostEnabled, boostStream } from "@trame/ai";
import { dateCourte, dateLongue, roleLabel } from "@trame/core";
import { and, count, db, eq, formation, trainingSession } from "@trame/db";
import { z } from "zod";
import { boostFacts, loadDashboardData, localBriefing, type DashboardData } from "@/lib/app/dashboard-data";
import { orgForApi, type OrgContext } from "@/lib/session";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  messages: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(4000) })).min(1).max(24),
});

/** Contexte chiffré de l'espace transmis à Boost (jamais celui d'un autre espace). */
async function spaceContext(ctx: OrgContext, d: DashboardData) {
  const modules = ctx.tenant.modules ?? [];
  const formations = await db
    .select({ title: formation.title, published: formation.published, level: formation.level, sessions: count(trainingSession.id) })
    .from(formation)
    .leftJoin(trainingSession, and(eq(trainingSession.formationId, formation.id), eq(trainingSession.organizationId, ctx.org.id)))
    .where(eq(formation.organizationId, ctx.org.id))
    .groupBy(formation.id)
    .limit(30);
  return {
    espace: { nom: ctx.org.name, type: ctx.tenant.type, ville: ctx.tenant.city, modules },
    date: dateLongue(new Date()),
    chiffres: boostFacts(d, modules),
    formations: formations.map((f) => ({ titre: f.title, publiee: f.published, niveau: f.level, sessions: Number(f.sessions) })),
    parcours_en_alerte: d.alerts.map((a) => ({ prenom_nom: a.name, etape: a.step, motif: a.reason, formation: a.formation })),
    fins_periode_essai: d.contrats.trialEnding.map((c) => ({ apprenant: `${c.firstName} ${c.lastName}`, date: c.trialEndDate })),
    contrats_hors_delai: d.contrats.lateDeposits.map((c) => ({ apprenant: `${c.firstName} ${c.lastName}`, debut: c.startDate, financeur: c.funder })),
    factures_en_retard: d.factures.late.map((f) => ({ numero: f.number, payeur: f.payerName, montant_euros: Math.round(f.amountCents / 100), echeance: f.dueAt })),
    qualiopi: { couverts: d.qualiopi.covered, total: d.qualiopi.total, indicateurs_sans_preuve: d.qualiopi.missing, prochain_audit: d.qualiopi.nextAuditAt },
    agenda_du_jour: d.agenda.map((a) => ({ heure: new Date(a.at).toISOString(), titre: a.title, detail: a.sub })),
  };
}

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

function textStream(text: string): ReadableStream<Uint8Array> {
  const enc = new TextEncoder();
  const parts = text.match(/[\s\S]{1,24}/g) ?? [];
  let i = 0;
  return new ReadableStream({
    async pull(c) {
      if (i >= parts.length) { c.close(); return; }
      c.enqueue(enc.encode(parts[i++]!));
      await new Promise((r) => setTimeout(r, 12));
    },
  });
}

export async function POST(req: Request) {
  const ctx = await orgForApi("staff");
  if (!ctx) return Response.json({ error: "Session expirée ou accès refusé." }, { status: 401 });
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Demande invalide." }, { status: 400 });
  const { messages } = parsed.data;
  const question = messages[messages.length - 1]!.content;
  const d = await loadDashboardData(ctx);
  const modules = ctx.tenant.modules ?? [];
  const headers = { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" };

  if (!boostEnabled()) return new Response(textStream(localAnswer(question, d, modules)), { headers: { ...headers, "X-Boost-Fallback": "1" } });

  const context = await spaceContext(ctx, d);
  const history = messages.slice(0, -1).slice(-10).map((m) => `${m.role === "user" ? "Utilisateur" : "Boost"} : ${m.content}`).join("\n\n");
  const system = `Tu assistes ${ctx.user.name} (${roleLabel(ctx.role)}) de l'espace « ${ctx.org.name} ».
Tu ne travailles QUE sur les données de cet espace, fournies ci-dessous en JSON. N'invente aucun chiffre ni aucun nom.
Réponds en français, avec des puces courtes, du **gras** pour les chiffres clés, et termine par une à trois actions concrètes dans trame.
Ne propose jamais d'envoyer un message sans relecture humaine.
Données de l'espace : ${JSON.stringify(context)}`;
  const prompt = `${history ? `Conversation précédente :\n${history}\n\n` : ""}Question : ${question}`;
  try {
    const stream = await boostStream({ organizationId: ctx.org.id, userId: ctx.user.id, feature: "boost.assistant" }, prompt, { system });
    return new Response(stream, { headers });
  } catch (e) {
    console.warn("[boost] repli local :", (e as Error).message);
    return new Response(textStream(localAnswer(question, d, modules)), { headers: { ...headers, "X-Boost-Fallback": "1" } });
  }
}
