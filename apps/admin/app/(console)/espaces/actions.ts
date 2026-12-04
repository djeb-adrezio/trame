"use server";
import { COMMUNES_REUNION, MODULES, PLANS, createTenantSchema, generateLicenceKey, type Plan } from "@trame/core";
import {
  and, db, eq, inArray, invitation, licence, member, ne, organization, platformInvoice, site, sql, tenant, user,
} from "@trame/db";
import { emails } from "@trame/auth";
import { env } from "@trame/env";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { fail, guard, ok, type ActionResult } from "@/lib/actions";
import { impersonateOwner } from "@/lib/impersonate";
import { neonSimulation, provisionNeonProject } from "@/lib/neon";
import { BOOST_PLUS_PRICE_CENTS, OPTION_KEYS, isModule, isPlan, planModules, planQuotas } from "@/lib/tenants";
import { planLabel, statusLabel } from "@/lib/labels";

const DAY = 86_400_000;

async function loadTenant(id: string) {
  const [row] = await db.select({ t: tenant, name: organization.name, slug: organization.slug, metadata: organization.metadata })
    .from(tenant).innerJoin(organization, eq(organization.id, tenant.id)).where(eq(tenant.id, id)).limit(1);
  return row ?? null;
}

function refresh(id?: string) {
  revalidatePath("/espaces");
  if (id) revalidatePath(`/espaces/${id}`);
  revalidatePath("/");
}

const amountCents = (v: unknown) => {
  const n = Math.round(Number(String(v ?? "").replace(/\s/g, "").replace(",", ".")) * 100);
  return Number.isFinite(n) ? n : NaN;
};

/* =====================================================================
 * Offre, statut, essai
 * ===================================================================== */

const planSchema = z.object({
  plan: z.enum(["essai", "essentiel", "pro", "reseau"], { message: "Choisissez une offre." }),
  mrr: z.string().optional(),
  endTrial: z.string().optional(),
  keepQuotas: z.string().optional(),
});

export async function changerOffre(id: string, fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const p = planSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Formulaire incomplet.");
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  const { t } = row;
  const plan = p.data.plan as Plan;
  const options = (t.modules ?? []).filter((m) => (OPTION_KEYS as string[]).includes(m));
  const boostPlus = options.includes("boost_plus");
  const q = planQuotas(plan, boostPlus);
  const custom = amountCents(p.data.mrr);
  if (plan === "reseau" && !(custom > 0)) return fail("Indiquez le montant mensuel négocié pour l’offre Réseau.");
  const price = plan === "reseau" ? custom : PLANS[plan].priceCents + (boostPlus && plan !== "essai" ? BOOST_PLUS_PRICE_CENTS : 0);

  let status = t.status;
  let trialEndsAt = t.trialEndsAt;
  if (plan === "essai") {
    status = "essai";
    trialEndsAt = new Date(Math.max(Date.now() + 14 * DAY, t.trialEndsAt?.getTime() ?? 0));
  } else if (t.status === "essai" && (p.data.endTrial === "on" || t.plan === "essai")) {
    status = "actif";
    trialEndsAt = null;
  }
  const inTrial = status === "essai";
  const keep = p.data.keepQuotas === "on";
  await db.update(tenant).set({
    plan, status, trialEndsAt,
    mrrCents: inTrial ? 0 : price,
    modules: planModules(plan, options),
    ...(keep ? {} : { quotaLearners: q.quotaLearners, quotaSeats: q.quotaSeats, boostQuota: q.boostQuota }),
  }).where(eq(tenant.id, id));
  // La licence de l'espace suit l'offre.
  if (plan !== "essai") await db.update(licence).set({ plan, seats: q.quotaSeats, maxActivations: q.desktop }).where(and(eq(licence.organizationId, id), ne(licence.status, "revoquee")));
  await audit(g.ctx, "Changement d’offre", {
    organizationId: id, target: row.name,
    meta: { avant: { offre: t.plan, statut: t.status, mrr: t.mrrCents }, apres: { offre: plan, statut: status, mrr: inTrial ? 0 : price }, quotas_conserves: keep },
  });
  refresh(id);
  return ok(`${row.name} passe en offre ${planLabel(plan)}${status !== t.status ? ` (${statusLabel(status).toLowerCase()})` : ""}.`);
}

