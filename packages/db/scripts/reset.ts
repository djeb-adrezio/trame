import { env } from "@trame/env";
import pg from "pg";

async function main() {
  if (!env.isLocalDb && process.argv[2] !== "--force") {
    console.error("✗ Réinitialisation refusée sur Neon. Ajoutez --force si vous êtes certain·e.");
    process.exit(1);
  }
  const url = env.DATABASE_URL_UNPOOLED;
  const pool = new pg.Pool({ connectionString: url, max: 1, ssl: /neon\./.test(url) ? { rejectUnauthorized: true } : undefined });
  await pool.query("DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; CREATE SCHEMA public;");
  await pool.end();
  console.log("✓ Base vidée");
}
main().catch((e) => { console.error(e); process.exit(1); });
