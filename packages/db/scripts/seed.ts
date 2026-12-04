/**
 * Données de démonstration de trame (centres fictifs à La Réunion).
 * Usage : pnpm db:seed            (refuse si les données existent déjà)
 *         pnpm db:seed -- --force (efface d'abord les données de démo)
 *
 * Mot de passe de tous les comptes de démo : DEMO_PASSWORD (.env.local), sinon « trame-demo ».
 */
import {
  COMMUNES_REUNION, DEFAULT_MODULES, FIL_KEYS, OPCOS, PLANS, QUALIOPI_INDICATORS,
  generateLicenceKey, indicatorsFor, slugify, type FilStepKey, type Plan,
} from "@trame/core";
import { env } from "@trame/env";
import { hashPassword } from "better-auth/crypto";
import { inArray } from "drizzle-orm";
import { closeDb, getDb } from "../src/index";
import { sessionLabel } from "./seed-labels";
import * as s from "../src/schema";

const db = getDb();
const force = process.argv.includes("--force");
const PASSWORD = process.env.DEMO_PASSWORD?.trim() || "trame-demo";

/* ---------- Aléatoire déterministe ---------- */
let seed = 20261204;
function rnd(): number {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)] as T;
const chance = (p: number) => rnd() < p;
const uid = () => crypto.randomUUID();

/* ---------- Dates (heure de La Réunion, UTC+4) ---------- */
const NOW = new Date();
const DAY = 86_400_000;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
const ymd = (d: Date) => new Date(d.getTime() + 4 * 3600_000).toISOString().slice(0, 10);
const at = (dateYmd: string, hhmm: string) => new Date(`${dateYmd}T${hhmm}:00+04:00`);
function mondayOf(d: Date): Date {
  const local = new Date(d.getTime() + 4 * 3600_000);
  const dow = (local.getUTCDay() + 6) % 7;
  return addDays(new Date(`${local.toISOString().slice(0, 10)}T00:00:00+04:00`), -dow);
}

/* ---------- Noms ---------- */
const FIRST = ["Kévin", "Mélissa", "Jordan", "Laura", "Dylan", "Océane", "Anthony", "Chloé", "Mathéo", "Inès", "Noah", "Léa", "Enzo", "Manon", "Yanis", "Emma", "Lucas", "Jade", "Nathan", "Camille", "Ryan", "Sarah", "Tom", "Maeva", "Kylian", "Anaïs", "Teddy", "Mégane", "Loïc", "Cindy", "Ilan", "Zoé", "Gaël", "Aurélie", "Johan", "Priscilla", "Rémi", "Vanessa", "Steeve", "Nadia"];
const LAST = ["Payet", "Hoarau", "Grondin", "Fontaine", "Rivière", "Técher", "Boyer", "Robert", "Maillot", "Nativel", "Lebon", "Dijoux", "Turpin", "Valentin", "Ethève", "Lauret", "Mussard", "Picard", "Sautron", "Bègue", "Clain", "Gonthier", "Morel", "Ramassamy", "Moutoussamy", "Pothin", "Cadet", "Hoareau", "Lan-Wa", "Damour", "Barret", "Chane-Pane", "Bénard", "Gigan", "Vitry", "Ah-Hot", "Fontaine", "Sinapin", "Mondon", "Abdallah"];
const SECTORS = ["Commerce", "Hôtellerie-restauration", "BTP", "Santé", "Numérique", "Transport-logistique", "Services à la personne", "Industrie agroalimentaire"];
const COMPANY_NAMES = [
  "Run Market", "Ti Bazar Distribution", "Lagon Hôtel & Spa", "Cases Créoles Immobilier", "Batimax Océan Indien", "Clinique des Flamboyants",
  "Kaz Numérik", "Transports Sud Express", "Boulangerie Ti Pain", "Pharmacie du Barachois", "Volcan Logistique", "Austral Bureautique",
  "Saveurs Péi", "Garage Piton Auto", "Hôtel Le Récif", "Pépinières du Tampon", "Océan Assurances", "Domicile Services Réunion",
  "Cimenterie de l'Est", "Agence Web Zarlor", "Supermarché Les Badamiers", "Café Bourbon", "Électricité Leu", "Imprimerie Dionysienne",
];

/* =====================================================================
 * Configuration des espaces de démo
 * ===================================================================== */
type TenantSpec = {
  slug: string; name: string; type: "cfa" | "of" | "cfa_of"; plan: Plan; status: string; city: string;
  learners: number; tagline: string; owner: { name: string; email: string }; createdDaysAgo: number; health: number;
};
const TENANTS: TenantSpec[] = [
  { slug: "lekol-pro", name: "Lékol Pro", type: "cfa", plan: "pro", status: "actif", city: "Saint-Denis", learners: 140, tagline: "Le CFA des métiers du commerce, de la gestion et du numérique", owner: { name: "Murielle Payet", email: "direction@lekol.re" }, createdDaysAgo: 420, health: 92 },
  { slug: "kour-formation", name: "Kour Formation", type: "of", plan: "essentiel", status: "actif", city: "Saint-Pierre", learners: 46, tagline: "Formations courtes pour adultes dans le Sud", owner: { name: "Jean-Marc Hoarau", email: "direction@kour.re" }, createdDaysAgo: 300, health: 78 },
  { slug: "batisud", name: "Batisud Apprentissage", type: "cfa", plan: "pro", status: "impaye", city: "Le Port", learners: 64, tagline: "Les métiers du bâtiment en alternance", owner: { name: "Patrick Grondin", email: "direction@batisud.re" }, createdDaysAgo: 250, health: 41 },
  { slug: "oi-sante", name: "Océan Indien Santé Formation", type: "cfa_of", plan: "reseau", status: "actif", city: "Saint-Paul", learners: 90, tagline: "Former les soignants de demain", owner: { name: "Dr Sandrine Técher", email: "direction@oisante.re" }, createdDaysAgo: 520, health: 88 },
  { slug: "ti-pas-conseil", name: "Ti Pas Conseil", type: "of", plan: "essai", status: "essai", city: "Saint-Benoît", learners: 12, tagline: "Accompagner chaque projet, pas à pas", owner: { name: "Nadia Ramassamy", email: "direction@tipas.re" }, createdDaysAgo: 9, health: 63 },
  { slug: "fanal-digital", name: "Fanal Digital Académie", type: "of", plan: "essentiel", status: "suspendu", city: "Saint-André", learners: 18, tagline: "Le numérique accessible à tous", owner: { name: "Steeve Boyer", email: "direction@fanal.re" }, createdDaysAgo: 380, health: 22 },
];

