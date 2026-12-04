"use server";
import { and, db, eq, featureFlag, ne, tenant } from "@trame/db";
import { sendTemplate, templates } from "@trame/auth/email";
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

/* ---------- E-mails (modèles : packages/auth/src/email-templates.ts) ---------- */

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
      const r = await sendTemplate(t.email, templates.unpaidReminderEmail({ second, orgName: t.orgName, ref: t.ref, subject: t.subject, detail: t.detail, url: billing }));
      return { ok: r.ok, label, detail: r.ok ? `E-mail envoyé à ${t.email}` : "Échec de l’envoi" };
    }
    case "auto_suspension_impayes": {
      const label = RUN_LABEL.suspension;
      await db.update(tenant).set({ status: "suspendu" }).where(and(eq(tenant.id, t.organizationId!), ne(tenant.status, "suspendu")));
      if (t.email) await sendTemplate(t.email, templates.suspensionEmail({ orgName: t.orgName, subject: t.subject, url: billing }));
      return { ok: true, label, detail: t.email ? `Espace suspendu, e-mail envoyé à ${t.email}` : "Espace suspendu (aucun contact)" };
    }
    case "auto_fin_essai": {
      if (t.action === "readonly") {
        const label = RUN_LABEL.lectureSeule;
        await db.update(tenant).set({ status: "lecture_seule" }).where(and(eq(tenant.id, t.organizationId!), eq(tenant.status, "essai")));
        if (t.email) await sendTemplate(t.email, templates.trialEndedEmail({ orgName: t.orgName, url: billing }));
        return { ok: true, label, detail: "Espace passé en lecture seule" };
      }
      const label = RUN_LABEL.rappelEssai;
      if (!t.email) return { ok: false, label, detail: "Aucune adresse de contact" };
      const r = await sendTemplate(t.email, templates.trialEndingEmail({ orgName: t.orgName, subject: t.subject, detail: t.detail, url: billing }));
      return { ok: r.ok, label, detail: r.ok ? `E-mail envoyé à ${t.email}` : "Échec de l’envoi" };
    }
    default:
      return { ok: false, label: RUN_LABEL.sansCible, detail: "Règle non exécutable" };
  }
}
