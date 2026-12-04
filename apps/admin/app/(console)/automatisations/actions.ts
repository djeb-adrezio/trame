"use server";
import { and, db, eq, featureFlag, ne, tenant } from "@trame/db";
import { sendEmail } from "@trame/auth";
import { env } from "@trame/env";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, ok, type ActionResult } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { computeTargets, isRuleKey, loadRules, RULE_BY_KEY, RUN_LABEL, type RuleKey, type Target } from "./rules";

const PATH = "/automatisations";

export async function setRuleEnabled(key: string, next: boolean): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  if (!isRuleKey(key) || typeof next !== "boolean") return fail("Règle inconnue.");
  await loadRules(); // garantit l'existence de la ligne
  await db.update(featureFlag).set({ enabled: next }).where(eq(featureFlag.key, key));
  const rule = RULE_BY_KEY.get(key)!;
  await audit(g.ctx, `Automatisation · règle ${next ? "activée" : "désactivée"}`, { target: rule.name, meta: { rule: key, kind: "config", enabled: next } });
  revalidatePath(PATH);
  return ok(`${rule.name} : règle ${next ? "activée" : "désactivée"}`);
}

export async function setRuleDelay(key: string, fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  if (!isRuleKey(key)) return fail("Règle inconnue.");
  const rule = RULE_BY_KEY.get(key)!;
  if (!rule.delay) return fail("Cette règle se déclenche sur un événement : elle n’a pas de délai.");
  const parsed = z.coerce.number({ error: "Indiquez un nombre de jours." }).int("Le délai doit être un nombre entier de jours.")
    .min(rule.delay.min, `Le délai minimum est de ${rule.delay.min} jour${rule.delay.min > 1 ? "s" : ""}.`)
    .max(rule.delay.max, `Le délai maximum est de ${rule.delay.max} jours.`)
    .safeParse(fd.get("delai"));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Délai invalide.");
  const delay = parsed.data;

  const rules = await loadRules();
  const get = (k: RuleKey) => rules.find((r) => r.key === k)!.delayDays;
  if (key === "auto_relance_impayes_2" && delay <= get("auto_relance_impayes_1")) return fail(`Le 2e rappel doit partir après le 1er (J+${get("auto_relance_impayes_1")}).`);
  if (key === "auto_relance_impayes_1" && delay >= get("auto_relance_impayes_2")) return fail(`Le 1er rappel doit partir avant le 2e (J+${get("auto_relance_impayes_2")}).`);

  const previous = rules.find((r) => r.key === key)!.delayDays;
  if (previous === delay) return ok("Délai inchangé");
  await db.update(featureFlag).set({ rollout: delay }).where(eq(featureFlag.key, key));
  await audit(g.ctx, "Automatisation · délai modifié", { target: rule.name, meta: { rule: key, kind: "config", from: previous, to: delay } });
  revalidatePath(PATH);
  return ok(`${rule.name} : délai réglé sur ${delay} jour${delay > 1 ? "s" : ""}`);
}

/* ---------- E-mails ---------- */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
function mailHtml(title: string, paragraphs: string[], cta?: { label: string; url: string }) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#FAFAFA;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0A0A0B">
<div style="max-width:520px;margin:0 auto;padding:40px 24px">
  <p style="font-weight:600;font-size:18px;letter-spacing:-0.03em;margin:0 0 24px">trame</p>
  <div style="background:#FFFFFF;border:1px solid #E4E4E7;border-radius:16px;padding:28px">
    <h1 style="font-size:20px;margin:0 0 12px">${esc(title)}</h1>
    ${paragraphs.map((p) => `<p style="font-size:15px;line-height:1.55;color:#3F3F46;margin:0 0 12px">${esc(p)}</p>`).join("")}
    ${cta ? `<a href="${esc(cta.url)}" style="display:inline-block;margin-top:8px;background:#0A0A0B;color:#FFFFFF;text-decoration:none;padding:10px 16px;border-radius:10px;font-weight:600;font-size:14px">${esc(cta.label)}</a>` : ""}
  </div>
  <p style="font-size:12px;color:#6B6B73;margin-top:20px">Message automatique de trame. Pour toute question, répondez à cet e-mail.</p>