type FormationSpec = { title: string; domain: string; level: number | null; kind: "apprentissage" | "continue" | "les_deux"; hours: number; label: string; rncp?: string; certifier?: string; price?: number; fundings: string[]; blocks: string[] };
const FORMATIONS: Record<string, FormationSpec[]> = {
  "lekol-pro": [
    { title: "BTS Management Commercial Opérationnel", domain: "Commerce", level: 5, kind: "apprentissage", hours: 1350, label: "2 ans", rncp: "RNCP38368", certifier: "Ministère de l'Éducation nationale", fundings: ["opco", "apprentissage"], blocks: ["Développer la relation client", "Animer et dynamiser l'offre commerciale", "Gérer l'unité commerciale", "Manager l'équipe commerciale"] },
    { title: "BTS Négociation et Digitalisation de la Relation Client", domain: "Commerce", level: 5, kind: "apprentissage", hours: 1350, label: "2 ans", rncp: "RNCP38368", certifier: "Ministère de l'Éducation nationale", fundings: ["opco", "apprentissage"], blocks: ["Relation client et négociation-vente", "Relation client à distance et digitalisation", "Relation client et animation de réseaux"] },
    { title: "BTS Gestion de la PME", domain: "Gestion", level: 5, kind: "apprentissage", hours: 1350, label: "2 ans", rncp: "RNCP38362", certifier: "Ministère de l'Éducation nationale", fundings: ["opco", "apprentissage"], blocks: ["Gérer la relation avec les clients et fournisseurs", "Participer à la gestion des risques", "Gérer le personnel", "Soutenir le fonctionnement de la PME"] },
    { title: "Titre Pro Développeur Web et Web Mobile", domain: "Numérique", level: 5, kind: "les_deux", hours: 910, label: "12 mois", rncp: "RNCP37674", certifier: "Ministère du Travail", price: 890000, fundings: ["opco", "apprentissage", "cpf", "region"], blocks: ["Développer la partie front-end", "Développer la partie back-end"] },
    { title: "Bachelor Responsable du Développement Commercial", domain: "Commerce", level: 6, kind: "apprentissage", hours: 550, label: "1 an", rncp: "RNCP37849", certifier: "CCI France", fundings: ["opco", "apprentissage"], blocks: ["Élaborer la stratégie commerciale", "Piloter l'activité commerciale", "Manager une équipe"] },
    { title: "Titre Pro Assistant de Direction", domain: "Gestion", level: 5, kind: "les_deux", hours: 805, label: "10 mois", rncp: "RNCP35349", certifier: "Ministère du Travail", price: 720000, fundings: ["opco", "apprentissage", "cpf", "france_travail"], blocks: ["Assister le dirigeant", "Gérer le traitement de l'information", "Assister dans la gestion RH"] },
    { title: "CAP Équipier Polyvalent du Commerce", domain: "Commerce", level: 3, kind: "apprentissage", hours: 800, label: "2 ans", rncp: "RNCP34945", certifier: "Ministère de l'Éducation nationale", fundings: ["opco", "apprentissage"], blocks: ["Recevoir et suivre les commandes", "Mettre en valeur les produits", "Conseiller et accompagner le client"] },
    { title: "Initiation à l'IA générative en entreprise", domain: "Numérique", level: null, kind: "continue", hours: 14, label: "2 jours", price: 59000, fundings: ["opco", "entreprise", "cpf"], blocks: ["Comprendre l'IA générative", "Usages métiers et limites"] },
  ],
  "kour-formation": [
    { title: "Sauveteur Secouriste du Travail", domain: "Sécurité", level: null, kind: "continue", hours: 14, label: "2 jours", price: 28000, fundings: ["opco", "entreprise"], blocks: ["Intervenir face à une situation d'accident", "Prévention des risques"] },
    { title: "Anglais professionnel — TOEIC", domain: "Langues", level: null, kind: "continue", hours: 40, label: "8 semaines", price: 120000, fundings: ["cpf", "opco"], blocks: ["Communication orale", "Écrits professionnels"] },
    { title: "Excel perfectionnement", domain: "Bureautique", level: null, kind: "continue", hours: 21, label: "3 jours", price: 69000, fundings: ["cpf", "opco", "entreprise"], blocks: ["Tableaux croisés dynamiques", "Fonctions avancées"] },
  ],
  batisud: [
    { title: "CAP Maçon", domain: "BTP", level: 3, kind: "apprentissage", hours: 800, label: "2 ans", rncp: "RNCP34852", certifier: "Ministère de l'Éducation nationale", fundings: ["opco", "apprentissage"], blocks: ["Réaliser des ouvrages courants", "Organiser son poste de travail"] },
    { title: "BP Électricien", domain: "BTP", level: 4, kind: "apprentissage", hours: 1100, label: "2 ans", rncp: "RNCP35428", certifier: "Ministère de l'Éducation nationale", fundings: ["opco", "apprentissage"], blocks: ["Préparer une installation", "Réaliser et mettre en service"] },
  ],
  "oi-sante": [
    { title: "Diplôme d'État d'Aide-Soignant", domain: "Santé", level: 4, kind: "les_deux", hours: 1540, label: "12 mois", rncp: "RNCP35830", certifier: "Ministère de la Santé", price: 680000, fundings: ["region", "opco", "apprentissage"], blocks: ["Accompagnement de la personne", "Évaluation de l'état clinique", "Soins en situation", "Relation et communication"] },
    { title: "Titre Pro Secrétaire Assistant Médico-Social", domain: "Santé", level: 4, kind: "les_deux", hours: 840, label: "10 mois", rncp: "RNCP36805", certifier: "Ministère du Travail", price: 650000, fundings: ["cpf", "france_travail", "apprentissage"], blocks: ["Assurer les travaux courants de secrétariat", "Assurer l'accueil et le suivi administratif des patients"] },
  ],
  "ti-pas-conseil": [
    { title: "Bilan de compétences", domain: "Orientation", level: null, kind: "continue", hours: 24, label: "6 semaines", price: 150000, fundings: ["cpf"], blocks: ["Phase préliminaire", "Phase d'investigation", "Phase de conclusion"] },
  ],
  "fanal-digital": [
    { title: "Les bases du numérique", domain: "Numérique", level: null, kind: "continue", hours: 35, label: "5 jours", price: 45000, fundings: ["cpf", "region"], blocks: ["Utiliser un ordinateur", "Naviguer en sécurité"] },
  ],
};

/** Notes par bloc dont la moyenne vaut exactement `avg` (cohérence relevé / PV). */
function balancedBlocks(blocks: string[], avg: number) {
  const raw = blocks.map(() => int(-3, 3));
  const mean = raw.reduce((a, b) => a + b, 0) / raw.length;
  return blocks.map((b, i) => {
    const sc = Math.round(Math.max(0, Math.min(20, avg + raw[i]! - mean)) * 2) / 2;
    return { block: b, score: sc, validated: sc >= 10 };
  });
}

/* Répartition sur le Fil (proportions). */
const FIL_WEIGHTS: Record<FilStepKey, number> = {
  decouverte: 0.08, preinscription: 0.1, candidature: 0.13, admission: 0.08, entreprise: 0.09, contrat: 0.06, formation: 0.36, examen: 0.06, certification: 0.04,
};
function distribute(n: number): FilStepKey[] {
  const out: FilStepKey[] = [];
  for (const k of FIL_KEYS) for (let i = 0; i < Math.round(n * FIL_WEIGHTS[k]); i++) out.push(k);
  while (out.length < n) out.push("formation");
  return out.slice(0, n);
}

async function insertMany<T extends Record<string, unknown>>(table: Parameters<typeof db.insert>[0], rows: T[], size = 400) {
  for (let i = 0; i < rows.length; i += size) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await db.insert(table).values(rows.slice(i, i + size) as any);
  }
}

/* =====================================================================
 * Exécution
 * ===================================================================== */