/** Statut à retrouver après une suspension ou une lecture seule. */
async function restoredStatus(id: string, t: typeof tenant.$inferSelect) {
  const [unpaid] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(platformInvoice)
    .where(and(eq(platformInvoice.organizationId, id), eq(platformInvoice.status, "impayee")));
  if (unpaid?.n) return "impaye";
  if (t.trialEndsAt && t.trialEndsAt.getTime() > Date.now()) return "essai";
  return "actif";
}

export async function suspendre(id: string, fd?: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  if (row.t.status === "suspendu") return fail("Cet espace est déjà suspendu.");
  const reason = String(fd?.get("reason") ?? "").trim().slice(0, 300) || null;
  await db.update(tenant).set({ status: "suspendu" }).where(eq(tenant.id, id));
  await audit(g.ctx, "Suspension d’un espace", { organizationId: id, target: row.name, meta: { statut_precedent: row.t.status, motif: reason } });
  refresh(id);
  return ok(`${row.name} est suspendu : plus aucun accès pour ses utilisateurs, le catalogue public est masqué.`);
}

export async function lectureSeule(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  if (row.t.status === "lecture_seule") return fail("Cet espace est déjà en lecture seule.");
  await db.update(tenant).set({ status: "lecture_seule" }).where(eq(tenant.id, id));
  await audit(g.ctx, "Passage en lecture seule", { organizationId: id, target: row.name, meta: { statut_precedent: row.t.status } });
  refresh(id);
  return ok(`${row.name} est en lecture seule : consultation possible, aucune modification.`);
}

export async function reactiver(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  if (row.t.status !== "suspendu" && row.t.status !== "lecture_seule") return fail("Cet espace n’est ni suspendu ni en lecture seule.");
  const status = await restoredStatus(id, row.t);
  await db.update(tenant).set({ status }).where(eq(tenant.id, id));
  await audit(g.ctx, "Réactivation d’un espace", { organizationId: id, target: row.name, meta: { statut_precedent: row.t.status, nouveau_statut: status } });
  refresh(id);
  return ok(`${row.name} est réactivé (${statusLabel(status).toLowerCase()}).`);
}

export async function prolongerEssai(id: string, fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const days = Number(fd.get("days"));
  if (!Number.isInteger(days) || days < 1 || days > 90) return fail("Choisissez une durée entre 1 et 90 jours.");
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  if (row.t.status !== "essai") return fail("Seul un espace en période d’essai peut être prolongé.");
  const base = Math.max(Date.now(), row.t.trialEndsAt?.getTime() ?? 0);
  const ends = new Date(base + days * DAY);
  await db.update(tenant).set({ trialEndsAt: ends }).where(eq(tenant.id, id));
  await db.update(licence).set({ expiresAt: ends }).where(and(eq(licence.organizationId, id), eq(licence.status, "active"), sql`${licence.expiresAt} is not null and ${licence.expiresAt} < ${ends}`));
  await audit(g.ctx, "Prolongation de l’essai", { organizationId: id, target: row.name, meta: { jours: days, fin_precedente: row.t.trialEndsAt, nouvelle_fin: ends } });
  refresh(id);
  return ok(`Essai de ${row.name} prolongé de ${days} jour${days > 1 ? "s" : ""}, jusqu’au ${ends.toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "Indian/Reunion" })}.`);
}

/* =====================================================================
 * Modules, quotas, note
 * ===================================================================== */

