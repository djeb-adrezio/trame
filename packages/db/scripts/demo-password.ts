/**
 * Change le mot de passe des comptes de démo déjà chargés.
 * Nouveau mot de passe : DEMO_PASSWORD (.env.local). Seuls les comptes dont le mot de passe actuel
 * est l'ancien (par défaut « trame-demo », ou --ancien <valeur>) sont modifiés : un vrai compte
 * avec son propre mot de passe n'est jamais touché.
 *
 *   pnpm --filter @trame/db exec tsx scripts/demo-password.ts
 */
import "@trame/env";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { closeDb, getDb } from "../src/index";
import * as s from "../src/schema";

const next = process.env.DEMO_PASSWORD?.trim();
if (!next || next.length < 12) {
  console.error("DEMO_PASSWORD absent de .env.local (ou trop court : 12 caractères minimum).");
  process.exit(1);
}
const i = process.argv.indexOf("--ancien");
const previous = i > 0 ? process.argv[i + 1] ?? "" : "trame-demo";

const db = getDb();
const rows = await db
  .select({ id: s.account.id, userId: s.account.userId, password: s.account.password, email: s.user.email })
  .from(s.account)
  .innerJoin(s.user, eq(s.user.id, s.account.userId))
  .where(and(eq(s.account.providerId, "credential"), isNotNull(s.account.password)));

const hash = await hashPassword(next);
const users: string[] = [];
for (const r of rows) {
  if (!r.password || !(await verifyPassword({ hash: r.password, password: previous }))) continue;
  await db.update(s.account).set({ password: hash, updatedAt: new Date() }).where(eq(s.account.id, r.id));
  users.push(r.userId);
}
// Les sessions ouvertes avec l'ancien mot de passe sont fermées.
if (users.length) await db.delete(s.session).where(inArray(s.session.userId, users));
const changed = users.length;
console.log(`✓ ${changed} compte(s) de démo sur ${rows.length} compte(s) à mot de passe mis à jour.`);
await closeDb();