async function main() {
  console.log(`→ Données de démo sur la base ${env.isLocalDb ? "locale" : "Neon"}…`);
  const slugs = TENANTS.map((t) => t.slug);
  const existing = await db.select({ id: s.organization.id }).from(s.organization).where(inArray(s.organization.slug, slugs));
  if (existing.length) {
    if (!force) {
      console.log("✓ Les données de démo existent déjà (relancez avec --force pour les recréer).");
      return;
    }
    console.log("  suppression des anciennes données de démo…");
    await db.delete(s.organization).where(inArray(s.organization.id, existing.map((e) => e.id)));
    const demoEmails = await db.select({ id: s.user.id, email: s.user.email }).from(s.user);
    const ids = demoEmails.filter((u) => /@(trame|lekol|kour|batisud|oisante|tipas|fanal|demo\.trame)\.re$/.test(u.email)).map((u) => u.id);
    if (ids.length) await db.delete(s.user).where(inArray(s.user.id, ids));
    for (const t of [s.licence, s.auditLog, s.announcement, s.featureFlag, s.aiUsage, s.cycloneAlert, s.pageView]) await db.delete(t);
  }

  const hash = await hashPassword(PASSWORD);
  const users: (typeof s.user.$inferInsert)[] = [];
  const accounts: (typeof s.account.$inferInsert)[] = [];
  function addUser(name: string, email: string, role = "user", createdAt = NOW): string {
    const id = uid();
    users.push({ id, name, email: email.toLowerCase(), emailVerified: true, role, createdAt, updatedAt: createdAt });
    accounts.push({ id: uid(), accountId: id, providerId: "credential", userId: id, password: hash, createdAt, updatedAt: createdAt });
    return id;
  }

  /* ---------- Équipe trame ---------- */
  const superAdmins = Array.from(new Set(["admin@trame.re", ...env.SUPERADMIN_EMAILS]));
  const superAdminIds = superAdmins.map((email, i) => addUser(i === 0 ? "Équipe trame" : email.split("@")[0]!, email, "superadmin", addDays(NOW, -600)));
  const supportId = addUser("Support trame", "support@trame.re", "support", addDays(NOW, -500));

  const members: (typeof s.member.$inferInsert)[] = [];
  const orgIds: Record<string, string> = {};
  const learnerUserLinks: Array<{ orgSlug: string; email: string; name: string; role: string; userId: string }> = [];

  for (const t of TENANTS) {
    const orgId = uid();
    orgIds[t.slug] = orgId;
    const created = addDays(NOW, -t.createdDaysAgo);
    const ownerId = addUser(t.owner.name, t.owner.email, "user", created);
    members.push({ id: uid(), organizationId: orgId, userId: ownerId, role: "owner", createdAt: created });
    if (t.slug === "lekol-pro") {
      const staff: Array<[string, string, string]> = [
        ["Fabrice Hoarau", "pedagogie@lekol.re", "pedagogie"],
        ["Sophie Lebon", "entreprises@lekol.re", "relations_entreprises"],
        ["Aline Grondin", "scolarite@lekol.re", "scolarite"],
        ["Thierry Nativel", "qualite@lekol.re", "qualite"],
        ["Marie-Claire Dijoux", "handicap@lekol.re", "handicap"],
        ["David Rivière", "formateur@lekol.re", "formateur"],
        ["Christelle Maillot", "formatrice2@lekol.re", "formateur"],
      ];
      for (const [name, email, role] of staff) {
        const id = addUser(name, email, "user", addDays(created, 3));
        members.push({ id: uid(), organizationId: orgId, userId: id, role, createdAt: addDays(created, 3) });
        learnerUserLinks.push({ orgSlug: t.slug, email, name, role, userId: id });
      }
      for (const [name, email, role] of [["Kévin Payet", "apprenant@lekol.re", "apprenant"], ["Jean-Luc Boyer", "tuteur@lekol.re", "tuteur"], ["Océane Fontaine", "candidat@lekol.re", "candidat"]] as const) {
        const id = addUser(name, email, "user", addDays(NOW, -60));
        members.push({ id: uid(), organizationId: orgId, userId: id, role, createdAt: addDays(NOW, -60) });
        learnerUserLinks.push({ orgSlug: t.slug, email, name, role, userId: id });
      }
    } else {
      const trainerEmail = `formateur@${t.owner.email.split("@")[1]}`;
      const id = addUser(`${pick(FIRST)} ${pick(LAST)}`, trainerEmail, "user", addDays(created, 5));
      members.push({ id: uid(), organizationId: orgId, userId: id, role: "formateur", createdAt: addDays(created, 5) });
      learnerUserLinks.push({ orgSlug: t.slug, email: trainerEmail, name: "", role: "formateur", userId: id });
    }

    await db.insert(s.organization).values({ id: orgId, name: t.name, slug: t.slug, createdAt: created });
    const p = PLANS[t.plan];
    await db.insert(s.tenant).values({
      id: orgId, type: t.type, plan: t.plan, status: t.status, hosting: t.plan === "reseau" ? "dedie" : "mutualise",
      siret: `${int(100, 999)} ${int(100, 999)} ${int(100, 999)} 000${int(10, 99)}`, nda: `98 97 ${int(10000, 99999)} 97`,
      uai: t.type !== "of" ? `9740${int(100, 999)}${String.fromCharCode(65 + int(0, 25))}` : null,
      city: t.city, address: `${int(1, 120)} rue ${pick(["de Paris", "Jean Chatel", "du Général de Gaulle", "Juliette Dodu", "Marius et Ary Leblond", "des Bons Enfants"])}, ${t.city}`,
      phone: `0262 ${int(10, 99)} ${int(10, 99)} ${int(10, 99)}`, email: `contact@${t.owner.email.split("@")[1]}`, website: `https://${t.owner.email.split("@")[1]}`,
      tagline: t.tagline, brandColor: t.slug === "lekol-pro" ? "#6D28D9" : null,
      qualiopiExpiresAt: t.plan === "essai" ? null : ymd(addDays(NOW, int(120, 900))), nextAuditAt: ymd(addDays(NOW, t.slug === "lekol-pro" ? 38 : int(60, 400))),
      trialEndsAt: t.status === "essai" ? addDays(NOW, 5) : null,
      quotaLearners: p.learners || 2000, quotaSeats: p.seats || 200, boostQuota: p.boost || 30000,
      mrrCents: t.plan === "reseau" ? 129000 : t.status === "essai" ? 0 : p.priceCents,
      modules: t.plan === "reseau" ? [...DEFAULT_MODULES.pro, "boost_plus", "marque_blanche", "api"] : DEFAULT_MODULES[t.plan],
      referents: { handicap: t.slug === "lekol-pro" ? "Marie-Claire Dijoux" : t.owner.name, qualite: t.slug === "lekol-pro" ? "Thierry Nativel" : t.owner.name },
      healthScore: t.health, internalNote: t.status === "impaye" ? "Relance n°2 envoyée, rappel prévu avec la direction." : null, createdAt: created,
    });
  }
  await insertMany(s.user, users);
  await insertMany(s.account, accounts);
  await insertMany(s.member, members);
  console.log(`  ${users.length} comptes, ${TENANTS.length} espaces`);

  /* ---------- Données métier par espace ---------- */
  for (const t of TENANTS) {
    await seedTenant(t, orgIds[t.slug]!, learnerUserLinks.filter((l) => l.orgSlug === t.slug));
  }

  /* ---------- Plateforme ---------- */
  await seedPlatform(orgIds, superAdminIds[0]!, supportId);
  console.log(`✓ Données de démo prêtes. Mot de passe de tous les comptes : ${process.env.DEMO_PASSWORD?.trim() ? "celui de DEMO_PASSWORD (.env.local)" : "trame-demo"}`);
}

/* =====================================================================
 * Un espace
 * ===================================================================== */
