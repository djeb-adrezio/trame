import "server-only";
import { dateCourte, DEFAULT_MODULES, PLANS, slugify, type Plan } from "@trame/core";
import {
  and, auditLog, count, db, eq, isNull, licence, licenceActivation, member, organization, tenant, user,
} from "@trame/db";
import { sendEmail } from "@trame/auth";
import { env } from "@trame/env";
import type { ActivateInput } from "./schemas";
import { signToken, verifyDeviceToken, type DeviceTokenPayload } from "./token";

export type LicenceRow = typeof licence.$inferSelect;
export type ActivationRow = typeof licenceActivation.$inferSelect;

/** Statut d'un poste tel que l'application de bureau le comprend. */
export type DeviceStatus = "actif" | "revoque" | "suspendu" | "expire";

export const DEVICE_STATUS_MESSAGE: Record<DeviceStatus, string> = {
  actif: "Poste actif.",
  revoque: "Ce poste a été révoqué. Contactez l'administrateur de votre espace pour le réactiver ou saisissez une nouvelle clé.",
  suspendu: "La licence de ce poste est suspendue. Contactez l'administrateur de votre espace ou le support trame.",
  expire: "La licence de ce poste a expiré. Renouvelez-la auprès de trame pour continuer à utiliser l'application.",
};

/** Intervalle conseillé entre deux heartbeats (secondes). */
export const HEARTBEAT_SECONDS = 30 * 60;

const isPlan = (p: string): p is Plan => p in PLANS;

/** Règles de statut communes (activation, heartbeat, synchronisation). */
export function licenceStatus(l: LicenceRow, tenantStatus?: string | null): Exclude<DeviceStatus, "actif"> | null {
  if (l.status === "revoquee") return "revoque";
  if (l.status === "suspendue" || tenantStatus === "suspendu") return "suspendu";
  if (l.status === "expiree" || (l.expiresAt && l.expiresAt.getTime() < Date.now())) return "expire";
  return null;
}

export function deviceStatus(l: LicenceRow, a: ActivationRow | null | undefined, tenantStatus?: string | null): DeviceStatus {
  if (!a || a.revokedAt) return "revoque";
  return licenceStatus(l, tenantStatus) ?? "actif";
}

