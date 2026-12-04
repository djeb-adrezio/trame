"use server";
import { prefillCerfa } from "@trame/ai";
import { CONTRACT_STATUSES, CONTRACT_TYPES, fullName } from "@trame/core";
import { and, company, contract, db, document, eq, invoice, learner, tutor } from "@trame/db";
import { revalidatePath } from "next/cache";
import { ActionError, hasModule, staffAction, type OrgContext } from "@/lib/app/ctx";
import { CERFA_KEYS, NPEC_SCHEDULE } from "@/lib/app/contrats-cerfa";
import { cerfaContextForBoost, isAhead, isContractStatus, knownCerfaFields, loadContract } from "@/lib/app/contrats";
import { nextInvoiceNumber, todayYmd } from "@/lib/app/facturation";
import { moveOnFil } from "@/lib/app/fil";
import type { ActionResult } from "@/lib/app/result";
import { optCents, optStr, safe, str } from "@/lib/app/safe";

const ymd = /^\d{4}-\d{2}-\d{2}$/;
function optDate(fd: FormData, key: string, label: string): string | null {
  const v = optStr(fd, key);
  if (v && !ymd.test(v)) throw new ActionError(`${label} : date invalide.`);
  return v;
}

async function mustLoad(ctx: OrgContext, id: string) {
  const fc = await loadContract(ctx, id);
  if (!fc) throw new ActionError("Contrat introuvable dans cet espace.");
  return fc;
}

/** Vérifie qu'une entreprise / un tuteur appartiennent à l'espace (et entre eux). */
async function checkCompanyTutor(ctx: OrgContext, companyId: string | null, tutorId: string | null) {
  if (companyId) {
    const [co] = await db.select({ id: company.id }).from(company).where(and(eq(company.id, companyId), eq(company.organizationId, ctx.org.id))).limit(1);
    if (!co) throw new ActionError("Entreprise introuvable dans cet espace.");
  }
  if (tutorId) {
    const [t] = await db.select({ id: tutor.id, companyId: tutor.companyId }).from(tutor).where(and(eq(tutor.id, tutorId), eq(tutor.organizationId, ctx.org.id))).limit(1);
    if (!t) throw new ActionError("Maître d'apprentissage introuvable dans cet espace.");
    if (companyId && t.companyId !== companyId) throw new ActionError("Le maître d'apprentissage choisi n'appartient pas à cette entreprise.");
  }
}

/** Effets sur le Fil d'un changement de statut (jamais de recul automatique). */
async function syncFil(ctx: OrgContext, learnerId: string, currentStep: string, status: string, label: string) {
  if (["signe", "depose"].includes(status) && isAhead(currentStep, "contrat")) {
    await moveOnFil(ctx, learnerId, "contrat", `Contrat ${label.toLowerCase()} : passage à l'étape « Contrat »`);
  }
  if (status === "accepte" && isAhead(currentStep, "formation")) {
    await moveOnFil(ctx, learnerId, "formation", "Contrat pris en charge par le financeur : entrée en formation");
  }
}

function revalidate(id?: string) {
  revalidatePath("/app/contrats");
  if (id) revalidatePath(`/app/contrats/${id}`);
}