async function seedTenant(t: TenantSpec, orgId: string, links: Array<{ email: string; name: string; role: string; userId: string }>) {
  const isLekol = t.slug === "lekol-pro";
  const trainerLinks = links.filter((l) => l.role === "formateur");
  const trainerNames = isLekol ? ["David Rivière", "Christelle Maillot", "Fabrice Hoarau"] : [`${pick(FIRST)} ${pick(LAST)}`];

  /* Sites et salles */
  const sites = [{ id: uid(), organizationId: orgId, name: `Site de ${t.city}`, city: t.city, isHeadquarters: true }];
  if (isLekol) sites.push({ id: uid(), organizationId: orgId, name: "Antenne Sud", city: "Saint-Pierre", isHeadquarters: false });
  await insertMany(s.site, sites);
  const rooms = sites.flatMap((site, si) => Array.from({ length: isLekol ? 4 : 2 }, (_, i) => ({
    id: uid(), organizationId: orgId, siteId: site.id, name: si === 0 ? `Salle ${["Vanille", "Letchis", "Tamarin", "Goyavier"][i]}` : `Salle ${["Piton", "Cascade"][i] ?? i + 1}`, capacity: int(14, 28),
  })));
  await insertMany(s.room, rooms);

  /* Formations */
  const specs = FORMATIONS[t.slug] ?? [];
  const formations = specs.map((f, i) => ({
    id: uid(), organizationId: orgId, slug: slugify(f.title), title: f.title,
    subtitle: f.kind === "apprentissage" ? "En alternance" : f.kind === "continue" ? "Formation continue" : "Alternance ou formation continue",
    kind: f.kind, domain: f.domain, level: f.level, rncpCode: f.rncp ?? null, certifier: f.certifier ?? null,
    durationHours: f.hours, durationLabel: f.label, rhythm: f.kind === "continue" ? "Temps plein" : "2 jours au centre / 3 jours en entreprise",
    objectives: f.blocks.map((b) => `Être capable de : ${b.toLowerCase()}`),
    prerequisites: f.level && f.level >= 5 ? "Baccalauréat ou titre de niveau 4" : "Aucun prérequis",
    audience: f.kind === "continue" ? "Salariés, demandeurs d'emploi, indépendants" : "Jeunes de 16 à 29 ans révolus (sans limite d'âge pour les personnes en situation de handicap)",
    programme: f.blocks.map((b) => ({ title: b, hours: Math.round(f.hours / f.blocks.length), skills: ["Analyser la situation", "Mettre en œuvre", "Évaluer le résultat"] })),
    methods: "Cours en petits groupes, mises en situation, plateforme en ligne, suivi individualisé.",
    evaluationMethods: "Contrôle continu, études de cas, épreuves certificatives.",
    accessDelay: f.kind === "continue" ? "Entrée sous 15 jours" : "Inscriptions de février à septembre, entrée en septembre",
    accessibility: "Locaux accessibles aux personnes à mobilité réduite. Référent handicap joignable pour tout aménagement.",
    outcomes: "Poursuite d'études ou insertion professionnelle directe.",
    priceCents: f.price ?? null, priceLabel: f.price ? null : "Prise en charge à 100 % par l'OPCO",
    fundings: f.fundings, siteIds: sites.map((x) => x.id),
    indicators: { reussite: int(78, 97), satisfaction: int(84, 98), insertion: int(70, 92), abandon: int(2, 12), annee: 2025 },
    published: true, featured: i < 2,
  }));
  await insertMany(s.formation, formations);

  /* Sessions : promo en cours (2025-2027 ou 2026), promo à venir */
  const sessions: (typeof s.trainingSession.$inferInsert)[] = [];
  for (const f of formations) {
    const spec = specs[formations.indexOf(f)]!;
    if (spec.kind === "continue") {
      sessions.push({ id: uid(), organizationId: orgId, formationId: f.id, name: `${f.title} — ${pick(["novembre", "décembre"])} 2026`, siteId: sites[0]!.id, startDate: ymd(addDays(NOW, -20)), endDate: ymd(addDays(NOW, 25)), capacity: 12, status: "en_cours", referentUserId: trainerLinks[0]?.userId ?? null });
      sessions.push({ id: uid(), organizationId: orgId, formationId: f.id, name: `${f.title} — février 2027`, siteId: sites[0]!.id, startDate: "2027-02-08", endDate: "2027-03-19", capacity: 12, status: "ouverte" });
    } else {
      const short = sessionLabel(f.title);
      sessions.push({ id: uid(), organizationId: orgId, formationId: f.id, name: `${short} 2025-2027`, siteId: sites[0]!.id, startDate: "2025-09-08", endDate: "2027-06-30", capacity: 20, status: "en_cours", referentUserId: trainerLinks[0]?.userId ?? null });
      sessions.push({ id: uid(), organizationId: orgId, formationId: f.id, name: `${short} 2026-2028`, siteId: sites[sites.length - 1]!.id, startDate: "2026-09-07", endDate: "2028-06-30", capacity: 20, status: "en_cours", referentUserId: trainerLinks[1]?.userId ?? trainerLinks[0]?.userId ?? null });
      sessions.push({ id: uid(), organizationId: orgId, formationId: f.id, name: `${short} 2027-2029`, siteId: sites[0]!.id, startDate: "2027-09-06", endDate: "2029-06-30", capacity: 22, status: "ouverte" });
    }
  }
  await insertMany(s.trainingSession, sessions);
  const runningSessions = sessions.filter((x) => x.status === "en_cours");
  const openSessions = sessions.filter((x) => x.status === "ouverte");

  /* Entreprises et tuteurs */
  const companies = Array.from({ length: isLekol ? 22 : Math.max(4, Math.round(t.learners / 8)) }, (_, i) => {
    const commune = pick(COMMUNES_REUNION);
    const name = COMPANY_NAMES[(i + t.slug.length) % COMPANY_NAMES.length]!;
    return {
      id: uid(), organizationId: orgId, name, siret: `${int(300, 899)} ${int(100, 999)} ${int(100, 999)} 000${int(10, 99)}`,
      city: commune.name, sector: pick(SECTORS), opco: pick(OPCOS), contactName: `${pick(FIRST)} ${pick(LAST)}`,
      email: `rh@${slugify(name)}.re`, phone: `0262 ${int(10, 99)} ${int(10, 99)} ${int(10, 99)}`, partner: chance(0.8),
    };
  });
  await insertMany(s.company, companies);
  const tutorLink = links.find((l) => l.role === "tuteur");
  const tutors = companies.map((c, i) => {
    const [first, last] = i === 0 && tutorLink ? tutorLink.name.split(" ") : [pick(FIRST), pick(LAST)];
    return {
      id: uid(), organizationId: orgId, companyId: c.id, userId: i === 0 && tutorLink ? tutorLink.userId : null,
      firstName: first!, lastName: last!, email: i === 0 && tutorLink ? tutorLink.email : `${slugify(first!)}.${slugify(last!)}@${slugify(c.name)}.re`,
      phone: `0692 ${int(10, 99)} ${int(10, 99)} ${int(10, 99)}`, jobTitle: pick(["Responsable de magasin", "Gérant", "Cheffe d'équipe", "Directeur adjoint", "Responsable RH"]),
    };
  });
  await insertMany(s.tutor, tutors);

  /* Apprenants sur le Fil */
  const steps = distribute(t.learners);
  const learnerLink = links.find((l) => l.role === "apprenant");
  const candidatLink = links.find((l) => l.role === "candidat");
  const learners: (typeof s.learner.$inferInsert)[] = [];
  const usedEmails = new Set<string>();
  steps.forEach((step, i) => {
    let first = pick(FIRST), last = pick(LAST);
    let userId: string | null = null;
    let email = "";
    let forcedStep = step;
    if (i === 0 && learnerLink) { [first, last] = learnerLink.name.split(" ") as [string, string]; userId = learnerLink.userId; email = learnerLink.email; forcedStep = "formation"; }
    if (i === 1 && candidatLink) { [first, last] = candidatLink.name.split(" ") as [string, string]; userId = candidatLink.userId; email = candidatLink.email; forcedStep = "candidature"; }
    if (!email) {
      email = `${slugify(first)}.${slugify(last)}@demo.trame.re`;
      let n = 2; while (usedEmails.has(email)) email = `${slugify(first)}.${slugify(last)}${n++}@demo.trame.re`;
    }
    usedEmails.add(email);
    const idx = FIL_KEYS.indexOf(forcedStep);
    const hasSession = idx >= FIL_KEYS.indexOf("admission");
    const sess = forcedStep === "formation" || forcedStep === "examen" || forcedStep === "certification" ? pick(runningSessions) : hasSession ? pick(openSessions.length ? openSessions : runningSessions) : null;
    const formationId = sess?.formationId ?? (idx >= 1 ? pick(formations).id : null);
    const spec = specs[formations.findIndex((f) => f.id === formationId)];
    const needsCompany = spec?.kind !== "continue" && idx >= FIL_KEYS.indexOf("contrat");
    const ci = int(0, companies.length - 1);
    const commune = pick(COMMUNES_REUNION);
    const alert = i === 0 ? false : chance(forcedStep === "entreprise" ? 0.3 : forcedStep === "formation" ? 0.08 : 0.04);
    learners.push({
      id: uid(), organizationId: orgId, userId, firstName: first, lastName: last, email, phone: `0692 ${int(10, 99)} ${int(10, 99)} ${int(10, 99)}`,
      birthDate: ymd(addDays(NOW, -int(17 * 365, 34 * 365))), city: commune.name, situation: pick(["Lycéen", "Étudiant", "Demandeur d'emploi", "Salarié", "En reconversion"]),
      filStep: forcedStep, filAlert: alert,
      filAlertReason: alert ? (forcedStep === "entreprise" ? "Aucune entreprise trouvée à 30 jours de la rentrée" : forcedStep === "formation" ? "3 absences non justifiées ce mois-ci" : "Dossier incomplet depuis 15 jours") : null,
      formationId, sessionId: sess?.id ?? null,
      companyId: needsCompany ? companies[ci]!.id : null, tutorId: needsCompany ? tutors[ci]!.id : null,
      disability: chance(0.05), source: pick(["catalogue", "catalogue", "salon", "recommandation", "france_travail", "mobile"]),
      funding: spec ? (spec.kind === "continue" ? pick(["cpf", "opco", "entreprise"]) : "opco") : null,
      createdAt: addDays(NOW, -int(idx * 25 + 3, idx * 40 + 30)),
    });
  });
  if (isLekol && tutorLink && learners[0]) { learners[0].companyId = companies[0]!.id; learners[0].tutorId = tutors[0]!.id; }
  await insertMany(s.learner, learners);

  /* Événements du Fil */
  const filEvents: (typeof s.filEvent.$inferInsert)[] = [];
  for (const l of learners) {
    const idx = FIL_KEYS.indexOf(l.filStep as FilStepKey);
    for (let k = 1; k <= idx; k++) {
      filEvents.push({ organizationId: orgId, learnerId: l.id!, fromStep: FIL_KEYS[k - 1], toStep: FIL_KEYS[k]!, actorLabel: k <= 2 ? "Catalogue en ligne" : pick(["Fabrice Hoarau", "Sophie Lebon", "Aline Grondin", t.owner.name]), createdAt: addDays(l.createdAt as Date, k * int(5, 20)) });
    }
  }
  await insertMany(s.filEvent, filEvents);

  /* Candidatures */
  const statusFor: Partial<Record<FilStepKey, string[]>> = {
    preinscription: ["nouvelle", "nouvelle", "a_completer"], candidature: ["nouvelle", "a_completer", "test", "entretien", "liste_attente"], admission: ["admise"],
  };
  const applications = learners.filter((l) => FIL_KEYS.indexOf(l.filStep as FilStepKey) >= 1 && l.formationId).map((l) => {
    const st = statusFor[l.filStep as FilStepKey] ? pick(statusFor[l.filStep as FilStepKey]!) : "admise";
    return {
      organizationId: orgId, learnerId: l.id!, formationId: l.formationId!, sessionId: l.sessionId, status: l.email === candidatLink?.email ? "entretien" : st,
      score: st === "nouvelle" ? null : int(48, 95), testScore: ["test", "entretien", "admise"].includes(st) ? int(9, 19) : null,
      interviewAt: st === "entretien" || l.email === candidatLink?.email ? at(ymd(addDays(NOW, int(1, 9))), pick(["09:00", "10:30", "14:00", "15:30"])) : null,
      boostSummary: st === "nouvelle" ? null : `${l.firstName} présente un projet ${pick(["cohérent", "réfléchi", "motivé"])} ; ${pick(["expérience en commerce lors de stages", "bon niveau à l'écrit", "projet professionnel encore à préciser"])}.`,
      missingDocuments: st === "a_completer" ? pick([["Pièce d'identité"], ["Relevé de notes de terminale", "CV"], ["Lettre de motivation"]]) : [],
      createdAt: addDays(l.createdAt as Date, 4),
    };
  });
  await insertMany(s.application, applications);

  /* Offres d'emploi (bourse à l'alternance) */
  const jobOffers = companies.slice(0, Math.min(8, companies.length)).map((c) => ({
    organizationId: orgId, companyId: c.id, formationId: pick(formations).id, title: `Alternant(e) ${pick(["vendeur conseil", "assistant(e) de gestion", "développeur web", "chargé(e) de clientèle", "employé(e) polyvalent(e)"])}`,
    city: c.city, startDate: ymd(addDays(NOW, int(10, 120))), description: "Rejoignez une équipe dynamique pour préparer votre diplôme en alternance.", status: pick(["ouverte", "ouverte", "pourvue"]),
  }));
  await insertMany(s.jobOffer, jobOffers);

  /* Contrats */
  const contracts: (typeof s.contract.$inferInsert)[] = [];
  for (const l of learners) {
    const idx = FIL_KEYS.indexOf(l.filStep as FilStepKey);
    if (idx < FIL_KEYS.indexOf("contrat") || !l.formationId) continue;
    const spec = specs[formations.findIndex((f) => f.id === l.formationId)]!;
    const isApp = spec.kind !== "continue";
    const sess = sessions.find((x) => x.id === l.sessionId);
    const status = l.filStep === "contrat" ? pick(["brouillon", "a_signer", "signe", "depose"]) : "accepte";
    const company = companies.find((c) => c.id === l.companyId);
    contracts.push({
      id: uid(), organizationId: orgId, learnerId: l.id!, companyId: l.companyId, tutorId: l.tutorId,
      type: isApp ? "apprentissage" : l.funding === "cpf" ? "cpf" : "convention", status,
      funder: isApp ? company?.opco ?? pick(OPCOS) : l.funding === "cpf" ? "Caisse des Dépôts (CPF)" : company?.name ?? "Entreprise",
      npecCents: isApp ? int(65, 95) * 10000 : null, totalCents: isApp ? int(130, 190) * 10000 : spec.price ?? 100000,
      startDate: sess?.startDate ?? ymd(addDays(NOW, 20)), endDate: sess?.endDate ?? ymd(addDays(NOW, 400)),
      trialEndDate: sess ? ymd(addDays(new Date(`${sess.startDate}T00:00:00+04:00`), 45)) : null,
      depositRef: ["depose", "accepte"].includes(status) ? `974${int(2025, 2026)}${int(100000, 999999)}` : null,
      depositedAt: ["depose", "accepte"].includes(status) ? addDays(NOW, -int(5, 300)) : null,
      boostFilled: chance(0.6), cerfaData: { apprenti_nom: l.lastName!, apprenti_prenom: l.firstName!, employeur: company?.name ?? "" },
    });
  }
  await insertMany(s.contract, contracts);

  /* Factures du centre */
  const invoices: (typeof s.invoice.$inferInsert)[] = [];
  let invNo = 1;
  for (const c of contracts.filter((x) => x.status === "accepte")) {
    const n = c.type === "apprentissage" ? int(1, 3) : 1;
    for (let k = 0; k < n; k++) {
      const issued = addDays(NOW, -int(5, 200));
      const st = pick(["payee", "payee", "payee", "emise", "en_retard"]);
      invoices.push({
        organizationId: orgId, number: `F-2026-${String(invNo++).padStart(4, "0")}`, contractId: c.id, learnerId: c.learnerId,
        payerType: c.type === "apprentissage" ? "opco" : c.type === "cpf" ? "cpf" : "entreprise", payerName: c.funder ?? "OPCO",
        label: c.type === "apprentissage" ? `Prise en charge NPEC — échéance ${k + 1}` : "Formation — solde", amountCents: Math.round((c.totalCents ?? 100000) / Math.max(n, 1)),
        status: st, issuedAt: ymd(issued), dueAt: ymd(addDays(issued, 30)), paidAt: st === "payee" ? addDays(issued, int(10, 40)) : null,
      });
    }
  }
  invoices.push({ organizationId: orgId, number: `F-2026-${String(invNo++).padStart(4, "0")}`, payerType: "entreprise", payerName: companies[0]!.name, label: "Formation intra-entreprise", amountCents: 240000, status: "brouillon" });
  await insertMany(s.invoice, invoices);

  /* Planning : 3 semaines de cours (précédente, en cours, suivante) */
  const courses: (typeof s.course.$inferInsert)[] = [];
  const monday = mondayOf(NOW);
  const activeSessions = runningSessions.filter((x) => learners.some((l) => l.sessionId === x.id && ["formation", "examen"].includes(l.filStep as string)));
  for (const sess of activeSessions) {
    const f = formations.find((x) => x.id === sess.formationId)!;
    const spec = specs[formations.indexOf(f)]!;
    const daysOn = spec.kind === "continue" ? [0, 1, 2, 3, 4] : [int(0, 1), int(2, 3)];
    for (let w = -1; w <= 1; w++) {
      for (const d of daysOn) {
        const day = ymd(addDays(monday, w * 7 + d));
        for (const [start, end] of [["08:00", "12:00"], ["13:00", "16:00"]] as const) {
          const trainerIdx = int(0, trainerNames.length - 1);
          const startsAt = at(day, start);
          courses.push({
            id: uid(), organizationId: orgId, sessionId: sess.id!, title: pick(spec.blocks), module: `Bloc ${int(1, spec.blocks.length)}`,
            trainerUserId: trainerLinks[trainerIdx]?.userId ?? trainerLinks[0]?.userId ?? null, trainerName: trainerNames[trainerIdx],
            roomId: pick(rooms).id, startsAt, endsAt: at(day, end), mode: chance(0.1) ? "distanciel" : "presentiel",
            status: startsAt.getTime() < NOW.getTime() - 4 * 3600_000 ? "terminee" : "prevue",
          });
        }
      }
    }
  }
  // Pour le compte formateur de démo : au moins un cours aujourd'hui.
  if (isLekol && activeSessions[0]) {
    const today = ymd(NOW);
    courses.push({ id: uid(), organizationId: orgId, sessionId: activeSessions[0].id!, title: "Animer et dynamiser l'offre commerciale", module: "Bloc 2", trainerUserId: trainerLinks[0]?.userId ?? null, trainerName: trainerNames[0], roomId: rooms[0]!.id, startsAt: at(today, "08:00"), endsAt: at(today, "12:00"), mode: "presentiel", status: "prevue" });
    courses.push({ id: uid(), organizationId: orgId, sessionId: activeSessions[0].id!, title: "Gérer l'unité commerciale", module: "Bloc 3", trainerUserId: trainerLinks[0]?.userId ?? null, trainerName: trainerNames[0], roomId: rooms[1]!.id, startsAt: at(today, "13:00"), endsAt: at(today, "17:00"), mode: "presentiel", status: "prevue" });
  }
  await insertMany(s.course, courses);

  /* Émargement des cours passés */
  const attendances: (typeof s.attendance.$inferInsert)[] = [];
  for (const c of courses.filter((x) => x.status === "terminee")) {
    for (const l of learners.filter((x) => x.sessionId === c.sessionId && ["formation", "examen"].includes(x.filStep as string))) {
      const r = rnd();
      const status = l.filAlert && r < 0.4 ? "absent" : r < 0.9 ? "present" : r < 0.95 ? "retard" : r < 0.98 ? "absent" : "excuse";
      attendances.push({
        organizationId: orgId, courseId: c.id!, learnerId: l.id!, status, method: status === "present" || status === "retard" ? pick(["qr", "qr", "signature", "manuel"]) : null,
        signedAt: status === "present" || status === "retard" ? new Date((c.startsAt as Date).getTime() + int(0, 25) * 60_000) : null,
        justification: status === "excuse" ? "Rendez-vous médical" : null, justificationStatus: status === "excuse" ? "acceptee" : status === "absent" && chance(0.4) ? "en_attente" : null,
        employerNotifiedAt: status === "absent" ? addDays(c.startsAt as Date, 0) : null,
      });
    }
  }
  await insertMany(s.attendance, attendances);

  /* Évaluations, notes, bulletins */
  const evaluations: (typeof s.evaluation.$inferInsert)[] = [];
  const grades: (typeof s.grade.$inferInsert)[] = [];
  const reportCards: (typeof s.reportCard.$inferInsert)[] = [];
  for (const sess of activeSessions) {
    const spec = specs[formations.findIndex((f) => f.id === sess.formationId)]!;
    const sessLearners = learners.filter((l) => l.sessionId === sess.id && ["formation", "examen"].includes(l.filStep as string));
    const evs = spec.blocks.slice(0, 3).map((b, i) => ({
      id: uid(), organizationId: orgId, sessionId: sess.id!, title: `${pick(["Contrôle", "Étude de cas", "Mise en situation"])} — ${b}`, block: `Bloc ${i + 1}`,
      kind: pick(["controle", "ccf", "examen_blanc"]), coefficient: String(pick([1, 1, 2, 3])), outOf: 20, date: ymd(addDays(NOW, -int(5, 70))),
    }));
    evaluations.push(...evs);
    for (const l of sessLearners) {
      const base = l.filAlert ? 8 : int(9, 15);
      let sum = 0, cnt = 0;
      for (const e of evs) {
        const absent = chance(0.04);
        const score = absent ? null : Math.max(2, Math.min(20, base + int(-3, 4) + (chance(0.5) ? 0.5 : 0)));
        if (score != null) { sum += score; cnt++; }
        grades.push({ organizationId: orgId, evaluationId: e.id, learnerId: l.id!, score: score == null ? null : String(score), absent, comment: score != null && score < 10 ? "Revoir les notions de base" : null });
      }
      reportCards.push({ organizationId: orgId, learnerId: l.id!, sessionId: sess.id!, period: "Semestre 1 — 2026-2027", average: cnt ? (sum / cnt).toFixed(2) : null, appreciation: cnt && sum / cnt >= 12 ? "Semestre sérieux, bonne implication en entreprise." : "Des efforts à fournir, notamment sur la régularité.", boostGenerated: chance(0.5), publishedAt: chance(0.5) ? addDays(NOW, -int(1, 20)) : null });
    }
  }
  await insertMany(s.evaluation, evaluations);
  await insertMany(s.grade, grades);
  await insertMany(s.reportCard, reportCards);

  /* Examens et PV */
  const examSessions: (typeof s.examSession.$inferInsert)[] = [];
  const examResults: (typeof s.examResult.$inferInsert)[] = [];
  const examLearners = learners.filter((l) => ["examen", "certification"].includes(l.filStep as string));
  const bySession = new Map<string, typeof examLearners>();
  for (const l of examLearners) { if (l.sessionId) bySession.set(l.sessionId, [...(bySession.get(l.sessionId) ?? []), l]); }
  for (const [sessId, ls] of bySession) {
    const sess = sessions.find((x) => x.id === sessId)!;
    const spec = specs[formations.findIndex((f) => f.id === sess.formationId)]!;
    const certified = ls.some((l) => l.filStep === "certification");
    const ex = {
      id: uid(), organizationId: orgId, trainingSessionId: sessId, title: `Jury de certification — ${sess.name}`,
      date: ymd(addDays(NOW, certified ? -int(10, 40) : int(-3, 12))),
      jury: [{ name: t.owner.name, role: "Présidente du jury" }, { name: `${pick(FIRST)} ${pick(LAST)}`, role: "Professionnel du métier" }, { name: trainerNames[0]!, role: "Formateur" }],
      status: certified ? "publie" : pick(["preparation", "deliberation"]), pvSignedAt: certified ? addDays(NOW, -8) : null, pvDepositedAt: certified ? addDays(NOW, -6) : null, publishedAt: certified ? addDays(NOW, -5) : null,
    };
    examSessions.push(ex);
    for (const l of ls) {
      const avg = l.filStep === "certification" ? int(10, 17) + 0.5 : int(7, 16);
      examResults.push({
        organizationId: orgId, examSessionId: ex.id, learnerId: l.id!, average: ex.status === "preparation" ? null : avg.toFixed(2),
        decision: ex.status === "preparation" ? null : avg >= 10 ? "admis" : "ajourne", mention: avg >= 16 ? "Très bien" : avg >= 14 ? "Bien" : avg >= 12 ? "Assez bien" : null,
        blocks: balancedBlocks(spec.blocks, avg),
      });
    }
  }
  await insertMany(s.examSession, examSessions);
  await insertMany(s.examResult, examResults);

  /* Livret d'apprentissage */
  const livrets = learners.filter((l) => l.filStep === "formation" && l.companyId).slice(0, 40).map((l) => ({
    organizationId: orgId, learnerId: l.id!, period: pick(["Octobre 2026", "Novembre 2026"]), activities: "Mise en rayon, accueil client, participation à l'inventaire.",
    skills: [{ skill: "Accueillir le client", level: int(2, 4) }, { skill: "Gérer les stocks", level: int(1, 4) }],
    tutorComment: chance(0.7) ? "Apprenti impliqué, à l'écoute." : null, trainerComment: "Bon lien entre les cours et l'entreprise.",
    tutorSignedAt: chance(0.6) ? addDays(NOW, -int(1, 30)) : null, learnerSignedAt: addDays(NOW, -int(1, 30)),
  }));
  await insertMany(s.livretEntry, livrets);

  /* Documents */
  const documents: (typeof s.document.$inferInsert)[] = [];
  for (const l of learners.filter((x) => FIL_KEYS.indexOf(x.filStep as FilStepKey) >= FIL_KEYS.indexOf("admission"))) {
    documents.push({ organizationId: orgId, learnerId: l.id!, kind: "convocation", title: `Convocation — ${l.firstName} ${l.lastName}`, status: "genere" });
    if (FIL_KEYS.indexOf(l.filStep as FilStepKey) >= FIL_KEYS.indexOf("contrat")) documents.push({ organizationId: orgId, learnerId: l.id!, kind: "cerfa", title: `CERFA FA13 — ${l.firstName} ${l.lastName}`, status: pick(["a_signer", "signe", "signe"]) });
    if (l.filStep === "certification") documents.push({ organizationId: orgId, learnerId: l.id!, kind: "releve", title: `Relevé de notes — ${l.firstName} ${l.lastName}`, status: "signe" });
  }
  documents.push({ organizationId: orgId, kind: "reglement", title: "Règlement intérieur 2026-2027", status: "signe" });
  await insertMany(s.document, documents);
  await insertMany(s.documentTemplate, [
    { organizationId: orgId, kind: "convocation", name: "Convocation à l'entretien", body: "Bonjour {{prenom}},\n\nNous avons le plaisir de vous convier à un entretien le {{date}} à {{heure}} au {{site}}.\n\nL'équipe {{centre}}" },
    { organizationId: orgId, kind: "attestation", name: "Attestation d'entrée en formation", body: "Le centre {{centre}} atteste que {{prenom}} {{nom}} suit la formation {{formation}} depuis le {{date_debut}}." },
    { organizationId: orgId, kind: "certificat_realisation", name: "Certificat de réalisation", body: "Je soussigné(e) {{signataire}}, atteste que {{prenom}} {{nom}} a réalisé {{heures}} heures de formation." },
  ]);

  /* Qualiopi */
  const proofs = indicatorsFor(t.type).flatMap((ind) => {
    const r = rnd();
    const n = t.status === "essai" ? (r < 0.5 ? 0 : 1) : r < 0.08 ? 0 : int(1, 3);
    if (n === 0) return [{ organizationId: orgId, indicator: ind.n, title: `Preuve à produire — indicateur ${ind.n}`, sourceType: "manuel", status: "manquant" }];
    return Array.from({ length: n }, (_, k) => ({
      organizationId: orgId, indicator: ind.n, title: k === 0 ? `${ind.source === "manuel" ? "Procédure" : "Export automatique"} : ${ind.title.slice(0, 60)}` : `Pièce complémentaire ${k + 1}`,
      sourceType: ind.source === "manuel" ? "manuel" : "auto", sourceRef: ind.source, status: chance(0.12) ? "a_revoir" : "ok",
    }));
  });
  await insertMany(s.qualiopiProof, proofs);

  /* Enquêtes, réclamations */
  const surveys = learners.filter((l) => ["formation", "examen", "certification"].includes(l.filStep as string)).slice(0, 60).map((l) => ({
    organizationId: orgId, learnerId: l.id!, formationId: l.formationId, respondent: chance(0.8) ? "apprenant" : "entreprise", kind: l.filStep === "certification" ? "froid" : "chaud",
    score: chance(0.85) ? int(7, 10) : int(3, 6), comment: chance(0.3) ? pick(["Formateurs très disponibles.", "Le rythme est soutenu mais motivant.", "Salles parfois trop chaudes l'après-midi.", "Très bon suivi de l'entreprise."]) : null,
    answeredAt: addDays(NOW, -int(1, 60)),
  }));
  await insertMany(s.survey, surveys);
  await insertMany(s.complaint, [
    { organizationId: orgId, authorName: `${pick(FIRST)} ${pick(LAST)}`, subject: "Climatisation salle Vanille", body: "La climatisation ne fonctionne plus depuis lundi.", status: "en_cours" },
    { organizationId: orgId, authorName: companies[1]?.contactName ?? "Entreprise", subject: "Planning de l'alternance transmis tardivement", body: "Nous avons reçu le planning de janvier avec retard.", status: "traitee", response: "Le planning est désormais envoyé un mois à l'avance." },
  ]);

  /* Messagerie, campagnes, notifications */
  const staffUsers = links.filter((l) => !["apprenant", "tuteur", "candidat"].includes(l.role));
  const messages: (typeof s.message.$inferInsert)[] = [];
  if (isLekol) {
    const ln = learners[0]!;
    const thread = `learner:${ln.id}`;
    messages.push(
      { organizationId: orgId, threadKey: thread, fromUserId: ln.userId, fromName: `${ln.firstName} ${ln.lastName}`, toUserId: staffUsers.find((x) => x.role === "pedagogie")?.userId, body: "Bonjour, je serai en retard demain matin à cause d'un rendez-vous à la mission locale.", createdAt: addDays(NOW, -1) },
      { organizationId: orgId, threadKey: thread, fromUserId: staffUsers.find((x) => x.role === "pedagogie")?.userId, fromName: "Fabrice Hoarau", toLearnerId: ln.id, body: "Merci de nous prévenir. Pensez à déposer le justificatif dans votre espace.", createdAt: addDays(NOW, -1), readAt: addDays(NOW, -1) },
    );
    const tut = tutors[0]!;
    messages.push({ organizationId: orgId, threadKey: `tutor:${tut.id}`, fromUserId: tut.userId, fromName: `${tut.firstName} ${tut.lastName}`, toUserId: staffUsers.find((x) => x.role === "relations_entreprises")?.userId, body: "Pouvons-nous caler la visite en entreprise la semaine prochaine ?", createdAt: addDays(NOW, -2) });
  }
  await insertMany(s.message, messages);
  await insertMany(s.campaign, [
    { organizationId: orgId, name: "Portes ouvertes de février", channel: "email", audience: "Prospects (découverte et pré-inscription)", subject: "Venez découvrir nos formations le 14 février", body: "Rencontrez nos formateurs et nos apprentis.", status: "programmee", scheduledAt: addDays(NOW, 20), recipients: learners.filter((l) => ["decouverte", "preinscription"].includes(l.filStep as string)).length },
    { organizationId: orgId, name: "Relance dossiers incomplets", channel: "sms", audience: "Candidats avec pièces manquantes", body: "Votre dossier est presque complet ! Ajoutez les pièces manquantes dans votre espace.", status: "envoyee", sentAt: addDays(NOW, -6), recipients: applications.filter((a) => a.status === "a_completer").length, opens: int(3, 9) },
  ]);
  const notifications = staffUsers.flatMap((u) => [
    { organizationId: orgId, userId: u.userId, kind: "alerte", title: "3 apprentis sans entreprise à J-30", body: "Le Fil signale des parcours bloqués à l'étape Entreprise.", href: "/app/fil?etape=entreprise", createdAt: addDays(NOW, -0.2) },
    { organizationId: orgId, userId: u.userId, kind: "boost", title: "Boost a préparé 4 CERFA", body: "Vérifiez et validez les contrats pré-remplis.", href: "/app/contrats", createdAt: addDays(NOW, -1) },
    { organizationId: orgId, userId: u.userId, kind: "succes", title: "Contrat pris en charge", body: "L'OPCO a accepté le contrat de Laura Grondin.", href: "/app/contrats", createdAt: addDays(NOW, -2), readAt: addDays(NOW, -1) },
  ]);
  for (const l of links.filter((x) => ["apprenant", "tuteur", "candidat"].includes(x.role))) {
    notifications.push({ organizationId: orgId, userId: l.userId, kind: "info", title: l.role === "candidat" ? "Entretien confirmé" : l.role === "tuteur" ? "Livret à signer" : "Nouvelle note publiée", body: l.role === "candidat" ? "Votre entretien est prévu cette semaine." : l.role === "tuteur" ? "Le livret de novembre attend votre signature." : "Étude de cas — Bloc 1 : 14/20", href: "/", createdAt: addDays(NOW, -0.5) });
  }
  await insertMany(s.notification, notifications);

  /* Tableaux de bord par défaut */
  await insertMany(s.dashboardLayout, staffUsers.filter((u) => u.role !== "formateur").map((u) => ({
    userId: u.userId, organizationId: orgId, app: "web",
    widgets: [
      { id: "w1", type: "boost_briefing", size: "l" as const }, { id: "w2", type: "kpi_apprenants", size: "s" as const }, { id: "w3", type: "kpi_contrats", size: "s" as const },
      { id: "w4", type: "kpi_assiduite", size: "s" as const }, { id: "w5", type: "kpi_qualiopi", size: "s" as const }, { id: "w6", type: "fil_entonnoir", size: "l" as const },
      { id: "w7", type: "alertes", size: "m" as const }, { id: "w8", type: "agenda", size: "m" as const },
    ],
  })));

  console.log(`  ${t.name} : ${learners.length} apprenants, ${courses.length} cours, ${contracts.length} contrats, ${invoices.length} factures`);
}

