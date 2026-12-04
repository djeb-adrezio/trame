/**
 * Outil de développement : liste les clés de licence de démo utiles pour tester l'application de bureau.
 *
 * Usage (depuis apps/desktop) :
 *   npx tsx scripts/demo-licences.ts          → tableau lisible
 *   npx tsx scripts/demo-licences.ts --json   → JSON (pour les scripts de test)
 *
 * Lit la base configurée pour le monorepo (.env.local à la racine, sinon base locale PGlite).
 * N'affiche jamais de secret : uniquement les clés de démo, leur statut et leurs postes.
 */
import { closeDb, count, db, desc, eq, licence, licenceActivation, organization } from "../../../packages/db/src/index";

const rows = await db
  .select({
    key: licence.key, status: licence.status, plan: licence.plan, autoCreateTenant: licence.autoCreateTenant,
    maxActivations: licence.maxActivations, expiresAt: licence.expiresAt, batch: licence.batchLabel, org: organization.name,
    devices: count(licenceActivation.id),
  })
  .from(licence)
  .leftJoin(organization, eq(organization.id, licence.organizationId))
  .leftJoin(licenceActivation, eq(licenceActivation.licenceId, licence.id))
  .groupBy(licence.id, organization.name)
  .orderBy(desc(licence.status), licence.key);

const pick = (status: string) => rows.filter((r) => r.status === status);
const summary = {
  nonActivees: pick("non_activee").map((r) => r.key),
  revoquees: pick("revoquee").map((r) => r.key),
  actives: pick("active").map((r) => ({ key: r.key, org: r.org, devices: r.devices, max: r.maxActivations })),
};

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(summary));
} else {
  console.log("Clés de licence de démo\n");
  for (const r of rows) {
    const exp = r.expiresAt ? r.expiresAt.toISOString().slice(0, 10) : "—";
    console.log(`${r.key}  ${r.status.padEnd(11)} ${r.plan.padEnd(9)} postes ${String(r.devices).padStart(2)}/${r.maxActivations}  expire ${exp}  ${r.org ?? (r.autoCreateTenant ? "(crée un espace)" : "(sans espace)")}`);
  }
}
await closeDb();