/* ---------- Création ---------- */
export async function createContract(_prev: ActionResult<unknown> | null, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "contrats" });
    const learnerId = str(fd, "learnerId");
    if (!learnerId) throw new ActionError("Choisissez un apprenant.");
    const [l] = await db.select().from(learner).where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id))).limit(1);
    if (!l) throw new ActionError("Apprenant introuvable dans cet espace.");
    const type = str(fd, "type");
    if (!(type in CONTRACT_TYPES)) throw new ActionError("Type de contrat invalide.");
    const companyId = optStr(fd, "companyId");
    const tutorId = optStr(fd, "tutorId");
    await checkCompanyTutor(ctx, companyId, tutorId);
    if ((type === "apprentissage" || type === "professionnalisation") && !companyId) throw new ActionError("Un contrat en alternance nécessite une entreprise.");
    const startDate = optDate(fd, "startDate", "Début");
    const endDate = optDate(fd, "endDate", "Fin");
    if (startDate && endDate && endDate <= startDate) throw new ActionError("La date de fin doit suivre la date de début.");
    let trialEndDate = optDate(fd, "trialEndDate", "Fin de période d'essai");
    if (!trialEndDate && startDate && type === "apprentissage") {
      trialEndDate = new Date(new Date(`${startDate}T00:00:00Z`).getTime() + 45 * 86_400_000).toISOString().slice(0, 10);
    }
    const [row] = await db.insert(contract).values({
      organizationId: ctx.org.id, learnerId, companyId, tutorId, type, status: "brouillon",
      funder: optStr(fd, "funder"), npecCents: optCents(fd, "npec"), totalCents: optCents(fd, "total"),
      startDate, endDate, trialEndDate,
      cerfaData: { apprenti_nom: l.lastName.toUpperCase(), apprenti_prenom: l.firstName },
    }).returning({ id: contract.id });
    // L'apprenant rattaché à l'entreprise du contrat
    if (companyId && (!l.companyId || l.companyId !== companyId || (tutorId && l.tutorId !== tutorId))) {
      await db.update(learner).set({ companyId, ...(tutorId ? { tutorId } : {}) }).where(and(eq(learner.id, learnerId), eq(learner.organizationId, ctx.org.id)));
    }
    revalidate();
    return { ok: true, message: `Contrat créé pour ${fullName(l)}.`, redirect: `/app/contrats/${row!.id}` };
  });
}

/* ---------- Statut ---------- */
export async function setContractStatus(id: string, status: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "contrats" });
    if (!isContractStatus(status)) throw new ActionError("Statut inconnu.");
    const fc = await mustLoad(ctx, id);
    if (status === "depose" && !fc.c.depositRef) throw new ActionError("Renseignez la référence de dépôt pour déclarer le contrat déposé.");
    await db.update(contract).set({ status }).where(and(eq(contract.id, id), eq(contract.organizationId, ctx.org.id)));
    await syncFil(ctx, fc.l.id, fc.l.filStep, status, CONTRACT_STATUSES[status]);
    if (status === "rompu" || status === "refuse") {
      await db.update(learner).set({ filAlert: true, filAlertReason: status === "rompu" ? "Contrat rompu : nouvel employeur à trouver" : "Contrat refusé par le financeur" })
        .where(and(eq(learner.id, fc.l.id), eq(learner.organizationId, ctx.org.id)));
    }
    revalidate(id);
    return { ok: true, message: `Statut mis à jour : ${CONTRACT_STATUSES[status]}.` };
  });
}

/* ---------- Financement et dates ---------- */
export async function updateContract(id: string, _prev: ActionResult<unknown> | null, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "contrats" });
    const fc = await mustLoad(ctx, id);
    const type = str(fd, "type") || fc.c.type;
    if (!(type in CONTRACT_TYPES)) throw new ActionError("Type de contrat invalide.");
    const companyId = optStr(fd, "companyId");
    const tutorId = optStr(fd, "tutorId");
    await checkCompanyTutor(ctx, companyId, tutorId);
    const startDate = optDate(fd, "startDate", "Début");
    const endDate = optDate(fd, "endDate", "Fin");
    if (startDate && endDate && endDate <= startDate) throw new ActionError("La date de fin doit suivre la date de début.");
    await db.update(contract).set({
      type, companyId, tutorId, funder: optStr(fd, "funder"), npecCents: optCents(fd, "npec"), totalCents: optCents(fd, "total"),
      startDate, endDate, trialEndDate: optDate(fd, "trialEndDate", "Fin de période d'essai"),
    }).where(and(eq(contract.id, id), eq(contract.organizationId, ctx.org.id)));
    revalidate(id);
    return { ok: true, message: "Contrat enregistré." };
  });
}