/* =====================================================================
 * Plateforme (console Super Admin)
 * ===================================================================== */
async function seedPlatform(orgIds: Record<string, string>, adminId: string, supportId: string) {
  /* Licences */
  const licences: (typeof s.licence.$inferInsert)[] = [];
  const activations: (typeof s.licenceActivation.$inferInsert)[] = [];
  for (const t of TENANTS.filter((x) => x.plan !== "essai")) {
    const id = uid();
    licences.push({ id, key: generateLicenceKey("TRM", rnd), organizationId: orgIds[t.slug], plan: t.plan, seats: PLANS[t.plan].seats || 200, maxActivations: PLANS[t.plan].desktop, status: t.status === "suspendu" ? "suspendue" : "active", channel: pick(["direct", "direct", "salon", "revendeur"]), expiresAt: addDays(NOW, int(60, 400)), createdAt: addDays(NOW, -t.createdDaysAgo) });
    const nAct = t.slug === "lekol-pro" ? 6 : int(1, 3);
    for (let k = 0; k < nAct; k++) {
      activations.push({ licenceId: id, deviceId: `dev-${uid().slice(0, 8)}`, deviceName: pick(["PC-ACCUEIL", "PC-DIRECTION", "PORTABLE-PEDA", "MAC-SCOLARITE", "PC-SALLE-VANILLE", "PORTABLE-FORMATEUR"]) + `-${k + 1}`, os: pick(["Windows 11", "Windows 11", "macOS 15"]), appVersion: pick(["0.1.0", "0.1.0", "0.0.9"]), lastSeenAt: addDays(NOW, -rnd() * 6) });
    }
  }
  for (let k = 0; k < 8; k++) licences.push({ key: generateLicenceKey("TRM", rnd), plan: pick(["essentiel", "pro"]), status: "non_activee", channel: "salon", autoCreateTenant: true, batchLabel: "Salon Educ'Run 2026", expiresAt: addDays(NOW, 180) });
  licences.push({ key: generateLicenceKey("TRM", rnd), plan: "essentiel", status: "revoquee", channel: "revendeur", batchLabel: "Lot revendeur 2025" });
  await insertMany(s.licence, licences);
  await insertMany(s.licenceActivation, activations);

  /* Factures plateforme : 12 mois */
  const pInvoices: (typeof s.platformInvoice.$inferInsert)[] = [];
  let n = 1;
  for (const t of TENANTS.filter((x) => x.plan !== "essai")) {
    const months = Math.min(12, Math.floor(t.createdDaysAgo / 30));
    const amount = t.plan === "reseau" ? 129000 : PLANS[t.plan].priceCents;
    for (let m = months - 1; m >= 0; m--) {
      const due = new Date(Date.UTC(NOW.getUTCFullYear(), NOW.getUTCMonth() - m, 1));
      const late = (t.status === "impaye" && m < 2) || (t.status === "suspendu" && m < 3);
      pInvoices.push({ organizationId: orgIds[t.slug]!, number: `TRM-${due.getUTCFullYear()}${String(due.getUTCMonth() + 1).padStart(2, "0")}-${String(n++).padStart(4, "0")}`, label: `Abonnement ${PLANS[t.plan].label} — ${due.toLocaleDateString("fr-FR", { month: "long", year: "numeric" })}`, amountCents: amount, status: late ? "impayee" : m === 0 && chance(0.4) ? "en_attente" : "payee", method: pick(["sepa", "carte", "virement"]), dueAt: ymd(due), paidAt: late ? null : addDays(due, int(1, 12)) });
    }
  }
  await insertMany(s.platformInvoice, pInvoices);

  /* Journal d'audit */
  const actions = ["Connexion à la console", "Création d'un espace", "Génération de 8 clés de licence", "Changement de plan", "Usurpation d'identité (support)", "Suspension d'un espace", "Export des données", "Modification d'un drapeau de fonctionnalité"];
  const audits = Array.from({ length: 60 }, () => {
    const t = pick(TENANTS);
    const a = pick(actions);
    return { organizationId: a.includes("Connexion") ? null : orgIds[t.slug], actorUserId: pick([adminId, supportId]), actorLabel: pick(["Équipe trame", "Support trame"]), action: a, target: t.name, ip: `102.35.${int(0, 255)}.${int(0, 255)}`, result: chance(0.95) ? "ok" : "bloque", createdAt: addDays(NOW, -rnd() * 30) };
  });
  await insertMany(s.auditLog, audits);

  await insertMany(s.announcement, [
    { title: "Nouveau : Boost rédige vos appréciations de bulletin", body: "Générez une première version des appréciations en un clic, puis relisez-les.", kind: "nouveaute", channels: ["bandeau", "email"], sentAt: addDays(NOW, -12), openRate: 64 },
    { title: "Maintenance programmée dimanche 6h-7h", body: "La plateforme sera indisponible pendant une heure.", kind: "maintenance", channels: ["bandeau"], scheduledAt: addDays(NOW, 3) },
    { title: "Saison cyclonique : pensez au mode hors-ligne", body: "L'application desktop permet l'émargement même sans connexion.", kind: "alerte", channels: ["bandeau", "push"], sentAt: addDays(NOW, -2), openRate: 71 },
  ]);
  await insertMany(s.featureFlag, [
    { key: "boost_bulletins", description: "Appréciations de bulletin générées par Boost", enabled: true, rollout: 100 },
    { key: "emargement_hors_ligne", description: "Émargement hors-ligne sur desktop et mobile", enabled: true, rollout: 100 },
    { key: "cerfa_auto", description: "Pré-remplissage du CERFA FA13 par Boost", enabled: true, rollout: 50 },
    { key: "paiement_stripe", description: "Abonnement en ligne et création automatique d'espace", enabled: false, rollout: 0 },
    { key: "marque_blanche", description: "Domaine et couleurs personnalisés", enabled: true, rollout: 0, orgIds: [orgIds["oi-sante"]!] },
  ]);

  /* Support */
  const tickets = [
    { slug: "lekol-pro", subject: "Import des apprentis depuis l'ancien logiciel", priority: "haute", status: "en_cours" },
    { slug: "batisud", subject: "Facture d'octobre introuvable", priority: "normale", status: "ouvert" },
    { slug: "kour-formation", subject: "Comment publier une session sur le catalogue ?", priority: "basse", status: "resolu" },
    { slug: "oi-sante", subject: "Ajouter un deuxième site (Saint-Pierre)", priority: "normale", status: "ouvert" },
    { slug: "ti-pas-conseil", subject: "Activer la connexion Microsoft", priority: "normale", status: "ouvert" },
  ];
  let num = 1041;
  for (const tk of tickets) {
    const t = TENANTS.find((x) => x.slug === tk.slug)!;
    const id = uid();
    await db.insert(s.supportTicket).values({ id, number: num++, organizationId: orgIds[tk.slug]!, authorName: t.owner.name, subject: tk.subject, priority: tk.priority, status: tk.status, app: pick(["web", "desktop", "mobile"]), assigneeUserId: tk.status === "ouvert" ? null : supportId, createdAt: addDays(NOW, -int(0, 10)) });
    await insertMany(s.supportMessage, [
      { ticketId: id, authorName: t.owner.name, body: `Bonjour, ${tk.subject.toLowerCase()} : pouvez-vous nous aider ?`, createdAt: addDays(NOW, -2) },
      ...(tk.status !== "ouvert" ? [{ ticketId: id, authorName: "Support trame", fromStaff: true, body: "Bonjour, nous regardons cela et revenons vers vous dans la journée.", createdAt: addDays(NOW, -1) }] : []),
      ...(tk.status === "en_cours" ? [{ ticketId: id, authorName: "Support trame", fromStaff: true, internal: true, body: "Fichier CSV reçu, 412 lignes, 3 doublons à traiter.", createdAt: addDays(NOW, -1) }] : []),
    ]);
  }

  /* Usage de Boost sur 30 jours */
  const features = ["dashboard.briefing", "candidature.resume", "contrat.cerfa", "bulletin.appreciation", "qualiopi.preuves", "message.redaction"];
  const usage = Array.from({ length: 900 }, () => {
    const t = pick(TENANTS.filter((x) => x.status !== "suspendu"));
    const f = pick(features);
    return { organizationId: orgIds[t.slug], feature: f, model: f === "dashboard.briefing" || f === "bulletin.appreciation" ? "openai/gpt-oss-20b" : "openai/gpt-oss-120b", tokensIn: int(300, 2500), tokensOut: int(80, 700), latencyMs: int(250, 1800), accepted: chance(0.82), createdAt: addDays(NOW, -rnd() * 30) };
  });
  await insertMany(s.aiUsage, usage);

  /* Vigilance cyclonique (terminée) */
  await insertMany(s.cycloneAlert, [{ level: "orange", name: "Garance", message: "Alerte orange : cours en présentiel suspendus, bascule à distance.", startsAt: addDays(NOW, -280), endsAt: addDays(NOW, -278), active: false }]);

  /* Trafic des catalogues : 90 jours */
  const views: (typeof s.pageView.$inferInsert)[] = [];
  for (const t of TENANTS.filter((x) => x.status !== "suspendu")) {
    const weight = t.slug === "lekol-pro" ? 1 : t.slug === "oi-sante" ? 0.8 : 0.3;
    for (let d = 89; d >= 0; d--) {
      const day = ymd(addDays(NOW, -d));
      for (const source of ["google", "direct", "facebook", "instagram", "france_travail"]) {
        const base = source === "google" ? 40 : source === "direct" ? 20 : source === "facebook" ? 15 : 6;
        views.push({ organizationId: orgIds[t.slug], path: `/c/${t.slug}`, source, device: chance(0.68) ? "mobile" : "desktop", region: pick(["Nord", "Est", "Ouest", "Sud"]), day, count: Math.max(0, Math.round(base * weight * (0.6 + rnd() * 0.8) * (1 + (89 - d) / 180))) });
      }
    }
  }
  await insertMany(s.pageView, views);
  console.log(`  console : ${licences.length} licences, ${pInvoices.length} factures plateforme, ${usage.length} appels Boost, ${views.length} lignes de trafic`);
}

