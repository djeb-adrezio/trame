/** Correctif ponctuel des données de démo déjà chargées (noms de promotions, notes par bloc). */
import { eq } from "drizzle-orm";
import { closeDb, getDb } from "../src/index";
import * as s from "../src/schema";
import { sessionLabel } from "./seed-labels";

const db = getDb();
const sessions = await db.select({ id: s.trainingSession.id, name: s.trainingSession.name, title: s.formation.title, kind: s.formation.kind })
  .from(s.trainingSession).innerJoin(s.formation, eq(s.formation.id, s.trainingSession.formationId));
let renamed = 0;
for (const x of sessions) {
  const m = x.name.match(/(\d{4}-\d{4})$/);
  if (!m || x.kind === "continue") continue;
  const name = `${sessionLabel(x.title)} ${m[1]}`;
  if (name !== x.name) { await db.update(s.trainingSession).set({ name }).where(eq(s.trainingSession.id, x.id)); renamed++; }
}
const exams = await db.select({ id: s.examSession.id, title: s.examSession.title, sid: s.examSession.trainingSessionId }).from(s.examSession);
for (const e of exams) {
  const sess = (await db.select({ name: s.trainingSession.name }).from(s.trainingSession).where(eq(s.trainingSession.id, e.sid)))[0];
  if (sess && e.title.startsWith("Jury de certification")) await db.update(s.examSession).set({ title: `Jury de certification — ${sess.name}` }).where(eq(s.examSession.id, e.id));
}
const results = await db.select().from(s.examResult);
let fixed = 0;
for (const r of results) {
  if (r.average == null || !r.blocks?.length) continue;
  const avg = Number(r.average);
  const mean = r.blocks.reduce((a, b) => a + b.score, 0) / r.blocks.length;
  if (Math.abs(mean - avg) < 0.05) continue;
  const blocks = r.blocks.map((b) => { const sc = Math.round(Math.max(0, Math.min(20, b.score + avg - mean)) * 2) / 2; return { ...b, score: sc, validated: sc >= 10 }; });
  const newAvg = blocks.reduce((a, b) => a + b.score, 0) / blocks.length;
  await db.update(s.examResult).set({ blocks, average: newAvg.toFixed(2) }).where(eq(s.examResult.id, r.id));
  fixed++;
}
console.log(`✓ ${renamed} promotions renommées, ${fixed} résultats d'examen mis en cohérence`);
await closeDb();