export async function basculerModule(id: string, key: string, next: boolean): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  if (!isModule(key)) return fail("Module inconnu.");
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  const current = new Set(row.t.modules ?? []);
  if (next) current.add(key); else current.delete(key);
  const modules = (Object.keys(MODULES) as string[]).filter((k) => current.has(k));
  const patch: Partial<typeof tenant.$inferInsert> = { modules };
  // Boost+ ajuste le quota mensuel et le revenu.
  if (key === "boost_plus" && isPlan(row.t.plan)) {
    patch.boostQuota = planQuotas(row.t.plan, next).boostQuota;
    if (row.t.mrrCents > 0 && row.t.plan !== "reseau") patch.mrrCents = Math.max(0, row.t.mrrCents + (next ? BOOST_PLUS_PRICE_CENTS : -BOOST_PLUS_PRICE_CENTS));
  }
  await db.update(tenant).set(patch).where(eq(tenant.id, id));
  const label = MODULES[key];
  await audit(g.ctx, next ? "Activation d’un module" : "Désactivation d’un module", { organizationId: id, target: row.name, meta: { module: key, libelle: label } });
  refresh(id);
  return ok(`${label} ${next ? "activé" : "désactivé"} pour ${row.name}.`);
}

const quotaSchema = z.object({
  quotaLearners: z.coerce.number().int().min(1, "Quota d’apprenants invalide.").max(100000),
  quotaSeats: z.coerce.number().int().min(1, "Nombre de sièges invalide.").max(10000),
  boostQuota: z.coerce.number().int().min(0, "Quota Boost invalide.").max(1_000_000),
  healthScore: z.union([z.literal(""), z.coerce.number().int().min(0).max(100)]).optional(),
});

export async function modifierQuotas(id: string, fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const p = quotaSchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Valeurs invalides.");
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  const { quotaLearners, quotaSeats, boostQuota } = p.data;
  await db.update(tenant).set({ quotaLearners, quotaSeats, boostQuota }).where(eq(tenant.id, id));
  await audit(g.ctx, "Modification des quotas", {
    organizationId: id, target: row.name,
    meta: { avant: { apprenants: row.t.quotaLearners, sieges: row.t.quotaSeats, boost: row.t.boostQuota }, apres: { apprenants: quotaLearners, sieges: quotaSeats, boost: boostQuota } },
  });
  refresh(id);
  return ok(`Quotas de ${row.name} mis à jour.`);
}

export async function enregistrerNote(id: string, fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const note = String(fd.get("note") ?? "").trim().slice(0, 4000);
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  await db.update(tenant).set({ internalNote: note || null }).where(eq(tenant.id, id));
  await audit(g.ctx, "Note interne modifiée", { organizationId: id, target: row.name, meta: { longueur: note.length } });
  refresh(id);
  return ok("Note interne enregistrée.");
}

const identitySchema = z.object({
  name: z.string().trim().min(2, "Nom trop court.").max(120),
  type: z.enum(["cfa", "of", "cfa_of"]),
  city: z.string().trim().max(80).optional(),
  siret: z.string().trim().max(20).optional(),
  nda: z.string().trim().max(20).optional(),
  uai: z.string().trim().max(12).optional(),
  email: z.union([z.literal(""), z.string().trim().email("Adresse e-mail invalide.")]).optional(),
  phone: z.string().trim().max(30).optional(),
  customDomain: z.union([z.literal(""), z.string().trim().toLowerCase().regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/, "Domaine invalide.")]).optional(),
  qualiopiExpiresAt: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)]).optional(),
});

export async function modifierIdentite(id: string, fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const p = identitySchema.safeParse(Object.fromEntries(fd));
  if (!p.success) return fail(p.error.issues[0]?.message ?? "Formulaire incomplet.");
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  const d = p.data;
  await db.update(organization).set({ name: d.name }).where(eq(organization.id, id));
  await db.update(tenant).set({
    type: d.type, city: d.city || null, siret: d.siret || null, nda: d.nda || null, uai: d.uai || null,
    email: d.email || null, phone: d.phone || null, customDomain: d.customDomain || null, qualiopiExpiresAt: d.qualiopiExpiresAt || null,
  }).where(eq(tenant.id, id));
  await audit(g.ctx, "Fiche de l’espace modifiée", { organizationId: id, target: d.name, meta: { ancien_nom: row.name !== d.name ? row.name : undefined } });
  refresh(id);
  return ok("Fiche de l’espace enregistrée.");
}

/* =====================================================================
 * Accès : usurpation, invitation
 * ===================================================================== */

