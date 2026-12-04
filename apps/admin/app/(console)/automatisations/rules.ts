import "server-only";
/**
 * Règles automatiques de la console. La configuration vit dans `feature_flag`
 * (clé préfixée « auto_ ») : `enabled` = règle active, `rollout` = délai en jours,
 * `description` = libellé lisible. Aucune modification du schéma.
 */
import { and, auditLog, db, desc, eq, featureFlag, gte, ilike, inArray, licence, member, organization, platformInvoice, tenant, user } from "@trame/db";
import { dateCourte, euros } from "@trame/core";

export type RuleKey = "auto_relance_impayes_1" | "auto_relance_impayes_2" | "auto_suspension_impayes" | "auto_fin_essai" | "auto_creation_espace_licence";

export type RuleDef = {
  key: RuleKey;
  name: string;
  description: string;
  trigger: (delay: number) => string;
  actions: string;
  defaultEnabled: boolean;
  defaultDelay: number;
  /** Le délai est-il réglable ? (sinon la règle se déclenche sur un événement) */
  delay: { label: string; min: number; max: number; help: string } | null;
  /** Peut-on l'exécuter à la demande ? */
  runnable: boolean;
};

export const RULES: RuleDef[] = [
  {
    key: "auto_relance_impayes_1", name: "Relance impayé · 1er rappel", description: "Automatisation : 1re relance des factures impayées",
    trigger: (d) => `Facture impayée J+${d}`, actions: "E-mail de relance au contact de l’espace",
    defaultEnabled: true, defaultDelay: 7, runnable: true,
    delay: { label: "Jours après l’échéance", min: 1, max: 90, help: "La relance part quand la facture a dépassé son échéance de ce nombre de jours." },
  },
  {
    key: "auto_relance_impayes_2", name: "Relance impayé · 2e rappel", description: "Automatisation : 2e relance des factures impayées",
    trigger: (d) => `Facture impayée J+${d}`, actions: "E-mail de relance ferme, mention de la suspension",
    defaultEnabled: true, defaultDelay: 15, runnable: true,
    delay: { label: "Jours après l’échéance", min: 2, max: 120, help: "Doit être supérieur au délai du 1er rappel." },
  },
  {
    key: "auto_suspension_impayes", name: "Suspension pour impayé", description: "Automatisation : suspension des espaces en impayé prolongé",
    trigger: (d) => `Facture impayée J+${d}`, actions: "Espace suspendu (accès bloqué), e-mail au contact",
    defaultEnabled: false, defaultDelay: 30, runnable: true,
    delay: { label: "Jours après l’échéance", min: 7, max: 180, help: "L’espace est suspendu quand une facture dépasse ce délai." },
  },
  {
    key: "auto_fin_essai", name: "Fin d’essai", description: "Automatisation : rappel de fin d’essai puis lecture seule",
    trigger: (d) => `J-${d} avant la fin d’essai`, actions: "E-mail de rappel, puis lecture seule une fois l’essai dépassé",
    defaultEnabled: true, defaultDelay: 5, runnable: true,
    delay: { label: "Jours avant la fin de l’essai", min: 1, max: 30, help: "Le rappel part ce nombre de jours avant la fin de l’essai." },
  },
  {
    key: "auto_creation_espace_licence", name: "Création d’espace à l’activation", description: "Automatisation : création de l’espace à l’activation d’une licence",
    trigger: () => "Activation d’une clé de licence", actions: "Espace mutualisé créé, licence rattachée, invitation du gérant",
    defaultEnabled: true, defaultDelay: 0, runnable: false, delay: null,
  },
];

export const RULE_BY_KEY = new Map(RULES.map((r) => [r.key, r]));
export const isRuleKey = (k: unknown): k is RuleKey => typeof k === "string" && RULE_BY_KEY.has(k as RuleKey);

/** Libellés d'audit (tous commencent par « Automatisation »). */
export const RUN_LABEL = {
  relance1: "Automatisation · relance impayé (1er rappel)",
  relance2: "Automatisation · relance impayé (2e rappel)",
  suspension: "Automatisation · suspension pour impayé",
  rappelEssai: "Automatisation · rappel de fin d’essai",
  lectureSeule: "Automatisation · passage en lecture seule (fin d’essai)",
  sansCible: "Automatisation · exécution sans cible",
} as const;

export type RuleConfig = RuleDef & { enabled: boolean; delayDays: number; updatedAt: Date | null };

