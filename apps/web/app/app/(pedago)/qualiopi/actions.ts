"use server";

import { asStaff, audit, fail, ok, optStr, str, type ActionState } from "@/lib/pedago/action";
import { FALLBACK_SUGGESTIONS } from "@/lib/pedago/qualiopi";
import { qualiopiSuggestions } from "@trame/ai";
import { indicatorsFor } from "@trame/core";
import { and, complaint, db, eq, qualiopiProof } from "@trame/db";
import { revalidatePath } from "next/cache";

const PROOF_STATUSES = ["ok", "a_revoir", "manquant"];

function refresh() {
  revalidatePath("/app/qualiopi");
}

function applicable(type: string, n: number) {
  return indicatorsFor((type === "cfa" || type === "cfa_of" ? type : "of") as "cfa" | "of" | "cfa_of").find((i) => i.n === n) ?? null;
}

function cleanUrl(raw: string | null): string | null | false {
  if (!raw) return null;
  if (raw.startsWith("/app/") || raw.startsWith("/portail/")) return raw.slice(0, 500);
  try {
    const u = new URL(raw);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString().slice(0, 500) : false;
  } catch {
    return false;
  }
}

/** Ajout d'une preuve manuelle (lien vers un document, une page interne…). */
export async function addProof(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const indicator = Number(str(fd, "indicator"));
    const ind = applicable(ctx.tenant.type, indicator);
    if (!ind) return fail("Indicateur non applicable à cet espace.");
    const title = str(fd, "title").slice(0, 200);
    if (title.length < 3) return fail("Décrivez la preuve en quelques mots.");
    const url = cleanUrl(optStr(fd, "url"));
    if (url === false) return fail("Le lien doit commencer par https:// ou /app/.");
    const status = PROOF_STATUSES.includes(str(fd, "status")) ? str(fd, "status") : "ok";
    await db.insert(qualiopiProof).values({ organizationId: ctx.org.id, indicator, title, url, status, sourceType: "manuel", sourceRef: optStr(fd, "sourceRef")?.slice(0, 120) ?? null });
    await audit(ctx, "qualiopi.preuve_ajoutee", String(indicator), { title });
    refresh();
    return ok(status === "manquant" ? "Preuve ajoutée à la liste des pièces à produire." : `Preuve ajoutée à l'indicateur ${indicator}.`);
  });
}

export async function setProofStatus(id: string, status: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    if (!PROOF_STATUSES.includes(status)) return fail("Statut inconnu.");
    const done = await db.update(qualiopiProof).set({ status }).where(and(eq(qualiopiProof.id, id), eq(qualiopiProof.organizationId, ctx.org.id))).returning({ id: qualiopiProof.id });
    if (!done.length) return fail("Preuve introuvable.");
    refresh();
    return ok(status === "ok" ? "Preuve validée." : status === "a_revoir" ? "Preuve marquée à revoir." : "Preuve marquée à produire.");
  });
}

export async function deleteProof(id: string): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const done = await db.delete(qualiopiProof).where(and(eq(qualiopiProof.id, id), eq(qualiopiProof.organizationId, ctx.org.id))).returning({ title: qualiopiProof.title, indicator: qualiopiProof.indicator });
    if (!done.length) return fail("Preuve introuvable.");
    await audit(ctx, "qualiopi.preuve_supprimee", String(done[0]!.indicator), { title: done[0]!.title });
    refresh();
    return ok("Preuve retirée.");
  });
}

/** Suggestions de preuves par Boost (repli sur des pistes standard si Boost est indisponible). */
export async function suggestProofs(indicator: number): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const ind = applicable(ctx.tenant.type, indicator);
    if (!ind) return fail("Indicateur non applicable à cet espace.");
    const existing = await db.select({ title: qualiopiProof.title }).from(qualiopiProof).where(and(eq(qualiopiProof.organizationId, ctx.org.id), eq(qualiopiProof.indicator, indicator)));
    const res = await qualiopiSuggestions({ organizationId: ctx.org.id, userId: ctx.user.id, feature: "qualiopi.preuves" }, { number: ind.n, title: ind.title }, existing.map((e) => e.title));
    const list = (res.ok && !res.fallback && Array.isArray(res.data?.suggestions) ? res.data.suggestions : [])
      .filter((s) => s && typeof s.title === "string").slice(0, 3)
      .map((s) => ({ title: String(s.title).slice(0, 200), why: String(s.why ?? "").slice(0, 300) }));
    const fromBoost = list.length > 0;
    const suggestions = fromBoost ? list : (FALLBACK_SUGGESTIONS[ind.source] ?? FALLBACK_SUGGESTIONS.amelioration!).filter((s) => !existing.some((e) => e.title === s.title));
    return ok(fromBoost ? "Boost a proposé des preuves." : "Pistes de preuves standard (Boost indisponible).", { data: { suggestions, boost: fromBoost } });
  });
}

/* ---------- Réclamations ---------- */

export async function createComplaint(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const authorName = str(fd, "authorName").slice(0, 120);
    const subject = str(fd, "subject").slice(0, 200);
    const body = str(fd, "body").slice(0, 5000);
    if (!authorName || !subject || body.length < 5) return fail("Renseignez l'auteur, l'objet et la description.");
    const [c] = await db.insert(complaint).values({ organizationId: ctx.org.id, authorName, subject, body }).returning({ id: complaint.id });
    await audit(ctx, "qualiopi.reclamation_creee", c!.id, { subject });
    refresh();
    return ok("Réclamation enregistrée.");
  });
}

/** Réponse et changement de statut d'une réclamation (indicateurs 31 et 32). */
export async function answerComplaint(_: ActionState, fd: FormData): Promise<ActionState> {
  return asStaff(async (ctx) => {
    const id = str(fd, "id");
    const status = ["ouverte", "en_cours", "traitee"].includes(str(fd, "status")) ? str(fd, "status") : "en_cours";
    const response = optStr(fd, "response")?.slice(0, 5000) ?? null;
    if (status === "traitee" && !response) return fail("Indiquez la réponse ou la mesure prise pour clôturer la réclamation.");
    const done = await db.update(complaint).set({ status, response }).where(and(eq(complaint.id, id), eq(complaint.organizationId, ctx.org.id))).returning({ id: complaint.id });
    if (!done.length) return fail("Réclamation introuvable.");
    await audit(ctx, `qualiopi.reclamation_${status}`, id);
    refresh();
    return ok(status === "traitee" ? "Réclamation traitée." : "Réclamation mise à jour.");
  });
}
