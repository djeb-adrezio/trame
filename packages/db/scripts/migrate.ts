import { env } from "@trame/env";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));

async function main() {
  const url = env.DATABASE_URL_UNPOOLED;
  console.log(`→ Migration de la base ${env.isLocalDb ? "locale (PGlite :5433)" : "Neon"}…`);
  const pool = new pg.Pool({ connectionString: url, max: 1, ssl: /neon\./.test(url) ? { rejectUnauthorized: true } : undefined });
  await migrate(drizzle(pool), { migrationsFolder: join(here, "..", "migrations") });
  await pool.end();
  console.log("✓ Base à jour");
}

main().catch((e) => {
  console.error("✗ Échec de la migration :", e.message);
  if (env.isLocalDb) console.error("  La base locale est-elle lancée ?  →  pnpm db:local");
  process.exit(1);
});
