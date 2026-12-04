"use server";
import { and, db, eq, inArray, isNull, licence, licenceActivation, organization } from "@trame/db";
import { dateCourte, generateLicenceKey } from "@trame/core";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, ok, type ActionResult } from "@/lib/actions";
import { audit } from "@/lib/audit";

const MAX_BATCH = 200;

/** Aléa cryptographique pour les clés (Math.random est prévisible). */
function secureRandom(): number {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0]! / 2 ** 32;
}

const generateSchema = z.object({
  mode: z.enum(["unitaire", "lot"]),
  quantite: z.coerce.number({ error: "Indiquez un nombre de clés." }).int("Le nombre de clés doit être entier.").min(1, "Générez au moins une clé.").max(MAX_BATCH, `${MAX_BATCH} clés au maximum par lot.`),
  plan: z.enum(["essai", "essentiel", "pro", "reseau"], { error: "Choisissez un plan." }),
  sieges: z.coerce.number({ error: "Indiquez le nombre de sièges." }).int().min(1, "Au moins 1 siège.").max(10_000, "10 000 sièges au maximum."),
  postes: z.coerce.number({ error: "Indiquez le nombre de postes." }).int().min(0, "Nombre de postes invalide.").max(1_000, "1 000 postes au maximum."),
  duree: z.enum(["30j", "12m", "24m", "36m", "date", "aucune"]),
  expiresOn: z.string().optional(),
  canal: z.enum(["direct", "revendeur", "salon", "stripe"], { error: "Choisissez un canal." }),
  lot: z.string().trim().max(80, "L’étiquette du lot est limitée à 80 caractères.").optional(),
  activation: z.enum(["auto", "rattacher", "manuel"]),
  organizationId: z.string().optional(),
});

function addMonths(d: Date, m: number) {
  const r = new Date(d);
  r.setMonth(r.getMonth() + m);
  return r;
}

export async function generateLicences(fd: FormData): Promise<ActionResult<{ keys: string[]; lot: string | null }>> {
  const g = await guard();
  if ("denied" in g) return g.denied;

  const parsed = generateSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Formulaire invalide.");
  const v = parsed.data;
  const quantity = v.mode === "unitaire" ? 1 : v.quantite;
  const now = new Date();

  let expiresAt: Date | null = null;
  switch (v.duree) {
    case "30j": expiresAt = new Date(now.getTime() + 30 * 86_400_000); break;
    case "12m": expiresAt = addMonths(now, 12); break;
    case "24m": expiresAt = addMonths(now, 24); break;
    case "36m": expiresAt = addMonths(now, 36); break;
    case "date": {
      if (!v.expiresOn || !/^\d{4}-\d{2}-\d{2}$/.test(v.expiresOn)) return fail("Indiquez la date d’expiration.");
      expiresAt = new Date(`${v.expiresOn}T23:59:59+04:00`);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt <= now) return fail("La date d’expiration doit être dans le futur.");
      break;
    }
  }

  let organizationId: string | null = null;
  let orgName: string | null = null;
  if (v.activation === "rattacher") {
    if (!v.organizationId) return fail("Choisissez l’espace auquel rattacher les clés.");
    const [org] = await db.select({ id: organization.id, name: organization.name }).from(organization).where(eq(organization.id, v.organizationId)).limit(1);
    if (!org) return fail("Cet espace n’existe plus.");
    organizationId = org.id;
    orgName = org.name;
  }

  const lot = v.lot || (v.mode === "lot" ? `Lot du ${dateCourte(now)}` : null);
  const base = {
    organizationId,
    plan: v.plan,
    seats: v.sieges,
    maxActivations: v.postes,
    status: organizationId ? "active" : "non_activee",
    channel: v.canal,
    autoCreateTenant: v.activation === "auto",
    batchLabel: lot,
    expiresAt,
  };

  // Clés uniques : on écarte les collisions (déjà en base ou dans le lot) et on réessaie.
  const created: string[] = [];
  for (let attempt = 0; attempt < 6 && created.length < quantity; attempt++) {
    const wanted = quantity - created.length;
    const candidates = new Set<string>();
    while (candidates.size < wanted) {
      const k = generateLicenceKey("TRM", secureRandom);
      if (!created.includes(k)) candidates.add(k);
    }
    const list = [...candidates];
    const taken = await db.select({ key: licence.key }).from(licence).where(inArray(licence.key, list));
    const takenSet = new Set(taken.map((t) => t.key));
    const fresh = list.filter((k) => !takenSet.has(k));
    if (!fresh.length) continue;
    const rows = await db.insert(licence).values(fresh.map((key) => ({ ...base, key }))).onConflictDoNothing({ target: licence.key }).returning({ key: licence.key });
    created.push(...rows.map((r) => r.key));
  }
  if (!created.length) return fail("Impossible de générer des clés uniques. Réessayez.");

  await audit(g.ctx, `Génération de ${created.length} clé${created.length > 1 ? "s" : ""} de licence`, {
    target: lot ?? created[0] ?? null,
    organizationId,
    meta: {
      plan: v.plan, seats: v.sieges, maxActivations: v.postes, channel: v.canal, expiresAt: expiresAt?.toISOString() ?? null,
      autoCreateTenant: base.autoCreateTenant, organization: orgName, count: created.length, keys: created.length <= 20 ? created : [created[0], "…", created[created.length - 1]],
    },
  });
  revalidatePath("/licences");
  const partial = created.length < quantity ? ` (${quantity - created.length} non créée${quantity - created.length > 1 ? "s" : ""}, réessayez)` : "";
  return ok(`${created.length} clé${created.length > 1 ? "s" : ""} générée${created.length > 1 ? "s" : ""}${partial}`, { keys: created, lot });
}