export class DesktopError extends Error {
  constructor(public status: number, public code: string, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

/* =====================================================================
 * Authentification d'un poste par son jeton
 * ===================================================================== */

export type DeviceContext = {
  token: DeviceTokenPayload;
  licence: LicenceRow;
  activation: ActivationRow | null;
  org: { id: string; name: string; slug: string } | null;
  tenantStatus: string | null;
  status: DeviceStatus;
};

/** Vérifie la signature du jeton puis relit l'état réel en base (révocation, licence, espace). */
export async function loadDevice(rawToken: string | null): Promise<DeviceContext> {
  const v = verifyDeviceToken(rawToken);
  if (!v.ok) throw new DesktopError(401, "jeton_invalide", "Jeton de poste invalide. Réactivez ce poste avec votre clé de licence.");
  const t = v.payload;
  const rows = await db
    .select({ l: licence, o: organization, tStatus: tenant.status })
    .from(licence)
    .leftJoin(organization, eq(organization.id, licence.organizationId))
    .leftJoin(tenant, eq(tenant.id, licence.organizationId))
    .where(eq(licence.id, t.lid))
    .limit(1);
  const row = rows[0];
  if (!row) throw new DesktopError(401, "jeton_invalide", "Licence introuvable. Réactivez ce poste avec une clé valide.");
  const [activation] = await db
    .select()
    .from(licenceActivation)
    .where(and(eq(licenceActivation.id, t.aid), eq(licenceActivation.licenceId, t.lid), eq(licenceActivation.deviceId, t.did)))
    .limit(1);
  // La licence a changé d'espace depuis l'activation : le jeton ne vaut plus rien.
  const sameOrg = row.l.organizationId === t.org;
  const status = sameOrg ? deviceStatus(row.l, activation, row.tStatus) : "revoque";
  return {
    token: t,
    licence: row.l,
    activation: activation ?? null,
    org: row.o ? { id: row.o.id, name: row.o.name, slug: row.o.slug } : null,
    tenantStatus: row.tStatus ?? null,
    status,
  };
}

/* =====================================================================
 * Activation
 * ===================================================================== */

export type ActivationResult = {
  token: string;
  activationId: string;
  reactivated: boolean;
  organization: { id: string; name: string; slug: string; created: boolean };
  licence: { plan: string; planLabel: string; expiresAt: string | null; maxActivations: number; activeDevices: number };
};

async function uniqueSlug(tx: Tx, name: string): Promise<string> {
  const base = slugify(name).slice(0, 40).replace(/-+$/g, "") || "centre";
  for (let i = 0; i < 50; i++) {
    const candidate = i === 0 ? base : `${base}-${i + 1}`;
    const [hit] = await tx.select({ id: organization.id }).from(organization).where(eq(organization.slug, candidate)).limit(1);
    if (!hit) return candidate;
  }
  return `${base}-${crypto.randomUUID().slice(0, 6)}`;
}

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export async function activateDevice(input: ActivateInput, ip: string): Promise<ActivationResult> {
  const [found] = await db.select().from(licence).where(eq(licence.key, input.key)).limit(1);
  if (!found) throw new DesktopError(404, "cle_inconnue", "Clé de licence inconnue. Vérifiez la saisie (format TRM-XXXX-XXXX-XXXX).");

  const blocked = licenceStatus(found);
  if (blocked === "revoque") throw new DesktopError(403, "licence_revoquee", "Cette clé de licence a été révoquée. Contactez votre administrateur ou le support trame.");
  if (blocked === "suspendu") throw new DesktopError(403, "licence_suspendue", "Cette clé de licence est suspendue. Contactez le support trame.");
  if (blocked === "expire") {
    const when = found.expiresAt ? ` le ${dateCourte(found.expiresAt)}` : "";
    throw new DesktopError(403, "licence_expiree", `Cette clé de licence a expiré${when}. Renouvelez-la auprès de trame.`);
  }
  if (!found.organizationId && !found.autoCreateTenant) {
    throw new DesktopError(409, "licence_non_rattachee", "Cette clé n'est rattachée à aucun espace. Contactez le support trame pour l'associer à votre centre.");
  }
  if (!found.organizationId && !input.organization) {
    throw new DesktopError(422, "espace_requis", "Cette clé ouvre un nouvel espace : indiquez le nom de votre centre et le responsable de l'espace.", {
      plan: found.plan, planLabel: isPlan(found.plan) ? PLANS[found.plan].label : found.plan,
    });
  }

  type Welcome = { email: string; name: string; orgName: string };

  const { result, welcome } = await db.transaction(async (tx): Promise<{ result: ActivationResult; welcome: Welcome | null }> => {
    let welcome: Welcome | null = null;
    // Verrou sur la licence : deux postes qui s'activent en même temps ne dépassent pas le quota.
    const [l] = await tx.select().from(licence).where(eq(licence.id, found.id)).for("update");
    if (!l) throw new DesktopError(404, "cle_inconnue", "Clé de licence inconnue.");

    const [existing] = await tx.select().from(licenceActivation)
      .where(and(eq(licenceActivation.licenceId, l.id), eq(licenceActivation.deviceId, input.deviceId))).limit(1);
    if (existing?.revokedAt) {
      throw new DesktopError(403, "poste_revoque", "Ce poste a été révoqué pour cette licence. Demandez à l'administrateur de votre espace de le réactiver.");
    }

    const [{ n: activeCount } = { n: 0 }] = await tx.select({ n: count() }).from(licenceActivation)
      .where(and(eq(licenceActivation.licenceId, l.id), isNull(licenceActivation.revokedAt)));
    if (!existing && activeCount >= l.maxActivations) {
      throw new DesktopError(409, "limite_atteinte",
        `Nombre maximal de postes atteint pour cette licence (${activeCount}/${l.maxActivations}). Révoquez un ancien poste dans Paramètres › Licences, ou contactez trame.`,
        { activeDevices: activeCount, maxActivations: l.maxActivations });
    }

    /* Espace : existant, ou créé automatiquement (clé de salon / revendeur). */
    let org: { id: string; name: string; slug: string; created: boolean };
    if (l.organizationId) {
      const [o] = await tx.select({ id: organization.id, name: organization.name, slug: organization.slug, status: tenant.status })
        .from(organization).leftJoin(tenant, eq(tenant.id, organization.id)).where(eq(organization.id, l.organizationId)).limit(1);
      if (!o) throw new DesktopError(409, "espace_introuvable", "L'espace rattaché à cette licence est introuvable. Contactez le support trame.");
      if (o.status === "suspendu") throw new DesktopError(403, "espace_suspendu", "L'espace rattaché à cette licence est suspendu. Contactez le support trame.");
      org = { id: o.id, name: o.name, slug: o.slug, created: false };
    } else {
      const spec = input.organization!;
      const plan: Plan = isPlan(l.plan) ? l.plan : "essai";
      const p = PLANS[plan];
      const orgId = crypto.randomUUID();
      const slug = await uniqueSlug(tx, spec.name);
      const now = new Date();
      await tx.insert(organization).values({ id: orgId, name: spec.name, slug, createdAt: now });
      await tx.insert(tenant).values({
        id: orgId,
        type: spec.type,
        plan,
        status: plan === "essai" ? "essai" : "actif",
        hosting: plan === "reseau" ? "dedie" : "mutualise",
        city: spec.city || null,
        email: spec.adminEmail,
        trialEndsAt: plan === "essai" ? new Date(now.getTime() + 14 * 86_400_000) : null,
        // mêmes règles que la console : quotas du plan (0 = illimité → plafond technique), modules par défaut
        quotaLearners: p.learners || 2000,
        quotaSeats: l.seats || p.seats || 200,
        boostQuota: p.boost || 30000,
        mrrCents: plan === "essai" ? 0 : p.priceCents,
        modules: [...DEFAULT_MODULES[plan]],
      });

      // Responsable de l'espace : compte existant ou nouveau compte (connexion par code e-mail).
      const [u] = await tx.select({ id: user.id, name: user.name }).from(user).where(eq(user.email, spec.adminEmail)).limit(1);
      const userId = u?.id ?? crypto.randomUUID();
      if (!u) {
        await tx.insert(user).values({ id: userId, name: spec.adminName, email: spec.adminEmail, emailVerified: false, role: "user", createdAt: now, updatedAt: now });
      }
      await tx.insert(member).values({ id: crypto.randomUUID(), organizationId: orgId, userId, role: "owner", createdAt: now });

      await tx.update(licence).set({ organizationId: orgId }).where(eq(licence.id, l.id));
      await tx.insert(auditLog).values({
        organizationId: orgId, actorLabel: `Poste ${input.deviceName}`, action: "Création d'un espace par activation de licence",
        target: `${spec.name} (${slug})`, ip, meta: { licenceId: l.id, plan, channel: l.channel, batch: l.batchLabel },
      });
      welcome = { email: spec.adminEmail, name: spec.adminName, orgName: spec.name };
      org = { id: orgId, name: spec.name, slug, created: true };
    }

    if (l.status === "non_activee") await tx.update(licence).set({ status: "active" }).where(eq(licence.id, l.id));

    const now = new Date();
    let activationId: string;
    if (existing) {
      activationId = existing.id;
      await tx.update(licenceActivation).set({
        deviceName: input.deviceName, os: input.os ?? existing.os, appVersion: input.appVersion ?? existing.appVersion, lastSeenAt: now,
      }).where(eq(licenceActivation.id, existing.id));
    } else {
      activationId = crypto.randomUUID();
      await tx.insert(licenceActivation).values({
        id: activationId, licenceId: l.id, deviceId: input.deviceId, deviceName: input.deviceName,
        os: input.os ?? null, appVersion: input.appVersion ?? null, lastSeenAt: now, createdAt: now,
      });
    }

    await tx.insert(auditLog).values({
      organizationId: org.id, actorLabel: `Poste ${input.deviceName}`,
      action: existing ? "Réactivation d'un poste desktop" : "Activation d'un poste desktop",
      target: `${l.key.slice(0, 8)}…`, ip, meta: { activationId, os: input.os, appVersion: input.appVersion },
    });

    const token = signToken({ typ: "device", aid: activationId, lid: l.id, org: org.id, did: input.deviceId, iat: Math.floor(now.getTime() / 1000) });
    const result: ActivationResult = {
      token,
      activationId,
      reactivated: !!existing,
      organization: org,
      licence: {
        plan: l.plan,
        planLabel: isPlan(l.plan) ? PLANS[l.plan].label : l.plan,
        expiresAt: l.expiresAt?.toISOString() ?? null,
        maxActivations: l.maxActivations,
        activeDevices: existing ? activeCount : activeCount + 1,
      },
    };
    return { result, welcome };
  });

  if (welcome) await sendWelcome(welcome).catch(() => undefined);
  return result;
}

async function sendWelcome(w: { email: string; name: string; orgName: string }) {
  const url = `${env.WEB_URL}/connexion`;
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
  await sendEmail({
    to: w.email,
    tag: "desktop-espace",
    subject: `Votre espace ${w.orgName} est prêt sur trame`,
    html: `<div style="font-family:Inter,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#0A0A0B">
<h1 style="font-size:20px;margin:0 0 12px">Bienvenue sur trame, ${esc(w.name)}</h1>
<p style="font-size:14px;line-height:1.6;margin:0 0 12px">L'espace <b>${esc(w.orgName)}</b> vient d'être créé lors de l'activation de l'application de bureau. Vous en êtes le responsable.</p>
<p style="font-size:14px;line-height:1.6;margin:0 0 20px">Pour vous connecter, saisissez votre adresse e-mail : un code à usage unique vous sera envoyé.</p>
<a href="${url}" style="display:inline-block;background:#0A0A0B;color:#fff;text-decoration:none;padding:10px 16px;border-radius:9px;font-size:14px;font-weight:600">Me connecter</a>
<p style="font-size:12px;color:#6B6B73;margin-top:20px">trame — le fil conducteur de votre centre de formation.</p></div>`,
    text: `Bienvenue sur trame, ${w.name}.\n\nL'espace ${w.orgName} vient d'être créé lors de l'activation de l'application de bureau.\nConnectez-vous avec votre adresse e-mail (code à usage unique) : ${url}`,
  });
}

/** Met à jour la présence d'un poste ; renvoie le statut à jour. */
export async function heartbeat(ctx: DeviceContext, info: { appVersion?: string; deviceName?: string; os?: string }) {
  if (ctx.activation && ctx.status === "actif") {
    await db.update(licenceActivation).set({
      lastSeenAt: new Date(),
      ...(info.appVersion ? { appVersion: info.appVersion } : {}),
      ...(info.deviceName ? { deviceName: info.deviceName } : {}),
      ...(info.os ? { os: info.os } : {}),
    }).where(eq(licenceActivation.id, ctx.activation.id));
  }
}