</div></body></html>`;
}
async function mail(to: string, title: string, paragraphs: string[], tag: string, cta?: { label: string; url: string }) {
  return sendEmail({ to, subject: title, html: mailHtml(title, paragraphs, cta), text: [title, "", ...paragraphs, ...(cta ? ["", `${cta.label} : ${cta.url}`] : [])].join("\n"), tag });
}

/** Exécute une règle maintenant, sur les cibles du jour (mêmes cibles que la simulation). */
export async function runRule(key: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  if (!isRuleKey(key)) return fail("Règle inconnue.");
  const rule = RULE_BY_KEY.get(key)!;
  if (!rule.runnable) return fail("Cette règle se déclenche toute seule à l’activation d’une licence : elle ne s’exécute pas à la demande.");
  const rules = await loadRules();
  if (!rules.find((r) => r.key === key)!.enabled) return fail("Activez la règle avant de l’exécuter.");

  const { targets } = await computeTargets(key, rules);
  if (!targets.length) {
    await audit(g.ctx, RUN_LABEL.sansCible, { target: rule.name, meta: { rule: key, kind: "execution", mode: "manuel" } });
    revalidatePath(PATH);
    return ok("Aucune cible aujourd’hui : rien à faire");
  }

  const billing = `${env.WEB_URL}/app/parametres`;
  let done = 0;
  let errors = 0;
  for (const t of targets) {
    try {
      const r = await apply(key, t, billing);
      await audit(g.ctx, r.label, { target: t.action === "email" && t.invoiceId ? t.ref : t.orgName, organizationId: t.organizationId, result: r.ok ? "ok" : "erreur", meta: { rule: key, kind: "execution", mode: "manuel", to: t.email, detail: r.detail } });
      if (r.ok) done++; else errors++;
    } catch (e) {
      errors++;
      console.error("[console] automatisation", key, e);
      await audit(g.ctx, "Automatisation · échec", { target: t.subject, organizationId: t.organizationId, result: "erreur", meta: { rule: key, kind: "execution" } });
    }
  }
  revalidatePath(PATH);
  revalidatePath("/espaces");
  if (!done) return fail(`Échec de l’exécution (${errors} erreur${errors > 1 ? "s" : ""}). Consultez l’historique.`);
  return ok(`${rule.name} : ${done} action${done > 1 ? "s" : ""} réalisée${done > 1 ? "s" : ""}${errors ? `, ${errors} en erreur` : ""}`);
}

async function apply(key: RuleKey, t: Target, billing: string): Promise<{ ok: boolean; label: string; detail: string }> {
  switch (key) {
    case "auto_relance_impayes_1":
    case "auto_relance_impayes_2": {
      const label = key === "auto_relance_impayes_1" ? RUN_LABEL.relance1 : RUN_LABEL.relance2;
      if (!t.email) return { ok: false, label, detail: "Aucune adresse de contact" };
      const second = key === "auto_relance_impayes_2";
      const r = await mail(t.email, second ? `Deuxième relance : ${t.subject}` : `Rappel : ${t.subject}`, [
        `Bonjour, sauf erreur de notre part, la facture ${t.ref} de votre espace ${t.orgName} reste impayée (${t.detail}).`,
        second ? "Sans règlement de votre part, l’accès à votre espace pourra être suspendu. Si le paiement est en cours, merci de ne pas tenir compte de ce message."
          : "Vous pouvez la régler en ligne depuis les paramètres de votre espace. Si le paiement est en cours, merci de ne pas tenir compte de ce message.",
      ], second ? "relance-impaye-2" : "relance-impaye-1", { label: "Régler la facture", url: billing });
      return { ok: r.ok, label, detail: r.ok ? `E-mail envoyé à ${t.email}` : "Échec de l’envoi" };
    }
    case "auto_suspension_impayes": {
      const label = RUN_LABEL.suspension;
      await db.update(tenant).set({ status: "suspendu" }).where(and(eq(tenant.id, t.organizationId!), ne(tenant.status, "suspendu")));
      if (t.email) await mail(t.email, `Votre espace ${t.orgName} est suspendu`, [
        `Faute de règlement (${t.subject}), l’accès à votre espace trame est suspendu. Vos données sont conservées.`,
        "L’accès sera rétabli dès réception du paiement.",
      ], "suspension-impaye", { label: "Régulariser", url: billing });
      return { ok: true, label, detail: t.email ? `Espace suspendu, e-mail envoyé à ${t.email}` : "Espace suspendu (aucun contact)" };
    }
    case "auto_fin_essai": {
      if (t.action === "readonly") {
        const label = RUN_LABEL.lectureSeule;
        await db.update(tenant).set({ status: "lecture_seule" }).where(and(eq(tenant.id, t.organizationId!), eq(tenant.status, "essai")));
        if (t.email) await mail(t.email, `Votre essai de trame est terminé`, [
          `L’essai de l’espace ${t.orgName} est arrivé à son terme : l’espace passe en lecture seule. Vos données sont conservées.`,
          "Choisissez une offre pour continuer à travailler normalement.",
        ], "fin-essai", { label: "Choisir une offre", url: billing });
        return { ok: true, label, detail: "Espace passé en lecture seule" };
      }
      const label = RUN_LABEL.rappelEssai;
      if (!t.email) return { ok: false, label, detail: "Aucune adresse de contact" };
      const r = await mail(t.email, `${t.subject} : choisissez votre offre`, [
        `L’essai de l’espace ${t.orgName} se termine ${t.detail.toLowerCase()}.`,
        "Pour continuer sans interruption, choisissez une offre : vos données et vos réglages sont conservés.",
      ], "rappel-fin-essai", { label: "Choisir une offre", url: billing });
      return { ok: r.ok, label, detail: r.ok ? `E-mail envoyé à ${t.email}` : "Échec de l’envoi" };
    }
    default:
      return { ok: false, label: RUN_LABEL.sansCible, detail: "Règle non exécutable" };
  }
}