/* ---------- CERFA ---------- */
export async function saveCerfa(id: string, _prev: ActionResult<unknown> | null, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "contrats" });
    const fc = await mustLoad(ctx, id);
    const prev = fc.c.cerfaData ?? {};
    const next: Record<string, string> = {};
    for (const [k, v] of Object.entries(prev)) if (k.startsWith("_")) next[k] = v;
    const boostFields = new Set((prev._boost_fields ?? "").split(",").filter(Boolean));
    for (const k of CERFA_KEYS) {
      const v = str(fd, k).slice(0, 300);
      if (v) next[k] = v;
      // un champ modifié à la main n'est plus « rempli par Boost »
      if ((prev[k] ?? "") !== v) boostFields.delete(k);
    }
    next._boost_fields = [...boostFields].join(",");
    await db.update(contract).set({ cerfaData: next }).where(and(eq(contract.id, id), eq(contract.organizationId, ctx.org.id)));
    revalidate(id);
    return { ok: true, message: "CERFA FA13 enregistré." };
  });
}

export async function prefillCerfaWithBoost(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "contrats" });
    const fc = await mustLoad(ctx, id);
    const prev = fc.c.cerfaData ?? {};
    const known = await knownCerfaFields(ctx, fc);
    const res = await prefillCerfa(
      { organizationId: ctx.org.id, userId: ctx.user.id, feature: "contrat.cerfa" },
      { ...cerfaContextForBoost(ctx, fc), champs_attendus: CERFA_KEYS.filter((k) => !known[k] && !(prev[k] ?? "").trim()) },
    );
    const suggested: Record<string, string> = {};
    for (const [k, v] of Object.entries(res.data.fields ?? {})) {
      if (CERFA_KEYS.includes(k) && typeof v === "string" && v.trim() && v.trim().length <= 300) suggested[k] = v.trim();
    }
    const next: Record<string, string> = { ...prev };
    const filled: string[] = [];
    for (const k of CERFA_KEYS) {
      if ((prev[k] ?? "").trim()) continue; // on ne remplace jamais une saisie existante
      const v = known[k] ?? suggested[k];
      if (v) { next[k] = v; filled.push(k); }
    }
    // l'ancien champ « employeur » du jeu de démo
    if (!next.employeur_raison_sociale && prev.employeur) { next.employeur_raison_sociale = prev.employeur; filled.push("employeur_raison_sociale"); }
    const prevBoost = new Set((prev._boost_fields ?? "").split(",").filter(Boolean));
    for (const k of filled) prevBoost.add(k);
    const rawWarnings = res.fallback ? ["Boost est momentanément indisponible : seuls les champs connus de votre espace ont été repris."] : (res.data.warnings ?? []);
    const warnings = [...new Set(rawWarnings.filter((w): w is string => typeof w === "string").map((w) => w.trim()).filter(Boolean))].slice(0, 8);
    if (!fc.t) warnings.unshift("Aucun maître d'apprentissage n'est rattaché au contrat.");
    if (!next.maitre_diplome) warnings.push("Diplôme du maître d'apprentissage non renseigné : pièce à demander à l'employeur.");
    if (!next.employeur_siret) warnings.push("SIRET de l'employeur manquant.");
    next._boost_fields = [...prevBoost].join(",");
    next._boost_warnings = JSON.stringify(warnings.slice(0, 10));
    next._boost_at = new Date().toISOString();
    await db.update(contract).set({ cerfaData: next, boostFilled: true }).where(and(eq(contract.id, id), eq(contract.organizationId, ctx.org.id)));
    revalidate(id);
    return {
      ok: true,
      message: filled.length
        ? `Boost a pré-rempli ${filled.length} champ${filled.length > 1 ? "s" : ""}${res.fallback ? " (données de l'espace uniquement)" : ""}. Vérifiez-les avant le dépôt.`
        : "Aucun champ vide à compléter : le CERFA était déjà rempli.",
    };
  });
}

