/**
 * Chargement unique des variables d'environnement du monorepo.
 * Toutes les apps lisent le fichier `.env.local` situé à la racine.
 * Les valeurs vides sont traitées comme absentes : l'app bascule alors
 * sur son mode local (base embarquée, e-mails en console, IA désactivée).
 */
import { config } from "dotenv";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

function findRoot(start: string): string | null {
  let dir = resolve(start);
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

let loaded = false;
export function loadRootEnv(): void {
  if (loaded) return;
  loaded = true;
  if (typeof process === "undefined" || !process.cwd) return;
  const root = findRoot(process.cwd());
  if (!root) return;
  const file = join(root, ".env.local");
  if (existsSync(file)) config({ path: file, override: false, quiet: true });
}

loadRootEnv();

const v = (key: string): string | undefined => {
  const value = process.env[key];
  return value && value.trim() !== "" ? value.trim() : undefined;
};

/** Port de la base locale (PGlite exposée en Postgres). */
export const LOCAL_DB_PORT = 5433;
export const LOCAL_DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${LOCAL_DB_PORT}/postgres`;

/** Neon fournit `sslmode=require` : on explicite `verify-full` (même comportement, sans avertissement de pg). */
const pgUrl = (u: string | undefined) => u?.replace(/sslmode=(require|prefer|verify-ca)(?=&|$)/, "sslmode=verify-full");

/**
 * Sur Vercel, si l'URL publique n'est pas renseignée, l'app (`TRAME_APP` = web ou admin,
 * défini dans le projet Vercel) utilise son domaine de production, ou l'adresse du
 * déploiement en cours pour une préversion.
 */
const vercelUrl = (app: "web" | "admin") => {
  if (v("TRAME_APP") !== app) return undefined;
  const host = v("VERCEL_ENV") === "production" ? v("VERCEL_PROJECT_PRODUCTION_URL") ?? v("VERCEL_URL") : v("VERCEL_URL");
  return host ? `https://${host}` : undefined;
};

export const env = {
  get DATABASE_URL() { return pgUrl(v("DATABASE_URL")) ?? LOCAL_DATABASE_URL; },
  get DATABASE_URL_UNPOOLED() { return pgUrl(v("DATABASE_URL_UNPOOLED") ?? v("DATABASE_URL")) ?? LOCAL_DATABASE_URL; },
  get isLocalDb() { return !v("DATABASE_URL"); },
  get NEON_API_KEY() { return v("NEON_API_KEY"); },
  get BETTER_AUTH_SECRET() { return v("BETTER_AUTH_SECRET") ?? "trame-dev-secret-change-me-0000000000000"; },
  get SUPERADMIN_EMAILS(): string[] {
    return (v("SUPERADMIN_EMAILS") ?? "admin@trame.re").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  },
  get RESEND_API_KEY() { return v("RESEND_API_KEY"); },
  get EMAIL_FROM() { return v("EMAIL_FROM") ?? "trame <onboarding@resend.dev>"; },
  get GROQ_API_KEY() { return v("GROQ_API_KEY"); },
  get GOOGLE_CLIENT_ID() { return v("GOOGLE_CLIENT_ID"); },
  get GOOGLE_CLIENT_SECRET() { return v("GOOGLE_CLIENT_SECRET"); },
  get MICROSOFT_CLIENT_ID() { return v("MICROSOFT_CLIENT_ID"); },
  get MICROSOFT_CLIENT_SECRET() { return v("MICROSOFT_CLIENT_SECRET"); },
  get MICROSOFT_TENANT_ID() { return v("MICROSOFT_TENANT_ID") ?? "common"; },
  get WEB_URL() { return v("NEXT_PUBLIC_WEB_URL") ?? v("BETTER_AUTH_URL") ?? vercelUrl("web") ?? "http://localhost:3000"; },
  get ADMIN_URL() { return v("NEXT_PUBLIC_ADMIN_URL") ?? vercelUrl("admin") ?? "http://localhost:3001"; },
  get BLOB_READ_WRITE_TOKEN() { return v("BLOB_READ_WRITE_TOKEN"); },
  get STRIPE_SECRET_KEY() { return v("STRIPE_SECRET_KEY"); },
  /** Ignoré tant que ce n'est pas un vrai secret de signature (whsec_…). */
  get STRIPE_WEBHOOK_SECRET() { const w = v("STRIPE_WEBHOOK_SECRET"); return w?.startsWith("whsec_") ? w : undefined; },
  get STRIPE_PUBLISHABLE_KEY() { return v("STRIPE_PUBLISHABLE_KEY") ?? v("NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"); },
  /** Clé de test Stripe (sk_test_) : les paiements ne sont pas réels. */
  get stripeTestMode() { return !!v("STRIPE_SECRET_KEY")?.startsWith("sk_test_"); },
  get isProduction() { return process.env.NODE_ENV === "production"; },
  /** Jeton GitHub facultatif (lecture seule suffit) : relève la limite de l'API GitHub de 60 à 5 000 requêtes par heure. */
  get GITHUB_TOKEN() { return v("GITHUB_TOKEN"); },
  /** Dépôt GitHub public dont les releases `mobile-<version d'exécution>-<n>` portent les mises à jour de l'app mobile. */
  get MOBILE_MAJ_DEPOT() { return v("MOBILE_MAJ_DEPOT") ?? "djeb-adrezio/trame"; },
  /** Adresse de l'API GitHub (à remplacer uniquement pour tester la route avec un faux serveur local). */
  get MOBILE_MAJ_GITHUB_API() { return (v("MOBILE_MAJ_GITHUB_API") ?? "https://api.github.com").replace(/\/$/, ""); },
  /** Clé privée PEM (RSA) de signature des manifestes, si la signature de code est activée dans l'app. */
  get MOBILE_MAJ_CLE_PRIVEE() { return v("MOBILE_MAJ_CLE_PRIVEE")?.replace(/\\n/g, "\n"); },
  /** Version minimale de l'application mobile installée (binaire) ; en dessous, l'app demande une nouvelle installation. */
  get MOBILE_VERSION_MINIMALE() { return v("MOBILE_VERSION_MINIMALE") ?? "0.0.0"; },
  /** Page où télécharger la dernière version de l'application mobile. */
  get MOBILE_PAGE_TELECHARGEMENT() { return v("MOBILE_PAGE_TELECHARGEMENT") ?? `https://github.com/${v("MOBILE_MAJ_DEPOT") ?? "djeb-adrezio/trame"}/releases`; },
};

/** Liste des services configurés, pour l'écran Santé et les logs de démarrage. */
export function configuredServices() {
  return {
    neon: !!v("DATABASE_URL"),
    resend: !!v("RESEND_API_KEY"),
    groq: !!v("GROQ_API_KEY"),
    google: !!(v("GOOGLE_CLIENT_ID") && v("GOOGLE_CLIENT_SECRET")),
    microsoft: !!(v("MICROSOFT_CLIENT_ID") && v("MICROSOFT_CLIENT_SECRET")),
    blob: !!v("BLOB_READ_WRITE_TOKEN"),
    stripe: !!v("STRIPE_SECRET_KEY"),
    neonApi: !!v("NEON_API_KEY"),
  };
}
