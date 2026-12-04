import "server-only";
import { notFound } from "next/navigation";
import { orgForApi, requireOrg, type OrgContext } from "@/lib/session";

export type { OrgContext };

/** Contexte d'une page du back-office (rôles équipe uniquement). */
export function staffPage(): Promise<OrgContext> {
  return requireOrg("staff");
}

/** Le module est-il actif pour cet espace ? */
export function hasModule(ctx: Pick<OrgContext, "tenant">, key: string): boolean {
  return (ctx.tenant.modules ?? []).includes(key);
}

/** Contexte d'une page dont le module doit être actif (sinon 404). */
export async function modulePage(key: string): Promise<OrgContext> {
  const ctx = await staffPage();
  if (!hasModule(ctx, key)) notFound();
  return ctx;
}

export class ActionError extends Error {}

/**
 * Contexte d'une Server Action du back-office : vérifie la session, le rôle équipe
 * et que l'espace accepte les modifications (pas en lecture seule ni suspendu).
 */
export async function staffAction(opts: { module?: string; readOnly?: boolean } = {}): Promise<OrgContext> {
  const ctx = await orgForApi("staff");
  if (!ctx) throw new ActionError("Votre session a expiré. Reconnectez-vous.");
  if (!opts.readOnly && (ctx.tenant.status === "lecture_seule" || ctx.tenant.status === "suspendu")) {
    throw new ActionError("Cet espace est en lecture seule : aucune modification n'est possible.");
  }
  if (opts.module && !hasModule(ctx, opts.module)) throw new ActionError("Ce module n'est pas activé pour votre espace.");
  return ctx;
}

/** Libellé de l'auteur d'une action (journal, fil_event). */
export function actorLabel(ctx: OrgContext): string {
  return ctx.user.name || ctx.user.email;
}
