/**
 * Schéma métier de trame.
 *
 * Isolation multi-espace : toute table métier porte `organization_id`
 * (= l'espace / le centre). Les requêtes passent par `scoped(orgId)`
 * côté application ; les politiques RLS Postgres sont dans
 * migrations/custom (défense en profondeur).
 */
import {
  boolean, date, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth";

const id = () => text("id").primaryKey().$defaultFn(() => crypto.randomUUID());
const orgRef = () => text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow().$onUpdate(() => new Date());
const ts = (name: string) => timestamp(name, { withTimezone: true });

/* =====================================================================
 * PLATEFORME (console Super Admin)
 * ===================================================================== */

/** Paramètres d'un espace (1:1 avec organization). */
export const tenant = pgTable("tenant", {
  id: text("id").primaryKey().references(() => organization.id, { onDelete: "cascade" }),
  type: text("type").notNull().default("of"), // cfa | of | cfa_of
  plan: text("plan").notNull().default("essai"), // essai | essentiel | pro | reseau
  status: text("status").notNull().default("essai"), // actif | essai | impaye | lecture_seule | suspendu
  hosting: text("hosting").notNull().default("mutualise"), // mutualise | dedie
  neonProjectId: text("neon_project_id"),
  siret: text("siret"),
  nda: text("nda"),
  uai: text("uai"),
  city: text("city"),
  address: text("address"),
  phone: text("phone"),
  email: text("email"),
  website: text("website"),
  customDomain: text("custom_domain"),
  brandColor: text("brand_color"),
  tagline: text("tagline"),
  /** Personnalisation de l'espace (Paramètres › Identité et personnalisation). */
  legalName: text("legal_name"),
  socials: jsonb("socials").$type<TenantSocials>().default({}),
  catalogTitle: text("catalog_title"),
  catalogIntro: text("catalog_intro"),
  legalNotice: text("legal_notice"),
  /** Chemins versionnés servis par /api/marque (le logo principal est dans `organization.logo`). */
  iconUrl: text("icon_url"),
  bannerUrl: text("banner_url"),
  qualiopiExpiresAt: date("qualiopi_expires_at"),
  nextAuditAt: date("next_audit_at"),
  trialEndsAt: ts("trial_ends_at"),
  quotaLearners: integer("quota_learners").notNull().default(150),
  quotaSeats: integer("quota_seats").notNull().default(10),
  boostQuota: integer("boost_quota").notNull().default(2000),
  mrrCents: integer("mrr_cents").notNull().default(0),
  modules: jsonb("modules").$type<string[]>().notNull().default([]),
  referents: jsonb("referents").$type<{ handicap?: string; mobilite?: string; qualite?: string }>().default({}),
  healthScore: integer("health_score"),
  internalNote: text("internal_note"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export type TenantSocials = { facebook?: string; instagram?: string; linkedin?: string; youtube?: string; tiktok?: string; x?: string };

/**
 * Images de marque d'un espace (logo, logo carré / favicon, bannière du catalogue).
 * Stockées en base (base64, déjà redimensionnées et compressées) : aucun stockage
 * objet requis, fonctionne sur Vercel dont le système de fichiers est en lecture seule.
 */
export const brandAsset = pgTable("brand_asset", {
  organizationId: orgRef(),
  kind: text("kind").notNull(), // logo | icon | banner
  mime: text("mime").notNull(),
  data: text("data").notNull(),
  width: integer("width"),
  height: integer("height"),
  bytes: integer("bytes").notNull(),
  hash: text("hash").notNull(),
  updatedAt: updatedAt(),
}, (t) => [primaryKey({ columns: [t.organizationId, t.kind] })]);

export const site = pgTable("site", {
  id: id(),
  organizationId: orgRef(),
  name: text("name").notNull(),
  city: text("city").notNull(),
  address: text("address"),
  isHeadquarters: boolean("is_headquarters").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [index("site_org_idx").on(t.organizationId)]);

export const licence = pgTable("licence", {
  id: id(),
  key: text("key").notNull().unique(),
  organizationId: text("organization_id").references(() => organization.id, { onDelete: "set null" }),
  plan: text("plan").notNull().default("pro"),
  seats: integer("seats").notNull().default(10),
  maxActivations: integer("max_activations").notNull().default(5),
  status: text("status").notNull().default("active"), // active | non_activee | suspendue | revoquee | expiree
  channel: text("channel").default("direct"), // direct | revendeur | salon | stripe
  autoCreateTenant: boolean("auto_create_tenant").notNull().default(false),
  batchLabel: text("batch_label"),
  expiresAt: ts("expires_at"),
  createdAt: createdAt(),
}, (t) => [index("licence_org_idx").on(t.organizationId)]);

export const licenceActivation = pgTable("licence_activation", {
  id: id(),
  licenceId: text("licence_id").notNull().references(() => licence.id, { onDelete: "cascade" }),
  deviceId: text("device_id").notNull(),
  deviceName: text("device_name").notNull(),
  os: text("os"),
  appVersion: text("app_version"),
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  lastSeenAt: ts("last_seen_at").defaultNow(),
  revokedAt: ts("revoked_at"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("licence_activation_device_uidx").on(t.licenceId, t.deviceId)]);

/** Factures de trame à ses clients (abonnements). */
export const platformInvoice = pgTable("platform_invoice", {
  id: id(),
  organizationId: orgRef(),
  number: text("number").notNull().unique(),
  label: text("label").notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status").notNull().default("en_attente"), // payee | en_attente | impayee | avoir
  method: text("method"), // carte | sepa | virement
  dueAt: date("due_at").notNull(),
  paidAt: ts("paid_at"),
  stripeInvoiceId: text("stripe_invoice_id"),
  createdAt: createdAt(),
}, (t) => [index("platform_invoice_org_idx").on(t.organizationId)]);

export const auditLog = pgTable("audit_log", {
  id: id(),
  organizationId: text("organization_id"),
  actorUserId: text("actor_user_id"),
  actorLabel: text("actor_label").notNull(),
  action: text("action").notNull(),
  target: text("target"),
  ip: text("ip"),
  result: text("result").notNull().default("ok"), // ok | bloque | erreur
  meta: jsonb("meta"),
  createdAt: createdAt(),
}, (t) => [index("audit_log_org_idx").on(t.organizationId), index("audit_log_created_idx").on(t.createdAt)]);

export const announcement = pgTable("announcement", {
  id: id(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  kind: text("kind").notNull().default("nouveaute"), // nouveaute | maintenance | alerte | commercial
  target: jsonb("target").$type<{ plans?: string[]; types?: string[]; orgIds?: string[] }>().default({}),
  channels: jsonb("channels").$type<string[]>().notNull().default(["bandeau"]),
  scheduledAt: ts("scheduled_at"),
  sentAt: ts("sent_at"),
  openRate: integer("open_rate"),
  createdAt: createdAt(),
});

export const featureFlag = pgTable("feature_flag", {
  key: text("key").primaryKey(),
  description: text("description").notNull(),
  enabled: boolean("enabled").notNull().default(false),
  rollout: integer("rollout").notNull().default(0), // 0-100
  orgIds: jsonb("org_ids").$type<string[]>().notNull().default([]),
  updatedAt: updatedAt(),
});

export const supportTicket = pgTable("support_ticket", {
  id: id(),
  number: integer("number").notNull(),
  organizationId: orgRef(),
  authorUserId: text("author_user_id").references(() => user.id, { onDelete: "set null" }),
  authorName: text("author_name").notNull(),
  subject: text("subject").notNull(),
  priority: text("priority").notNull().default("normale"), // basse | normale | haute
  app: text("app").notNull().default("web"),
  status: text("status").notNull().default("ouvert"), // ouvert | en_cours | resolu
  assigneeUserId: text("assignee_user_id"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("support_ticket_org_idx").on(t.organizationId)]);

export const supportMessage = pgTable("support_message", {
  id: id(),
  ticketId: text("ticket_id").notNull().references(() => supportTicket.id, { onDelete: "cascade" }),
  authorName: text("author_name").notNull(),
  fromStaff: boolean("from_staff").notNull().default(false),
  internal: boolean("internal").notNull().default(false),
  body: text("body").notNull(),
  createdAt: createdAt(),
});

export const aiUsage = pgTable("ai_usage", {
  id: id(),
  organizationId: text("organization_id"),
  userId: text("user_id"),
  feature: text("feature").notNull(),
  model: text("model"),
  tokensIn: integer("tokens_in").notNull().default(0),
  tokensOut: integer("tokens_out").notNull().default(0),
  latencyMs: integer("latency_ms").notNull().default(0),
  accepted: boolean("accepted"),
  createdAt: createdAt(),
}, (t) => [index("ai_usage_org_idx").on(t.organizationId), index("ai_usage_created_idx").on(t.createdAt)]);

export const cycloneAlert = pgTable("cyclone_alert", {
  id: id(),
  level: text("level").notNull(), // pre_alerte | orange | rouge
  name: text("name"),
  message: text("message").notNull(),
  startsAt: ts("starts_at").notNull().defaultNow(),
  endsAt: ts("ends_at"),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

/** Trafic des catalogues publics (agrégé par jour). */
export const pageView = pgTable("page_view", {
  id: id(),
  organizationId: text("organization_id"),
  path: text("path").notNull(),
  source: text("source"),
  device: text("device"),
  region: text("region"),
  day: date("day").notNull(),
  count: integer("count").notNull().default(1),
}, (t) => [index("page_view_day_idx").on(t.day), index("page_view_org_idx").on(t.organizationId)]);

/* =====================================================================
 * OFFRE DE FORMATION
 * ===================================================================== */

export type ProgrammeBlock = { title: string; hours?: number; skills: string[] };

export const formation = pgTable("formation", {
  id: id(),
  organizationId: orgRef(),
  slug: text("slug").notNull(),
  title: text("title").notNull(),
  subtitle: text("subtitle"),
  kind: text("kind").notNull().default("apprentissage"), // apprentissage | continue | les_deux
  domain: text("domain").notNull(),
  level: integer("level"),
  rncpCode: text("rncp_code"),
  certifier: text("certifier"),
  durationHours: integer("duration_hours"),
  durationLabel: text("duration_label"),
  rhythm: text("rhythm"),
  objectives: jsonb("objectives").$type<string[]>().notNull().default([]),
  prerequisites: text("prerequisites"),
  audience: text("audience"),
  programme: jsonb("programme").$type<ProgrammeBlock[]>().notNull().default([]),
  methods: text("methods"),
  evaluationMethods: text("evaluation_methods"),
  accessDelay: text("access_delay"),
  accessibility: text("accessibility"),
  outcomes: text("outcomes"),
  priceCents: integer("price_cents"),
  priceLabel: text("price_label"),
  fundings: jsonb("fundings").$type<string[]>().notNull().default([]),
  siteIds: jsonb("site_ids").$type<string[]>().notNull().default([]),
  indicators: jsonb("indicators").$type<{ reussite?: number; satisfaction?: number; insertion?: number; abandon?: number; annee?: number }>().default({}),
  published: boolean("published").notNull().default(false),
  featured: boolean("featured").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("formation_org_idx").on(t.organizationId), uniqueIndex("formation_org_slug_uidx").on(t.organizationId, t.slug)]);

/** Session / promotion d'une formation (« BTS MCO 2026-2028 »). */
export const trainingSession = pgTable("training_session", {
  id: id(),
  organizationId: orgRef(),
  formationId: text("formation_id").notNull().references(() => formation.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  siteId: text("site_id").references(() => site.id, { onDelete: "set null" }),
  startDate: date("start_date").notNull(),
  endDate: date("end_date").notNull(),
  capacity: integer("capacity").notNull().default(20),
  status: text("status").notNull().default("ouverte"), // planifiee | ouverte | en_cours | terminee
  referentUserId: text("referent_user_id").references(() => user.id, { onDelete: "set null" }),
  createdAt: createdAt(),
}, (t) => [index("training_session_org_idx").on(t.organizationId), index("training_session_formation_idx").on(t.formationId)]);

export const room = pgTable("room", {
  id: id(),
  organizationId: orgRef(),
  siteId: text("site_id").references(() => site.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  capacity: integer("capacity").notNull().default(20),
  qrSecret: text("qr_secret").$defaultFn(() => crypto.randomUUID()),
}, (t) => [index("room_org_idx").on(t.organizationId)]);

/* =====================================================================
 * PERSONNES & ENTREPRISES — le Fil
 * ===================================================================== */

export const company = pgTable("company", {
  id: id(),
  organizationId: orgRef(),
  name: text("name").notNull(),
  siret: text("siret"),
  city: text("city"),
  sector: text("sector"),
  opco: text("opco"),
  contactName: text("contact_name"),
  email: text("email"),
  phone: text("phone"),
  partner: boolean("partner").notNull().default(true),
  createdAt: createdAt(),
}, (t) => [index("company_org_idx").on(t.organizationId)]);

/** Maître d'apprentissage / tuteur en entreprise. */
export const tutor = pgTable("tutor", {
  id: id(),
  organizationId: orgRef(),
  companyId: text("company_id").notNull().references(() => company.id, { onDelete: "cascade" }),
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email"),
  phone: text("phone"),
  jobTitle: text("job_title"),
  createdAt: createdAt(),
}, (t) => [index("tutor_org_idx").on(t.organizationId)]);

/**
 * LA personne qui avance sur le Fil : prospect → candidat → apprenant → diplômé.
 * Une seule fiche du début à la fin.
 */
export const learner = pgTable("learner", {
  id: id(),
  organizationId: orgRef(),
  userId: text("user_id").references(() => user.id, { onDelete: "set null" }),
  firstName: text("first_name").notNull(),
  lastName: text("last_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone"),
  birthDate: date("birth_date"),
  city: text("city"),
  address: text("address"),
  situation: text("situation"),
  filStep: text("fil_step").notNull().default("decouverte"),
  filAlert: boolean("fil_alert").notNull().default(false),
  filAlertReason: text("fil_alert_reason"),
  formationId: text("formation_id").references(() => formation.id, { onDelete: "set null" }),
  sessionId: text("session_id").references(() => trainingSession.id, { onDelete: "set null" }),
  companyId: text("company_id").references(() => company.id, { onDelete: "set null" }),
  tutorId: text("tutor_id").references(() => tutor.id, { onDelete: "set null" }),
  disability: boolean("disability").notNull().default(false),
  source: text("source"), // catalogue | salon | recommandation | france_travail | mobile
  funding: text("funding"),
  notes: text("notes"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [
  index("learner_org_idx").on(t.organizationId),
  index("learner_step_idx").on(t.organizationId, t.filStep),
  index("learner_session_idx").on(t.sessionId),
  index("learner_user_idx").on(t.userId),
]);

/** Historique des passages d'étape (preuve Qualiopi et fil d'activité). */
export const filEvent = pgTable("fil_event", {
  id: id(),
  organizationId: orgRef(),
  learnerId: text("learner_id").notNull().references(() => learner.id, { onDelete: "cascade" }),
  fromStep: text("from_step"),
  toStep: text("to_step").notNull(),
  note: text("note"),
  actorLabel: text("actor_label"),
  createdAt: createdAt(),
}, (t) => [index("fil_event_learner_idx").on(t.learnerId)]);

export const application = pgTable("application", {
  id: id(),
  organizationId: orgRef(),
  learnerId: text("learner_id").notNull().references(() => learner.id, { onDelete: "cascade" }),
  formationId: text("formation_id").notNull().references(() => formation.id, { onDelete: "cascade" }),
  sessionId: text("session_id").references(() => trainingSession.id, { onDelete: "set null" }),
  status: text("status").notNull().default("nouvelle"), // nouvelle | a_completer | test | entretien | admise | refusee | liste_attente | desistement
  score: integer("score"),
  boostSummary: text("boost_summary"),
  testScore: integer("test_score"),
  interviewAt: ts("interview_at"),
  interviewNote: text("interview_note"),
  needs: text("needs"),
  missingDocuments: jsonb("missing_documents").$type<string[]>().notNull().default([]),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("application_org_idx").on(t.organizationId), index("application_learner_idx").on(t.learnerId)]);

export const jobOffer = pgTable("job_offer", {
  id: id(),
  organizationId: orgRef(),
  companyId: text("company_id").notNull().references(() => company.id, { onDelete: "cascade" }),
  formationId: text("formation_id").references(() => formation.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  city: text("city"),
  startDate: date("start_date"),
  description: text("description"),
  status: text("status").notNull().default("ouverte"), // ouverte | pourvue | fermee
  createdAt: createdAt(),
}, (t) => [index("job_offer_org_idx").on(t.organizationId)]);

/* =====================================================================
 * CONTRATS & FINANCEMENTS
 * ===================================================================== */

export const contract = pgTable("contract", {
  id: id(),
  organizationId: orgRef(),
  learnerId: text("learner_id").notNull().references(() => learner.id, { onDelete: "cascade" }),
  companyId: text("company_id").references(() => company.id, { onDelete: "set null" }),
  tutorId: text("tutor_id").references(() => tutor.id, { onDelete: "set null" }),
  type: text("type").notNull().default("apprentissage"), // apprentissage | professionnalisation | convention | cpf
  status: text("status").notNull().default("brouillon"),
  funder: text("funder"), // nom de l'OPCO / financeur
  npecCents: integer("npec_cents"),
  totalCents: integer("total_cents"),
  startDate: date("start_date"),
  endDate: date("end_date"),
  trialEndDate: date("trial_end_date"),
  depositRef: text("deposit_ref"),
  depositedAt: ts("deposited_at"),
  cerfaData: jsonb("cerfa_data").$type<Record<string, string>>().default({}),
  boostFilled: boolean("boost_filled").notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, (t) => [index("contract_org_idx").on(t.organizationId), index("contract_learner_idx").on(t.learnerId)]);

/** Factures du centre vers ses financeurs (OPCO, CPF, entreprises…). */
export const invoice = pgTable("invoice", {
  id: id(),
  organizationId: orgRef(),
  number: text("number").notNull(),
  contractId: text("contract_id").references(() => contract.id, { onDelete: "set null" }),
  learnerId: text("learner_id").references(() => learner.id, { onDelete: "set null" }),
  payerType: text("payer_type").notNull(), // opco | entreprise | cpf | region | france_travail | apprenant
  payerName: text("payer_name").notNull(),
  label: text("label").notNull(),
  amountCents: integer("amount_cents").notNull(),
  status: text("status").notNull().default("brouillon"), // brouillon | emise | payee | en_retard | annulee
  issuedAt: date("issued_at"),
  dueAt: date("due_at"),
  paidAt: ts("paid_at"),
  createdAt: createdAt(),
}, (t) => [index("invoice_org_idx").on(t.organizationId), uniqueIndex("invoice_org_number_uidx").on(t.organizationId, t.number)]);

/* =====================================================================
 * PLANNING, ÉMARGEMENT, ÉVALUATIONS, EXAMENS
 * ===================================================================== */

export const course = pgTable("course", {
  id: id(),
  organizationId: orgRef(),
  sessionId: text("session_id").notNull().references(() => trainingSession.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  module: text("module"),
  trainerUserId: text("trainer_user_id").references(() => user.id, { onDelete: "set null" }),
  trainerName: text("trainer_name"),
  roomId: text("room_id").references(() => room.id, { onDelete: "set null" }),
  startsAt: ts("starts_at").notNull(),
  endsAt: ts("ends_at").notNull(),
  mode: text("mode").notNull().default("presentiel"), // presentiel | distanciel | entreprise
  status: text("status").notNull().default("prevue"), // prevue | annulee | terminee
  qrToken: text("qr_token").$defaultFn(() => crypto.randomUUID()),
  createdAt: createdAt(),
}, (t) => [index("course_org_idx").on(t.organizationId), index("course_session_idx").on(t.sessionId), index("course_start_idx").on(t.startsAt)]);

export const attendance = pgTable("attendance", {
  id: id(),
  organizationId: orgRef(),
  courseId: text("course_id").notNull().references(() => course.id, { onDelete: "cascade" }),
  learnerId: text("learner_id").notNull().references(() => learner.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("present"), // present | absent | retard | excuse
  method: text("method"), // qr | signature | manuel
  signedAt: ts("signed_at"),
  signature: text("signature"),
  justification: text("justification"),
  justificationUrl: text("justification_url"),
  justificationStatus: text("justification_status"), // en_attente | acceptee | refusee
  employerNotifiedAt: ts("employer_notified_at"),
  syncedFromOffline: boolean("synced_from_offline").notNull().default(false),
  createdAt: createdAt(),
}, (t) => [
  index("attendance_org_idx").on(t.organizationId),
  uniqueIndex("attendance_course_learner_uidx").on(t.courseId, t.learnerId),
]);

export const evaluation = pgTable("evaluation", {
  id: id(),
  organizationId: orgRef(),
  sessionId: text("session_id").notNull().references(() => trainingSession.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  block: text("block"),
  kind: text("kind").notNull().default("controle"), // controle | ccf | examen_blanc | entreprise
  coefficient: numeric("coefficient", { precision: 4, scale: 2 }).notNull().default("1"),
  outOf: integer("out_of").notNull().default(20),
  date: date("date").notNull(),
  createdAt: createdAt(),
}, (t) => [index("evaluation_session_idx").on(t.sessionId)]);

export const grade = pgTable("grade", {
  id: id(),
  organizationId: orgRef(),
  evaluationId: text("evaluation_id").notNull().references(() => evaluation.id, { onDelete: "cascade" }),
  learnerId: text("learner_id").notNull().references(() => learner.id, { onDelete: "cascade" }),
  score: numeric("score", { precision: 5, scale: 2 }),
  absent: boolean("absent").notNull().default(false),
  comment: text("comment"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("grade_eval_learner_uidx").on(t.evaluationId, t.learnerId)]);

export const reportCard = pgTable("report_card", {
  id: id(),
  organizationId: orgRef(),
  learnerId: text("learner_id").notNull().references(() => learner.id, { onDelete: "cascade" }),
  sessionId: text("session_id").notNull().references(() => trainingSession.id, { onDelete: "cascade" }),
  period: text("period").notNull(),
  average: numeric("average", { precision: 5, scale: 2 }),
  appreciation: text("appreciation"),
  boostGenerated: boolean("boost_generated").notNull().default(false),
  publishedAt: ts("published_at"),
  createdAt: createdAt(),
});

/** Session d'examen / jury. */
export const examSession = pgTable("exam_session", {
  id: id(),
  organizationId: orgRef(),
  trainingSessionId: text("training_session_id").notNull().references(() => trainingSession.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  date: date("date").notNull(),
  jury: jsonb("jury").$type<{ name: string; role: string }[]>().notNull().default([]),
  status: text("status").notNull().default("preparation"), // preparation | deliberation | pv_signe | publie
  pvUrl: text("pv_url"),
  pvSignedAt: ts("pv_signed_at"),
  pvDepositedAt: ts("pv_deposited_at"),
  publishedAt: ts("published_at"),
  createdAt: createdAt(),
}, (t) => [index("exam_session_org_idx").on(t.organizationId)]);

export const examResult = pgTable("exam_result", {
  id: id(),
  organizationId: orgRef(),
  examSessionId: text("exam_session_id").notNull().references(() => examSession.id, { onDelete: "cascade" }),
  learnerId: text("learner_id").notNull().references(() => learner.id, { onDelete: "cascade" }),
  average: numeric("average", { precision: 5, scale: 2 }),
  decision: text("decision"), // admis | ajourne | admis_partiel | absent
  mention: text("mention"),
  blocks: jsonb("blocks").$type<{ block: string; score: number; validated: boolean }[]>().default([]),
  transcriptUrl: text("transcript_url"),
  createdAt: createdAt(),
}, (t) => [uniqueIndex("exam_result_uidx").on(t.examSessionId, t.learnerId)]);

/** Livret d'apprentissage (coordination centre / entreprise — Qualiopi ind. 13). */
export const livretEntry = pgTable("livret_entry", {
  id: id(),
  organizationId: orgRef(),
  learnerId: text("learner_id").notNull().references(() => learner.id, { onDelete: "cascade" }),
  period: text("period").notNull(),
  activities: text("activities"),
  skills: jsonb("skills").$type<{ skill: string; level: number }[]>().default([]),
  tutorComment: text("tutor_comment"),
  trainerComment: text("trainer_comment"),
  tutorSignedAt: ts("tutor_signed_at"),
  learnerSignedAt: ts("learner_signed_at"),
  createdAt: createdAt(),
}, (t) => [index("livret_learner_idx").on(t.learnerId)]);

/* =====================================================================
 * DOCUMENTS, QUALITÉ, COMMUNICATION
 * ===================================================================== */

export const document = pgTable("document", {
  id: id(),
  organizationId: orgRef(),
  learnerId: text("learner_id").references(() => learner.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(), // convention | convocation | attestation | certificat_realisation | cerfa | livret | justificatif | pv | releve | reglement | programme
  title: text("title").notNull(),
  url: text("url"),
  content: text("content"),
  status: text("status").notNull().default("genere"), // genere | a_signer | signe | archive
  signedAt: ts("signed_at"),
  createdAt: createdAt(),
}, (t) => [index("document_org_idx").on(t.organizationId), index("document_learner_idx").on(t.learnerId)]);

export const documentTemplate = pgTable("document_template", {
  id: id(),
  organizationId: orgRef(),
  kind: text("kind").notNull(),
  name: text("name").notNull(),
  body: text("body").notNull(),
  updatedAt: updatedAt(),
});

export const qualiopiProof = pgTable("qualiopi_proof", {
  id: id(),
  organizationId: orgRef(),
  indicator: integer("indicator").notNull(),
  title: text("title").notNull(),
  sourceType: text("source_type").notNull(), // auto | manuel
  sourceRef: text("source_ref"),
  url: text("url"),
  status: text("status").notNull().default("ok"), // ok | a_revoir | manquant
  createdAt: createdAt(),
}, (t) => [index("qualiopi_proof_org_idx").on(t.organizationId, t.indicator)]);

export const survey = pgTable("survey", {
  id: id(),
  organizationId: orgRef(),
  learnerId: text("learner_id").references(() => learner.id, { onDelete: "set null" }),
  formationId: text("formation_id").references(() => formation.id, { onDelete: "set null" }),
  respondent: text("respondent").notNull().default("apprenant"), // apprenant | entreprise | formateur
  kind: text("kind").notNull().default("chaud"), // chaud | froid
  score: integer("score"),
  comment: text("comment"),
  answeredAt: ts("answered_at"),
  createdAt: createdAt(),
});

export const complaint = pgTable("complaint", {
  id: id(),
  organizationId: orgRef(),
  authorName: text("author_name").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  status: text("status").notNull().default("ouverte"), // ouverte | en_cours | traitee
  response: text("response"),
  createdAt: createdAt(),
});

export const message = pgTable("message", {
  id: id(),
  organizationId: orgRef(),
  threadKey: text("thread_key").notNull(),
  fromUserId: text("from_user_id").references(() => user.id, { onDelete: "set null" }),
  fromName: text("from_name").notNull(),
  toUserId: text("to_user_id").references(() => user.id, { onDelete: "set null" }),
  toLearnerId: text("to_learner_id").references(() => learner.id, { onDelete: "cascade" }),
  channel: text("channel").notNull().default("app"), // app | email | sms
  subject: text("subject"),
  body: text("body").notNull(),
  readAt: ts("read_at"),
  createdAt: createdAt(),
}, (t) => [index("message_org_idx").on(t.organizationId), index("message_thread_idx").on(t.threadKey)]);

export const campaign = pgTable("campaign", {
  id: id(),
  organizationId: orgRef(),
  name: text("name").notNull(),
  channel: text("channel").notNull().default("email"),
  audience: text("audience").notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
  status: text("status").notNull().default("brouillon"), // brouillon | programmee | envoyee
  scheduledAt: ts("scheduled_at"),
  sentAt: ts("sent_at"),
  recipients: integer("recipients").notNull().default(0),
  opens: integer("opens").notNull().default(0),
  createdAt: createdAt(),
});

export const notification = pgTable("notification", {
  id: id(),
  organizationId: text("organization_id"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  kind: text("kind").notNull().default("info"), // info | alerte | boost | succes
  title: text("title").notNull(),
  body: text("body"),
  href: text("href"),
  readAt: ts("read_at"),
  createdAt: createdAt(),
}, (t) => [index("notification_user_idx").on(t.userId, t.readAt)]);

/** Tableau de bord personnalisable (widgets) par utilisateur et par app. */
export const dashboardLayout = pgTable("dashboard_layout", {
  id: id(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  organizationId: text("organization_id").notNull(),
  app: text("app").notNull().default("web"), // web | desktop | mobile
  widgets: jsonb("widgets").$type<{ id: string; type: string; size: "s" | "m" | "l" }[]>().notNull().default([]),
  updatedAt: updatedAt(),
}, (t) => [uniqueIndex("dashboard_layout_uidx").on(t.userId, t.organizationId, t.app)]);

/** File d'attente des appareils mobiles (notifications push). */
export const pushToken = pgTable("push_token", {
  id: id(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  platform: text("platform"),
  createdAt: createdAt(),
});
