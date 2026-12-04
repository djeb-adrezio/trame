"use server";
import { and, cycloneAlert, db, eq, featureFlag, inArray, organization, session, sql, user, verification } from "@trame/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, ok, type ActionResult } from "@/lib/actions";
import { audit } from "@/lib/audit";
import { CYCLONE_LEVEL } from "@/lib/labels";
import { TWO_FA_LATER, TWO_FA_MARK } from "@/lib/session";

const RESERVED = "auto_";
const revalidate = () => revalidatePath("/securite");

/* =====================================================================
 * Sessions console
 * ===================================================================== */
export async function revokeSession(sessionId: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  if (sessionId === g.ctx.session.id) return fail("Vous ne pouvez pas révoquer votre propre session : utilisez « Se déconnecter ».");

  const [row] = await db
    .select({ id: session.id, userId: session.userId, impersonatedBy: session.impersonatedBy, userAgent: session.userAgent, name: user.name, email: user.email, role: user.role })
    .from(session)
    .innerJoin(user, eq(user.id, session.userId))
    .where(eq(session.id, sessionId))
    .limit(1);
  if (!row) return fail("Cette session n’existe plus (déjà expirée ou révoquée).");

  // Seules les sessions de comptes console, ou ouvertes par usurpation depuis la console, sont gérées ici.
  const isConsole = row.role === "superadmin" || row.role === "support";
  let byConsole = false;
  if (!isConsole && row.impersonatedBy) {
    const [imp] = await db.select({ id: user.id }).from(user).where(and(eq(user.id, row.impersonatedBy), inArray(user.role, ["superadmin", "support"]))).limit(1);
    byConsole = !!imp;
  }
  if (!isConsole && !byConsole) return fail("Cette session n’appartient pas à un compte console.");

  await db.delete(session).where(eq(session.id, sessionId));
  // Le cache de session de Better Auth (5 min) garderait la session valide : retirer la marque de double facteur
  // coupe immédiatement l'accès à la console (requireConsole / consoleForApi exigent cette marque).
  await db.delete(verification).where(inArray(verification.identifier, [TWO_FA_MARK(sessionId), TWO_FA_LATER(sessionId)]));
  await audit(g.ctx, row.impersonatedBy ? "Session usurpée révoquée" : "Session console révoquée", {
    target: `${row.name} (${row.email})`,
    meta: { sessionId, appareil: row.userAgent?.slice(0, 160) ?? null },
  });
  revalidate();
  return ok(`Session de ${row.name} révoquée : l’appareil devra se reconnecter.`);
}

/* =====================================================================
 * Drapeaux de fonctionnalité (hors clés auto_ réservées aux automatisations)
 * ===================================================================== */
const flagBase = z.object({
  description: z.string().trim().min(3, "Décrivez le drapeau en quelques mots.").max(200, "Description trop longue (200 caractères au plus)."),
  rollout: z.coerce.number({ error: "Déploiement invalide." }).int("Déploiement invalide.").min(0, "Le déploiement va de 0 à 100 %.").max(100, "Le déploiement va de 0 à 100 %."),
  enabled: z.boolean(),
  orgIds: z.array(z.string().min(1).max(80)).max(500),
});
const flagKey = z.string().trim().toLowerCase()
  .regex(/^[a-z][a-z0-9_]{2,47}$/, "La clé doit faire 3 à 48 caractères : lettres minuscules, chiffres et « _ », en commençant par une lettre.")
  .refine((k) => !k.startsWith(RESERVED), "Les clés commençant par « auto_ » sont réservées aux automatisations.");

function readFlag(fd: FormData) {
  return flagBase.safeParse({
    description: String(fd.get("description") ?? ""),
    rollout: String(fd.get("rollout") ?? "0") || "0",
    enabled: fd.get("enabled") === "on",
    orgIds: [...new Set(fd.getAll("orgIds").map(String).filter(Boolean))],
  });
}

async function validOrgIds(ids: string[]) {
  if (!ids.length) return true;
  const rows = await db.select({ id: organization.id }).from(organization).where(inArray(organization.id, ids));
  return rows.length === ids.length;
}

async function loadFlag(key: string) {
  if (key.startsWith(RESERVED)) return null;
  const [f] = await db.select().from(featureFlag).where(eq(featureFlag.key, key)).limit(1);
  return f ?? null;
}

export async function createFlag(fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const key = flagKey.safeParse(String(fd.get("key") ?? ""));
  if (!key.success) return fail(key.error.issues[0]?.message ?? "Clé invalide.", { key: key.error.issues[0]?.message ?? "" });
  const data = readFlag(fd);
  if (!data.success) return fail(data.error.issues[0]?.message ?? "Données invalides.");
  if (!(await validOrgIds(data.data.orgIds))) return fail("Un des espaces ciblés n’existe plus. Rechargez la page.");

  const [exists] = await db.select({ key: featureFlag.key }).from(featureFlag).where(eq(featureFlag.key, key.data)).limit(1);
  if (exists) return fail(`Le drapeau « ${key.data} » existe déjà.`, { key: "Clé déjà utilisée." });

  await db.insert(featureFlag).values({ key: key.data, ...data.data });
  await audit(g.ctx, "Drapeau de fonctionnalité créé", { target: key.data, meta: { ...data.data, orgIds: data.data.orgIds.length } });
  revalidate();
  revalidatePath("/offres");
  return ok(`Drapeau « ${key.data} » créé${data.data.enabled ? " et activé" : " (désactivé)"}.`);
}

