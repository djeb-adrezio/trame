"use server";
import { db, eq, organization, tenant } from "@trame/db";
import { nombre } from "@trame/core";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, guard, ok, type ActionResult } from "@/lib/actions";
import { audit } from "@/lib/audit";

const quotaSchema = z.object({
  quota: z.coerce
    .number({ error: "Indiquez un nombre de requêtes." })
    .int("Le quota doit être un nombre entier.")
    .min(0, "Le quota ne peut pas être négatif.")
    .max(1_000_000, "Le quota ne peut pas dépasser 1 000 000 de requêtes par mois."),
});

/** Modifie le quota mensuel de requêtes Boost d'un espace. */
export async function updateBoostQuota(organizationId: string, fd: FormData): Promise<ActionResult> {
  const g = await guard();
  if ("denied" in g) return g.denied;

  const raw = String(fd.get("quota") ?? "").replace(/\s/g, "");
  if (!raw) return fail("Indiquez un nombre de requêtes.", { quota: "Champ obligatoire." });
  const parsed = quotaSchema.safeParse({ quota: raw });
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Quota invalide.", { quota: parsed.error.issues[0]?.message ?? "" });

  const [row] = await db
    .select({ quota: tenant.boostQuota, name: organization.name })
    .from(tenant)
    .innerJoin(organization, eq(organization.id, tenant.id))
    .where(eq(tenant.id, organizationId))
    .limit(1);
  if (!row) return fail("Espace introuvable.");

  const next = parsed.data.quota;
  if (next === row.quota) return ok("Le quota est inchangé.");

  await db.update(tenant).set({ boostQuota: next }).where(eq(tenant.id, organizationId));
  await audit(g.ctx, "Quota Boost modifié", {
    target: row.name,
    organizationId,
    meta: { avant: row.quota, apres: next },
  });
  revalidatePath("/ia");
  return ok(`Quota de ${row.name} : ${nombre(next)} requêtes par mois.`);
}
