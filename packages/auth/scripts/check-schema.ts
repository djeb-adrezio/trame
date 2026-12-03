/**
 * Vérifie que le schéma Drizzle (packages/db/src/schema/auth.ts) contient
 * toutes les tables et colonnes attendues par Better Auth et ses plugins.
 * Usage : pnpm --filter @trame/auth check-schema
 */
import * as schema from "@trame/db/schema";
import { getAuthTables } from "better-auth/db";
import { getTableColumns, getTableName, type Table } from "drizzle-orm";
import { createAuth } from "../src/index";

const auth = createAuth("web");
const tables = getAuthTables(auth.options);
const drizzleTables = new Map<string, Table>();
for (const v of Object.values(schema)) {
  try { const n = getTableName(v as Table); if (typeof n === "string") drizzleTables.set(n, v as Table); } catch { /* relations */ }
}
let problems = 0;
for (const [key, t] of Object.entries(tables)) {
  const name = t.modelName ?? key;
  const dt = drizzleTables.get(name) ?? [...drizzleTables.entries()].find(([n]) => n.replace(/_/g, "") === name.toLowerCase())?.[1];
  if (!dt) { console.log(`✗ table manquante : ${name}`); problems++; continue; }
  const cols = getTableColumns(dt);
  const colNames = new Set(Object.keys(cols));
  for (const [field, f] of Object.entries(t.fields)) {
    const fname = (f as { fieldName?: string }).fieldName ?? field;
    if (!colNames.has(fname)) { console.log(`✗ ${name}.${fname} manquant`); problems++; }
  }
}
console.log(problems ? `${problems} problème(s)` : "✓ schéma Better Auth complet");
process.exit(problems ? 1 : 0);