export async function seConnecterEnTantQue(id: string): Promise<ActionResult<{ url: string }>> {
  const g = await guard("impersonate");
  if ("denied" in g) return g.denied;
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  if (row.t.status === "suspendu") return fail("Cet espace est suspendu : réactivez-le avant d’ouvrir une session.");
  const r = await impersonateOwner(id);
  await audit(g.ctx, "Usurpation d’identité (accès support)", {
    organizationId: id, target: row.name, result: r.ok ? "ok" : "erreur",
    meta: r.ok ? { compte: r.ownerEmail, session: r.sessionId, expire: r.expiresAt } : { erreur: r.error },
  });
  if (!r.ok) return fail(r.error);
  return ok(`Session ouverte au nom de ${r.ownerName} pour 30 minutes. Elle est inscrite au journal.`, { url: r.url });
}

export async function renvoyerInvitation(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  const [owner] = await db.select({ name: user.name, email: user.email }).from(member).innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, id), eq(member.role, "owner"))).limit(1);
  if (!owner) return fail("Aucun propriétaire à inviter.");
  const res = await emails.invitation(owner.email, row.name, g.ctx.user.name, welcomeUrl(owner.email, row.slug), "propriétaire");
  await audit(g.ctx, "Invitation renvoyée au propriétaire", { organizationId: id, target: row.name, result: res.ok ? "ok" : "erreur", meta: { destinataire: owner.email } });
  if (!res.ok) return fail("L’e-mail n’a pas pu être envoyé (Resend).");
  return ok(`Invitation renvoyée à ${owner.email}${res.local ? " (boîte locale de développement)" : ""}.`);
}

/** Lien d'accueil : connexion par code à l'adresse du propriétaire, puis ouverture de l'espace. */
const welcomeUrl = (email: string, slug: string) => `${env.WEB_URL}/connexion?${new URLSearchParams({ email, espace: slug })}`;

/* =====================================================================
 * Suppression
 * ===================================================================== */

export async function supprimerEspace(id: string, confirmation?: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  if (g.ctx.role !== "superadmin") return fail("Seul un super administrateur peut supprimer un espace.");
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  if ((confirmation ?? "").trim() !== row.slug) return fail("La confirmation ne correspond pas à l’adresse de l’espace.");

  const members = await db.select({ userId: member.userId }).from(member).where(eq(member.organizationId, id));
  const userIds = [...new Set(members.map((m) => m.userId))];
  const [learners] = await db.execute<{ n: number }>(sql`select count(*)::int as n from learner where organization_id = ${id}`).then((r) => r.rows);
  const [invoices] = await db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(platformInvoice).where(eq(platformInvoice.organizationId, id));

  // Licences : supprimées si jamais activées, sinon révoquées (traçabilité des postes).
  const lics = await db.select({ id: licence.id, key: licence.key, n: sql<number>`(select count(*) from licence_activation la where la.licence_id = "licence"."id")`.mapWith(Number) })
    .from(licence).where(eq(licence.organizationId, id));
  const unused = lics.filter((l) => !l.n).map((l) => l.id);
  if (unused.length) await db.delete(licence).where(inArray(licence.id, unused));
  if (lics.length > unused.length) await db.update(licence).set({ status: "revoquee" }).where(eq(licence.organizationId, id));

  // L'organisation entraîne en cascade le tenant et toutes les données métier.
  await db.delete(organization).where(eq(organization.id, id));

  // Comptes devenus orphelins (aucun autre espace, pas de rôle plateforme).
  let removedUsers = 0;
  if (userIds.length) {
    const orphans = await db.select({ id: user.id }).from(user).where(and(
      inArray(user.id, userIds),
      sql`coalesce(${user.role}, 'user') not in ('superadmin', 'support')`,
      sql`not exists (select 1 from member m where m.user_id = "user"."id")`,
    ));
    if (orphans.length) {
      await db.delete(user).where(inArray(user.id, orphans.map((o) => o.id)));
      removedUsers = orphans.length;
    }
  }
  await audit(g.ctx, "Suppression définitive d’un espace", {
    organizationId: id, target: `${row.name} (${row.slug})`,
    meta: { offre: row.t.plan, statut: row.t.status, apprenants: learners?.n ?? 0, factures: invoices?.n ?? 0, comptes_supprimes: removedUsers, licences_supprimees: unused.length, licences_revoquees: lics.length - unused.length },
  });
  refresh();
  revalidatePath("/licences");
  revalidatePath("/revenus");
  return ok(`${row.name} a été supprimé avec toutes ses données.`);
}