async function loadLicence(id: string) {
  if (typeof id !== "string" || !id) return null;
  const [l] = await db.select().from(licence).where(eq(licence.id, id)).limit(1);
  return l ?? null;
}

export async function suspendLicence(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const l = await loadLicence(id);
  if (!l) return fail("Licence introuvable.");
  if (l.status !== "active" && l.status !== "non_activee") return fail("Seule une licence active ou non activée peut être suspendue.");
  await db.update(licence).set({ status: "suspendue" }).where(eq(licence.id, l.id));
  await audit(g.ctx, "Suspension d’une licence", { target: l.key, organizationId: l.organizationId, meta: { previous: l.status } });
  revalidatePath("/licences");
  return ok(`Licence ${l.key} suspendue`);
}

export async function reactivateLicence(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const l = await loadLicence(id);
  if (!l) return fail("Licence introuvable.");
  if (l.status !== "suspendue") return fail("Seule une licence suspendue peut être réactivée.");
  const next = l.organizationId ? "active" : "non_activee";
  await db.update(licence).set({ status: next }).where(eq(licence.id, l.id));
  await audit(g.ctx, "Réactivation d’une licence", { target: l.key, organizationId: l.organizationId, meta: { status: next } });
  revalidatePath("/licences");
  return ok(`Licence ${l.key} réactivée`);
}

export async function revokeLicence(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const l = await loadLicence(id);
  if (!l) return fail("Licence introuvable.");
  if (l.status === "revoquee") return fail("Cette licence est déjà révoquée.");
  const now = new Date();
  await db.update(licence).set({ status: "revoquee" }).where(eq(licence.id, l.id));
  const posts = await db.update(licenceActivation).set({ revokedAt: now })
    .where(and(eq(licenceActivation.licenceId, l.id), isNull(licenceActivation.revokedAt))).returning({ id: licenceActivation.id });
  await audit(g.ctx, "Révocation d’une licence", { target: l.key, organizationId: l.organizationId, meta: { previous: l.status, postesRevoques: posts.length } });
  revalidatePath("/licences");
  return ok(`Licence ${l.key} révoquée${posts.length ? ` · ${posts.length} poste${posts.length > 1 ? "s" : ""} déconnecté${posts.length > 1 ? "s" : ""}` : ""}`);
}

export async function revokeActivation(activationId: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  if (typeof activationId !== "string" || !activationId) return fail("Poste introuvable.");
  const [a] = await db.select({ id: licenceActivation.id, deviceName: licenceActivation.deviceName, revokedAt: licenceActivation.revokedAt, key: licence.key, organizationId: licence.organizationId })
    .from(licenceActivation).innerJoin(licence, eq(licence.id, licenceActivation.licenceId)).where(eq(licenceActivation.id, activationId)).limit(1);
  if (!a) return fail("Poste introuvable.");
  if (a.revokedAt) return fail("Ce poste est déjà révoqué.");
  await db.update(licenceActivation).set({ revokedAt: new Date() }).where(eq(licenceActivation.id, a.id));
  await audit(g.ctx, "Révocation d’un poste desktop", { target: `${a.deviceName} · ${a.key}`, organizationId: a.organizationId });
  revalidatePath("/licences");
  return ok(`Poste ${a.deviceName} révoqué`);
}

export async function revokeAllActivations(licenceId: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const l = await loadLicence(licenceId);
  if (!l) return fail("Licence introuvable.");
  const rows = await db.update(licenceActivation).set({ revokedAt: new Date() })
    .where(and(eq(licenceActivation.licenceId, l.id), isNull(licenceActivation.revokedAt))).returning({ id: licenceActivation.id });
  if (!rows.length) return fail("Aucun poste actif sur cette licence.");
  await audit(g.ctx, "Révocation de tous les postes desktop", { target: l.key, organizationId: l.organizationId, meta: { count: rows.length } });
  revalidatePath("/licences");
  return ok(`${rows.length} poste${rows.length > 1 ? "s" : ""} révoqué${rows.length > 1 ? "s" : ""}`);
}