/** Crée les lignes manquantes avec leurs valeurs par défaut puis renvoie la configuration. */
export async function loadRules(): Promise<RuleConfig[]> {
  const keys = RULES.map((r) => r.key);
  let rows = await db.select().from(featureFlag).where(inArray(featureFlag.key, keys));
  const missing = RULES.filter((r) => !rows.some((x) => x.key === r.key));
  if (missing.length) {
    await db.insert(featureFlag).values(missing.map((r) => ({ key: r.key, description: r.description, enabled: r.defaultEnabled, rollout: r.defaultDelay, orgIds: [] })))
      .onConflictDoNothing({ target: featureFlag.key });
    rows = await db.select().from(featureFlag).where(inArray(featureFlag.key, keys));
  }
  return RULES.map((r) => {
    const row = rows.find((x) => x.key === r.key);
    return { ...r, enabled: row?.enabled ?? r.defaultEnabled, delayDays: row?.rollout ?? r.defaultDelay, updatedAt: row?.updatedAt ?? null };
  });
}

/* =====================================================================
 * Cibles d'une règle à l'instant présent (lecture seule)
 * ===================================================================== */
export type TargetAction = "email" | "suspend" | "readonly" | "info";
export type Target = {
  ref: string;              // identifiant de l'objet (n° de facture, id d'espace, clé)
  organizationId: string | null;
  orgName: string;
  subject: string;          // ce qui est concerné
  detail: string;
  action: TargetAction;
  email: string | null;
  invoiceId?: string;
  amountCents?: number;
};
export type Simulation = { targets: Target[]; skipped: { label: string; reason: string }[] };