/* ---------- Dépôt et décision du financeur ---------- */
export async function depositContract(id: string, _prev: ActionResult<unknown> | null, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "contrats" });
    const fc = await mustLoad(ctx, id);
    const ref = str(fd, "depositRef").slice(0, 60);
    if (ref.length < 3) throw new ActionError("Indiquez la référence de dépôt communiquée par l'OPCO (DECA).");
    const date = optDate(fd, "depositedAt", "Date de dépôt") ?? todayYmd();
    if (date > todayYmd()) throw new ActionError("La date de dépôt ne peut pas être dans le futur.");
    if (["accepte", "rompu"].includes(fc.c.status)) throw new ActionError("Ce contrat a déjà été traité par le financeur.");
    const funder = optStr(fd, "funder") ?? fc.c.funder;
    await db.update(contract).set({ depositRef: ref, depositedAt: new Date(`${date}T12:00:00+04:00`), status: "depose", funder })
      .where(and(eq(contract.id, id), eq(contract.organizationId, ctx.org.id)));
    await syncFil(ctx, fc.l.id, fc.l.filStep, "depose", "déposé");
    revalidate(id);
    return { ok: true, message: `Dépôt enregistré auprès de ${funder ?? "l'OPCO"} (réf. ${ref}).` };
  });
}

export async function decideContract(id: string, decision: "accepte" | "refuse"): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "contrats" });
    const fc = await mustLoad(ctx, id);
    if (decision !== "accepte" && decision !== "refuse") throw new ActionError("Décision inconnue.");
    if (fc.c.status !== "depose") throw new ActionError("Le contrat doit d'abord être déposé auprès du financeur.");
    return setContractStatus(id, decision);
  });
}

/* ---------- Documents et facturation ---------- */
export async function createCerfaDocument(id: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "contrats" });
    const fc = await mustLoad(ctx, id);
    const d = fc.c.cerfaData ?? {};
    const lines = CERFA_KEYS.filter((k) => d[k]).map((k) => `${k} : ${d[k]}`);
    await db.insert(document).values({
      organizationId: ctx.org.id, learnerId: fc.l.id, kind: "cerfa",
      title: `CERFA FA13 — ${fullName(fc.l)}`,
      content: lines.join("\n"),
      status: ["signe", "depose", "accepte"].includes(fc.c.status) ? "signe" : "a_signer",
      signedAt: ["signe", "depose", "accepte"].includes(fc.c.status) ? new Date() : null,
    });
    revalidate(id);
    revalidatePath(`/app/apprenants/${fc.l.id}`);
    return { ok: true, message: "Document CERFA ajouté au dossier de l'apprenant." };
  });
}

export async function invoiceInstallment(id: string, index: number): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction({ module: "contrats" });
    if (!hasModule(ctx, "facturation")) throw new ActionError("Le module Facturation n'est pas activé pour votre espace.");
    const fc = await mustLoad(ctx, id);
    const step = NPEC_SCHEDULE[index];
    if (!step) throw new ActionError("Échéance inconnue.");
    if (fc.c.status !== "accepte") throw new ActionError("Le contrat doit être pris en charge avant facturation.");
    const base = fc.c.npecCents ?? fc.c.totalCents;
    if (!base) throw new ActionError("Renseignez le NPEC du contrat avant de facturer.");
    const label = `Prise en charge NPEC — ${step.label.toLowerCase()} · ${fullName(fc.l)}`;
    const exists = await db.select({ id: invoice.id }).from(invoice)
      .where(and(eq(invoice.organizationId, ctx.org.id), eq(invoice.contractId, id), eq(invoice.label, label))).limit(1);
    if (exists.length) throw new ActionError("Cette échéance a déjà été facturée.");
    let number = "";
    for (let attempt = 0; attempt < 3; attempt++) {
      number = await nextInvoiceNumber(ctx.org.id);
      try {
        await db.insert(invoice).values({
          organizationId: ctx.org.id, number, contractId: id, learnerId: fc.l.id, payerType: fc.c.type === "cpf" ? "cpf" : fc.c.type === "convention" ? "entreprise" : "opco",
          payerName: fc.c.funder ?? fc.co?.opco ?? "OPCO", label, amountCents: Math.round(base * step.share), status: "brouillon",
        });
        break;
      } catch (e) {
        if (attempt === 2) throw e;
      }
    }
    revalidate(id);
    revalidatePath("/app/facturation");
    return { ok: true, message: `Facture ${number} créée en brouillon.` };
  });
}
