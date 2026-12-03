/**
 * Client base de données unique (Drizzle + node-postgres).
 * - Production : Neon (DATABASE_URL, connexion « pooled »).
 * - Local : PGlite exposé en Postgres sur le port 5433 (`pnpm db:local`).
 */
import { env } from "@trame/env";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

export * as schema from "./schema";
export * from "./schema";
export { and, asc, count, desc, eq, gt, gte, ilike, inArray, isNotNull, isNull, lt, lte, ne, not, or, sql, sum, avg, max, min } from "drizzle-orm";

export type Db = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __trameDb?: Db; __tramePool?: pg.Pool };

function createPool(): pg.Pool {
  const url = env.DATABASE_URL;
  const isNeon = /neon\.tech|neon\.build/.test(url);
  return new pg.Pool({
    connectionString: url,
    max: env.isLocalDb ? 4 : 10,
    idleTimeoutMillis: 20_000,
    ssl: isNeon ? { rejectUnauthorized: true } : undefined,
  });
}

export function getDb(): Db {
  if (!globalForDb.__trameDb) {
    globalForDb.__tramePool = createPool();
    globalForDb.__trameDb = drizzle(globalForDb.__tramePool, { schema });
  }
  return globalForDb.__trameDb;
}

/** Instance paresseuse : la connexion n'est ouverte qu'au premier usage. */
export const db: Db = new Proxy({} as Db, {
  get(_t, prop) {
    const real = getDb() as unknown as Record<string | symbol, unknown>;
    const value = real[prop];
    return typeof value === "function" ? (value as (...a: unknown[]) => unknown).bind(real) : value;
  },
});

export async function closeDb() {
  await globalForDb.__tramePool?.end();
  globalForDb.__tramePool = undefined;
  globalForDb.__trameDb = undefined;
}