const DAY = 86_400_000;
/** Date du jour à La Réunion (UTC+4, pas d'heure d'été) au format AAAA-MM-JJ. */
function todayReunion(now: Date) {
  return new Date(now.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
}
const daysBetween = (fromYmd: string, toYmd: string) => Math.round((Date.parse(`${toYmd}T00:00:00Z`) - Date.parse(`${fromYmd}T00:00:00Z`)) / DAY);

async function contacts(orgIds: string[]) {
  if (!orgIds.length) return new Map<string, string>();
  const [t, owners] = await Promise.all([
    db.select({ id: tenant.id, email: tenant.email }).from(tenant).where(inArray(tenant.id, orgIds)),
    db.select({ orgId: member.organizationId, email: user.email }).from(member).innerJoin(user, eq(user.id, member.userId))
      .where(and(inArray(member.organizationId, orgIds), eq(member.role, "owner"))),
  ]);
  const map = new Map<string, string>();
  for (const o of owners) if (!map.has(o.orgId)) map.set(o.orgId, o.email);
  for (const x of t) if (x.email) map.set(x.id, x.email); // le contact de l'espace prime sur le propriétaire
  return map;
}

async function overdueInvoices(now: Date) {
  const today = todayReunion(now);
  const rows = await db.select({
    id: platformInvoice.id, number: platformInvoice.number, label: platformInvoice.label, amountCents: platformInvoice.amountCents, dueAt: platformInvoice.dueAt,
    organizationId: platformInvoice.organizationId, orgName: organization.name, tenantStatus: tenant.status,
  }).from(platformInvoice)
    .innerJoin(organization, eq(organization.id, platformInvoice.organizationId))
    .innerJoin(tenant, eq(tenant.id, platformInvoice.organizationId))
    .where(inArray(platformInvoice.status, ["impayee", "en_attente"]));
  return rows.map((r) => ({ ...r, overdue: daysBetween(String(r.dueAt), today) })).filter((r) => r.overdue > 0);
}

/** Lignes d'audit déjà écrites pour une action (idempotence des relances). */
async function alreadyDone(action: string, since?: Date) {
  const rows = await db.select({ target: auditLog.target, organizationId: auditLog.organizationId }).from(auditLog)
    .where(and(eq(auditLog.action, action), eq(auditLog.result, "ok"), since ? gte(auditLog.createdAt, since) : undefined));
  return { targets: new Set(rows.map((r) => r.target ?? "")), orgs: new Set(rows.map((r) => r.organizationId ?? "")) };
}

export async function computeTargets(key: RuleKey, rules: RuleConfig[], now = new Date()): Promise<Simulation> {
  const cfg = (k: RuleKey) => rules.find((r) => r.key === k)!;
  const skipped: Simulation["skipped"] = [];

  if (key === "auto_relance_impayes_1" || key === "auto_relance_impayes_2") {
    const level = key === "auto_relance_impayes_1" ? 1 : 2;
    const d1 = cfg("auto_relance_impayes_1").delayDays;
    const d2 = cfg("auto_relance_impayes_2").delayDays;
    const from = level === 1 ? d1 : d2;
    const upTo = level === 1 && cfg("auto_relance_impayes_2").enabled && d2 > d1 ? d2 : Infinity;
    const inv = (await overdueInvoices(now)).filter((i) => i.overdue >= from && i.overdue < upTo);
    const done = await alreadyDone(level === 1 ? RUN_LABEL.relance1 : RUN_LABEL.relance2);
    const mails = await contacts([...new Set(inv.map((i) => i.organizationId))]);
    const targets: Target[] = [];
    for (const i of inv.sort((a, b) => b.overdue - a.overdue)) {
      if (done.targets.has(i.number)) { skipped.push({ label: `${i.number} · ${i.orgName}`, reason: "Déjà relancée à ce niveau" }); continue; }
      if (i.tenantStatus === "suspendu") { skipped.push({ label: `${i.number} · ${i.orgName}`, reason: "Espace déjà suspendu" }); continue; }
      targets.push({
        ref: i.number, invoiceId: i.id, amountCents: i.amountCents, organizationId: i.organizationId, orgName: i.orgName,
        subject: `Facture ${i.number} · ${euros(i.amountCents)}`, detail: `Échéance ${dateCourte(String(i.dueAt))} · J+${i.overdue}`,
        action: "email", email: mails.get(i.organizationId) ?? null,
      });
    }
    return { targets, skipped };
  }

  if (key === "auto_suspension_impayes") {
    const d = cfg(key).delayDays;
    const inv = (await overdueInvoices(now)).filter((i) => i.overdue >= d);
    const byOrg = new Map<string, typeof inv>();
    for (const i of inv) byOrg.set(i.organizationId, [...(byOrg.get(i.organizationId) ?? []), i]);
    const mails = await contacts([...byOrg.keys()]);
    const targets: Target[] = [];
    for (const [orgId, list] of byOrg) {
      const first = list[0]!;
      if (first.tenantStatus === "suspendu") { skipped.push({ label: first.orgName, reason: "Espace déjà suspendu" }); continue; }
      const oldest = Math.max(...list.map((x) => x.overdue));
      const sumCents = list.reduce((a, x) => a + x.amountCents, 0);
      targets.push({
        ref: orgId, organizationId: orgId, orgName: first.orgName, subject: `${list.length} facture${list.length > 1 ? "s" : ""} en retard · ${euros(sumCents)}`,
        detail: `La plus ancienne à J+${oldest}`, action: "suspend", email: mails.get(orgId) ?? null, amountCents: sumCents,
      });
    }
    return { targets, skipped };
  }

  if (key === "auto_fin_essai") {
    const d = cfg(key).delayDays;
    const trials = await db.select({ id: tenant.id, name: organization.name, trialEndsAt: tenant.trialEndsAt }).from(tenant)
      .innerJoin(organization, eq(organization.id, tenant.id)).where(eq(tenant.status, "essai"));
    const recent = await alreadyDone(RUN_LABEL.rappelEssai, new Date(now.getTime() - (d + 1) * DAY));
    const mails = await contacts(trials.map((t) => t.id));
    const targets: Target[] = [];
    for (const t of trials) {
      if (!t.trialEndsAt) { skipped.push({ label: t.name, reason: "Aucune date de fin d’essai" }); continue; }
      const left = Math.ceil((t.trialEndsAt.getTime() - now.getTime()) / DAY);
      if (t.trialEndsAt.getTime() < now.getTime()) {
        targets.push({ ref: t.id, organizationId: t.id, orgName: t.name, subject: "Essai terminé", detail: `Fin d’essai le ${dateCourte(t.trialEndsAt)}`, action: "readonly", email: mails.get(t.id) ?? null });
      } else if (left <= d) {
        if (recent.orgs.has(t.id)) { skipped.push({ label: t.name, reason: "Rappel déjà envoyé" }); continue; }
        targets.push({ ref: t.id, organizationId: t.id, orgName: t.name, subject: `Fin d’essai dans ${left} jour${left > 1 ? "s" : ""}`, detail: `Le ${dateCourte(t.trialEndsAt)}`, action: "email", email: mails.get(t.id) ?? null });
      } else {
        skipped.push({ label: t.name, reason: `Fin d’essai dans ${left} jours (au-delà de J-${d})` });
      }
    }
    return { targets, skipped };
  }

  // Création d'espace à l'activation : licences en attente qui créeront leur espace.
  const pending = await db.select({ id: licence.id, key: licence.key, plan: licence.plan, batchLabel: licence.batchLabel, expiresAt: licence.expiresAt })
    .from(licence).where(and(eq(licence.status, "non_activee"), eq(licence.autoCreateTenant, true)));
  return {
    targets: pending.map((l) => ({
      ref: l.key, organizationId: null, orgName: "Espace à créer", subject: `Clé ${l.key}`,
      detail: [l.batchLabel, l.expiresAt ? `expire le ${dateCourte(l.expiresAt)}` : null].filter(Boolean).join(" · "), action: "info" as const, email: null,
    })),
    skipped,
  };
}

/** Historique : lignes d'audit des automatisations. */
export async function history(limit = 30) {
  return db.select().from(auditLog).where(ilike(auditLog.action, "Automatisation%")).orderBy(desc(auditLog.createdAt)).limit(limit);
}