export async function updateFlag(key: string, fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const f = await loadFlag(key);
  if (!f) return fail("Drapeau introuvable ou réservé aux automatisations.");
  const data = readFlag(fd);
  if (!data.success) return fail(data.error.issues[0]?.message ?? "Données invalides.");
  if (!(await validOrgIds(data.data.orgIds))) return fail("Un des espaces ciblés n’existe plus. Rechargez la page.");

  await db.update(featureFlag).set(data.data).where(eq(featureFlag.key, key));
  await audit(g.ctx, "Modification d'un drapeau de fonctionnalité", {
    target: key,
    meta: {
      avant: { enabled: f.enabled, rollout: f.rollout, orgIds: f.orgIds.length },
      apres: { enabled: data.data.enabled, rollout: data.data.rollout, orgIds: data.data.orgIds.length },
    },
  });
  revalidate();
  revalidatePath("/offres");
  return ok(`Drapeau « ${key} » mis à jour.`);
}

export async function toggleFlag(key: string, next: boolean): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const f = await loadFlag(key);
  if (!f) return fail("Drapeau introuvable ou réservé aux automatisations.");
  await db.update(featureFlag).set({ enabled: next }).where(eq(featureFlag.key, key));
  await audit(g.ctx, next ? "Drapeau de fonctionnalité activé" : "Drapeau de fonctionnalité désactivé", { target: key, meta: { rollout: f.rollout } });
  revalidate();
  revalidatePath("/offres");
  return ok(next ? `« ${key} » activé.` : `« ${key} » désactivé.`);
}

export async function deleteFlag(key: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const f = await loadFlag(key);
  if (!f) return fail("Drapeau introuvable ou réservé aux automatisations.");
  await db.delete(featureFlag).where(eq(featureFlag.key, key));
  await audit(g.ctx, "Drapeau de fonctionnalité supprimé", { target: key, meta: { description: f.description, enabled: f.enabled, rollout: f.rollout } });
  revalidate();
  revalidatePath("/offres");
  return ok(`Drapeau « ${key} » supprimé.`);
}

/* =====================================================================
 * Alerte cyclonique globale (une seule active à la fois)
 * ===================================================================== */
const cycloneSchema = z.object({
  level: z.enum(["pre_alerte", "orange", "rouge"], { error: "Choisissez un niveau d’alerte." }),
  name: z.string().trim().max(40, "Nom du cyclone trop long (40 caractères au plus)."),
  message: z.string().trim().min(10, "Le message doit expliquer la consigne (10 caractères au moins).").max(300, "Message trop long (300 caractères au plus)."),
  confirm: z.literal(true, { error: "Cochez la case de confirmation : le bandeau sera visible dans tous les espaces." }),
});

export async function triggerCyclone(fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const parsed = cycloneSchema.safeParse({
    level: fd.get("level"),
    name: String(fd.get("name") ?? ""),
    message: String(fd.get("message") ?? ""),
    confirm: fd.get("confirm") === "on",
  });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Données invalides.");

  // Une seule alerte active : l'insertion est conditionnée à l'absence d'alerte active (une seule requête).
  const inserted = await db.execute(sql`
    insert into ${cycloneAlert} (id, level, name, message, starts_at, active)
    select ${crypto.randomUUID()}, ${parsed.data.level}, ${parsed.data.name || null}, ${parsed.data.message}, now(), true
    where not exists (select 1 from ${cycloneAlert} where active = true)
    returning id`);
  if (!inserted.rows.length) return fail("Une alerte cyclonique est déjà active : levez-la avant d’en déclencher une nouvelle.");

  const label = `${CYCLONE_LEVEL[parsed.data.level]}${parsed.data.name ? ` · ${parsed.data.name}` : ""}`;
  await audit(g.ctx, "Alerte cyclonique déclenchée", { target: label, meta: { niveau: parsed.data.level, nom: parsed.data.name || null, message: parsed.data.message } });
  revalidatePath("/", "layout");
  return ok(`${label} déclenchée : le bandeau est affiché dans tous les espaces.`);
}

export async function liftCyclone(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const [a] = await db.select().from(cycloneAlert).where(eq(cycloneAlert.id, id)).limit(1);
  if (!a) return fail("Alerte introuvable.");
  if (!a.active) return ok("Cette alerte est déjà levée.");
  await db.update(cycloneAlert).set({ active: false, endsAt: new Date() }).where(eq(cycloneAlert.id, id));
  const label = `${CYCLONE_LEVEL[a.level] ?? a.level}${a.name ? ` · ${a.name}` : ""}`;
  await audit(g.ctx, "Alerte cyclonique levée", { target: label, meta: { debut: a.startsAt.toISOString() } });
  revalidatePath("/", "layout");
  return ok(`${label} levée : le bandeau disparaît de tous les espaces.`);
}