/* =====================================================================
 * Actions groupées (liste des espaces)
 * ===================================================================== */

export async function actionGroupee(ids: string[], kind: "prolonger" | "suspendre" | "reactiver" | "offre", value?: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const list = ids.filter((x) => typeof x === "string").slice(0, 200);
  if (!list.length) return fail("Aucun espace sélectionné.");
  let done = 0;
  const errors: string[] = [];
  for (const id of list) {
    const fd = new FormData();
    let r: ActionResult;
    if (kind === "prolonger") { fd.set("days", value ?? "7"); r = await prolongerEssai(id, fd); }
    else if (kind === "suspendre") r = await suspendre(id);
    else if (kind === "reactiver") r = await reactiver(id);
    else {
      if (value === "reseau") return fail("L’offre Réseau se négocie espace par espace : changez-la depuis chaque fiche.");
      fd.set("plan", value ?? ""); fd.set("keepQuotas", "");
      r = await changerOffre(id, fd);
    }
    if (r.ok) done++; else errors.push(r.error);
  }
  if (!done) return fail(errors[0] ?? "Aucun espace n’a été modifié.");
  return ok(`${done} espace${done > 1 ? "s" : ""} mis à jour${errors.length ? ` ; ${errors.length} ignoré${errors.length > 1 ? "s" : ""} (${errors[0]})` : ""}.`);
}

/* =====================================================================
 * Création manuelle (assistant en 5 étapes)
 * ===================================================================== */

export async function verifierSlug(slug: string): Promise<{ ok: boolean; message: string }> {
  const g = await guard();
  if ("denied" in g) return { ok: false, message: g.denied.ok ? "" : g.denied.error };
  const s = slug.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(s)) return { ok: false, message: "Lettres minuscules, chiffres et tirets (2 à 41 caractères)." };
  const reserved = ["www", "app", "admin", "console", "api", "status", "mail", "aide", "support", "trame", "demo"];
  if (reserved.includes(s)) return { ok: false, message: "Cette adresse est réservée." };
  const [hit] = await db.select({ id: organization.id }).from(organization).where(eq(organization.slug, s)).limit(1);
  return hit ? { ok: false, message: "Cette adresse est déjà prise par un autre espace." } : { ok: true, message: "Disponible." };
}

export type SiretLookup = { ok: true; name: string; city: string | null; address: string | null; nda: string | null; type: "cfa" | "of" | "cfa_of" | null } | { ok: false; error: string };

/** Pré-remplissage depuis l'annuaire public des entreprises (api.gouv.fr, sans clé). */
export async function rechercherSiret(siret: string): Promise<SiretLookup> {
  const g = await guard();
  if ("denied" in g) return { ok: false, error: g.denied.ok ? "" : g.denied.error };
  const digits = siret.replace(/\D/g, "");
  if (digits.length !== 14) return { ok: false, error: "Le SIRET compte 14 chiffres." };
  try {
    const res = await fetch(`https://recherche-entreprises.api.gouv.fr/search?q=${digits}&page=1&per_page=1`, { signal: AbortSignal.timeout(6000), headers: { accept: "application/json" } });
    if (!res.ok) return { ok: false, error: "L’annuaire des entreprises ne répond pas, saisissez les informations à la main." };
    const json = (await res.json()) as { results?: { nom_raison_sociale?: string; nom_complet?: string; siege?: { siret?: string; libelle_commune?: string; adresse?: string }; matching_etablissements?: { siret?: string; libelle_commune?: string; adresse?: string }[]; complements?: { liste_id_organisme_formation?: string[] } }[] };
    const r = json.results?.[0];
    if (!r) return { ok: false, error: "Aucun établissement trouvé pour ce SIRET." };
    const etab = r.matching_etablissements?.find((e) => e.siret === digits) ?? r.siege;
    const nda = r.complements?.liste_id_organisme_formation?.[0] ?? null;
    const commune = etab?.libelle_commune ? COMMUNES_REUNION.find((c) => c.name.toLowerCase() === etab.libelle_commune!.toLowerCase().replace(/^st /, "saint-"))?.name ?? etab.libelle_commune : null;
    return { ok: true, name: (r.nom_raison_sociale || r.nom_complet || "").trim(), city: commune, address: etab?.adresse ?? null, nda, type: nda ? "of" : null };
  } catch {
    return { ok: false, error: "L’annuaire des entreprises ne répond pas, saisissez les informations à la main." };
  }
}