/* =====================================================================
 * Comptes supplémentaires pour tester les cas particuliers (idempotent)
 * ===================================================================== */
export async function seedExtras() {
  const { eq } = await import("drizzle-orm");
  const hash = await hashPassword(PASSWORD);
  const orgs = await db.select({ id: s.organization.id, slug: s.organization.slug }).from(s.organization);
  const bySlug = Object.fromEntries(orgs.map((o) => [o.slug, o.id]));
  const extras: Array<{ name: string; email: string; memberships: Array<[string, string]> }> = [
    // Consultante qualité qui intervient dans deux centres → écran de choix d'espace.
    { name: "Laëtitia Mussard", email: "multi@demo.trame.re", memberships: [["lekol-pro", "qualite"], ["kour-formation", "direction"]] },
    // Membres d'espaces dans des situations particulières.
    { name: "Gaël Sinapin", email: "equipe@fanal.re", memberships: [["fanal-digital", "scolarite"]] },
    { name: "Vanessa Gigan", email: "equipe@batisud.re", memberships: [["batisud", "scolarite"]] },
    { name: "Rémi Vitry", email: "equipe@tipas.re", memberships: [["ti-pas-conseil", "pedagogie"]] },
    // Formateur d'un organisme de formation continue.
    { name: "Johan Bègue", email: "formateur2@kour.re", memberships: [["kour-formation", "formateur"]] },
    // Compte sans aucun espace (ex. personne qui a créé un compte sans invitation).
    { name: "Ilan Lauret", email: "sans-espace@demo.trame.re", memberships: [] },
  ];
  for (const x of extras) {
    const existing = await db.select({ id: s.user.id }).from(s.user).where(eq(s.user.email, x.email));
    let userId = existing[0]?.id;
    if (!userId) {
      userId = uid();
      await db.insert(s.user).values({ id: userId, name: x.name, email: x.email, emailVerified: true, role: "user" });
      await db.insert(s.account).values({ id: uid(), accountId: userId, providerId: "credential", userId, password: hash });
    }
    for (const [slug, role] of x.memberships) {
      const orgId = bySlug[slug];
      if (!orgId) continue;
      const m = await db.select({ id: s.member.id }).from(s.member).where(eq(s.member.userId, userId));
      const already = (await db.select({ o: s.member.organizationId }).from(s.member).where(eq(s.member.userId, userId))).some((r) => r.o === orgId);
      if (!already) await db.insert(s.member).values({ id: uid(), organizationId: orgId, userId, role });
      void m;
    }
  }
  console.log(`  ${extras.length} comptes de cas particuliers prêts`);
}

const run = process.argv.includes("--extras") ? () => seedExtras() : async () => { await main(); await seedExtras(); };
run()
  .catch((e) => { console.error("✗ Échec du jeu de démo :", e); process.exitCode = 1; })
  .finally(() => closeDb());

void QUALIOPI_INDICATORS;