const wizardExtras = z.object({
  options: z.array(z.string()).default([]),
  sites: z.array(z.string().trim().min(1).max(80)).max(30).default([]),
  qualiopiExpiresAt: z.union([z.literal(""), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Échéance Qualiopi invalide.")]).default(""),
  seats: z.number().int().min(1, "Au moins un siège.").max(10000),
  desktop: z.number().int().min(0).max(1000),
  cycle: z.enum(["mensuel", "annuel"]).default("mensuel"),
  mrr: z.string().optional(),
  trial: z.boolean().default(true),
  customDomain: z.union([z.literal(""), z.string().trim().toLowerCase().regex(/^([a-z0-9-]+\.)+[a-z]{2,}$/, "Domaine personnalisé invalide.")]).default(""),
  simulateNeon: z.boolean().default(true),
  methods: z.array(z.enum(["otp", "google", "microsoft", "password"])).min(1, "Autorisez au moins une méthode de connexion."),
  require2fa: z.boolean().default(false),
  scheduleInvoice: z.boolean().default(true),
  phone: z.string().trim().max(30).optional(),
});
export type NewSpaceInput = z.input<typeof createTenantSchema> & z.input<typeof wizardExtras>;

async function nextInvoiceNumber(ym: string) {
  const [{ next }] = (await db.select({ next: sql<number>`coalesce(max(nullif(regexp_replace(${platformInvoice.number}, '^.*-', ''), '')::int), 0) + 1`.mapWith(Number) })
    .from(platformInvoice).where(sql`${platformInvoice.number} ~ '^TRM-[0-9]{6}-[0-9]+$'`)) as [{ next: number }];
  return `TRM-${ym}-${String(next).padStart(4, "0")}`;
}

export async function creerEspace(input: NewSpaceInput): Promise<ActionResult<{ id: string; slug: string; licenceKey: string; neon: "simulation" | "cree" | "erreur" | null }>> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const base = createTenantSchema.safeParse(input);
  if (!base.success) {
    const i = base.error.issues[0];
    const field = String(i?.path[0] ?? "");
    const msg: Record<string, string> = { name: "Raison sociale trop courte.", slug: "Adresse de l’espace invalide.", adminName: "Nom de l’administrateur requis.", adminEmail: "Adresse e-mail de l’administrateur invalide." };
    return fail(msg[field] ?? i?.message ?? "Formulaire incomplet.", field ? { [field]: msg[field] ?? i?.message ?? "" } : undefined);
  }
  const extra = wizardExtras.safeParse(input);
  if (!extra.success) return fail(extra.error.issues[0]?.message ?? "Formulaire incomplet.");
  const d = base.data;
  const x = extra.data;
  const plan = d.plan as Plan;
  const slugCheck = await verifierSlug(d.slug);
  if (!slugCheck.ok) return fail(slugCheck.message, { slug: slugCheck.message });
  const adminEmail = d.adminEmail.toLowerCase();
  const [existing] = await db.select({ id: user.id, role: user.role }).from(user).where(eq(user.email, adminEmail)).limit(1);
  if (existing && (existing.role === "superadmin" || existing.role === "support")) return fail("Cette adresse appartient à un compte de la console : choisissez l’adresse de l’administrateur du centre.");

  const options = x.options.filter((o) => (OPTION_KEYS as string[]).includes(o));
  const boostPlus = options.includes("boost_plus");
  const q = planQuotas(plan, boostPlus);
  const custom = amountCents(x.mrr);
  if (plan === "reseau" && !(custom > 0)) return fail("Indiquez le montant mensuel négocié pour l’offre Réseau.");
  const monthly = plan === "reseau" ? custom : PLANS[plan].priceCents + (boostPlus && plan !== "essai" ? BOOST_PLUS_PRICE_CENTS : 0);
  const trialDays = plan === "essai" ? Math.max(d.trialDays, 1) : x.trial ? d.trialDays : 0;
  const inTrial = trialDays > 0;
  const now = new Date();
  const trialEndsAt = inTrial ? new Date(now.getTime() + trialDays * DAY) : null;
  const orgId = crypto.randomUUID();
  const licenceKey = generateLicenceKey();
  const city = d.city?.trim() || null;
  const sites = [...new Set([...(city ? [city] : []), ...x.sites])];

  let userId = existing?.id ?? null;
  const userCreated = !userId;
  try {
    await db.transaction(async (tx) => {
      if (!userId) {
        userId = crypto.randomUUID();
        await tx.insert(user).values({ id: userId, name: d.adminName, email: adminEmail, emailVerified: false, role: "user", phone: x.phone || null, createdAt: now, updatedAt: now });
      }
      await tx.insert(organization).values({
        id: orgId, name: d.name, slug: d.slug, createdAt: now,
        metadata: JSON.stringify({ creePar: "console", facturation: x.cycle, connexion: { methodes: x.methods, doubleFacteur: x.require2fa } }),
      });
      await tx.insert(tenant).values({
        id: orgId, type: d.type, plan, status: inTrial ? "essai" : "actif", hosting: d.hosting,
        siret: d.siret?.trim() || null, nda: d.nda?.trim() || null, uai: d.type !== "of" ? d.uai?.trim() || null : null,
        city, email: adminEmail, phone: x.phone || null, customDomain: x.customDomain || null,
        qualiopiExpiresAt: x.qualiopiExpiresAt || null, trialEndsAt,
        quotaLearners: q.quotaLearners, quotaSeats: Math.max(x.seats, 1), boostQuota: q.boostQuota,
        mrrCents: inTrial ? 0 : monthly, modules: planModules(plan, options), healthScore: null,
      });
      if (sites.length) await tx.insert(site).values(sites.map((s, i) => ({ organizationId: orgId, name: i === 0 ? `Siège — ${s}` : s, city: s, isHeadquarters: i === 0 })));
      await tx.insert(member).values({ id: crypto.randomUUID(), organizationId: orgId, userId: userId!, role: "owner", createdAt: now });
      // Invitation tracée (acceptée d'office : l'adhésion « owner » existe déjà).
      await tx.insert(invitation).values({ id: crypto.randomUUID(), organizationId: orgId, email: adminEmail, role: "owner", status: "accepted", expiresAt: new Date(now.getTime() + 7 * DAY), createdAt: now, inviterId: g.ctx.user.id });
      await tx.insert(licence).values({
        key: licenceKey, organizationId: orgId, plan: plan === "essai" ? "pro" : plan, seats: Math.max(x.seats, 1), maxActivations: x.desktop,
        status: "active", channel: "direct", batchLabel: "Création manuelle (console)",
        expiresAt: trialEndsAt ?? new Date(now.getTime() + (x.cycle === "annuel" ? 365 : 31) * DAY),
      });
      if (inTrial && x.scheduleInvoice && monthly > 0) {
        const due = trialEndsAt!.toISOString().slice(0, 10);
        const amount = x.cycle === "annuel" ? monthly * 10 : monthly;
        await tx.insert(platformInvoice).values({
          organizationId: orgId, number: await nextInvoiceNumber(due.slice(0, 7).replace("-", "")),
          label: `Abonnement ${planLabel(plan)}${boostPlus ? " + Boost+" : ""} — ${x.cycle === "annuel" ? "annuel" : "mensuel"}`,
          amountCents: amount, status: "en_attente", method: "sepa", dueAt: due,
        });
      }
    });
  } catch (e) {
    const m = String((e as Error).message);
    if (m.includes("organization_slug") || m.includes("slug")) return fail("Cette adresse vient d’être prise par un autre espace.", { slug: "Adresse déjà prise." });
    console.error("[console] création d'espace", e);
    return fail("La création a échoué, rien n’a été enregistré. Réessayez.");
  }

  // Hébergement dédié : projet Neon (simulation hors production).
  let neon: "simulation" | "cree" | "erreur" | null = null;
  let neonMeta: Record<string, unknown> | null = null;
  if (d.hosting === "dedie") {
    const r = await provisionNeonProject(d.slug, { simulate: x.simulateNeon || neonSimulation() });
    neonMeta = { requete: r.request, simulation: r.ok && r.simulated };
    if (r.ok && !r.simulated) {
      await db.update(tenant).set({ neonProjectId: r.projectId }).where(eq(tenant.id, orgId));
      neon = "cree";
      neonMeta.projet = r.projectId;
    } else if (r.ok) neon = "simulation";
    else { neon = "erreur"; neonMeta.erreur = r.error; }
  }

  let mailed: { ok: boolean; local?: boolean } | null = null;
  if (d.sendInvite) mailed = await emails.invitation(adminEmail, d.name, g.ctx.user.name, welcomeUrl(adminEmail, d.slug), "propriétaire");

  await audit(g.ctx, inTrial ? "Création manuelle d’un espace d’essai" : `Création manuelle d’un espace (offre ${planLabel(plan)})`, {
    organizationId: orgId, target: `${d.name} (${d.slug})`,
    meta: {
      offre: plan, type: d.type, hebergement: d.hosting, essai_jours: trialDays, options, licence: licenceKey, mrr: inTrial ? 0 : monthly, facturation: x.cycle,
      administrateur: adminEmail, compte_cree: userCreated, invitation: mailed ? (mailed.ok ? "envoyee" : "echec") : "non", ...(neonMeta ? { neon: neonMeta } : {}),
    },
  });
  if (neon === "cree" || neon === "erreur") await audit(g.ctx, neon === "cree" ? "Projet Neon dédié créé" : "Échec de création du projet Neon", { organizationId: orgId, target: d.slug, result: neon === "cree" ? "ok" : "erreur", meta: neonMeta ?? undefined });

  refresh();
  revalidatePath("/licences");
  const parts = [`Espace ${d.name} créé`];
  if (mailed) parts.push(mailed.ok ? `invitation envoyée à ${adminEmail}${mailed.local ? " (boîte locale)" : ""}` : "l’invitation n’a pas pu partir");
  if (neon === "simulation") parts.push("projet Neon simulé");
  if (neon === "erreur") parts.push("le projet Neon n’a pas pu être créé");
  return ok(`${parts.join(" ; ")}.`, { id: orgId, slug: d.slug, licenceKey, neon });
}

/** Provisionne un projet Neon dédié pour un espace mutualisé (simulation hors production). */
export async function provisionnerNeon(id: string): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;
  const row = await loadTenant(id);
  if (!row) return fail("Espace introuvable.");
  if (row.t.neonProjectId) return fail("Cet espace dispose déjà d’un projet Neon dédié.");
  const r = await provisionNeonProject(row.slug);
  if (r.ok && !r.simulated) await db.update(tenant).set({ hosting: "dedie", neonProjectId: r.projectId }).where(eq(tenant.id, id));
  await audit(g.ctx, r.ok && r.simulated ? "Projet Neon dédié (simulation)" : r.ok ? "Projet Neon dédié créé" : "Échec de création du projet Neon", {
    organizationId: id, target: row.name, result: r.ok ? "ok" : "erreur",
    meta: { requete: r.request, ...(r.ok && !r.simulated ? { projet: r.projectId } : {}), ...(!r.ok ? { erreur: r.error } : {}) },
  });
  refresh(id);
  if (!r.ok) return fail(`Neon : ${r.error}`);
  if (r.simulated) return ok("Simulation : la requête de création du projet Neon a été construite et inscrite au journal, sans appel réel. La migration des données reste à planifier.");
  return ok(`Projet Neon ${r.projectId} créé. La migration des données reste à planifier.`);
}
