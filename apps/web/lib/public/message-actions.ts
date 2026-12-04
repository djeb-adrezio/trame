"use server";
import { db, message } from "@trame/db";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireOrg } from "@/lib/session";
import { allowedThreadKeys } from "./portal-data";

export type SendMessageState = { ok: boolean; error?: string; at?: number };

const schema = z.object({
  threadKey: z.string().min(3, "Conversation inconnue").max(120, "Conversation inconnue"),
  body: z.string().trim().min(1, "Écrivez votre message").max(4000, "Message trop long (4 000 caractères au maximum)"),
  path: z.string().startsWith("/portail/", "Page d'origine invalide").max(200, "Page d'origine invalide"),
});

/** Envoi d'un message depuis un portail (le fil doit appartenir au compte connecté). */
export async function sendPortalMessage(_prev: SendMessageState, formData: FormData): Promise<SendMessageState> {
  const ctx = await requireOrg(["apprenant", "candidat", "tuteur", "formateur"]);
  const parsed = schema.safeParse({ threadKey: formData.get("threadKey"), body: formData.get("body"), path: formData.get("path") });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Message invalide" };
  const allowed = await allowedThreadKeys(ctx);
  if (!allowed.includes(parsed.data.threadKey)) return { ok: false, error: "Vous ne pouvez pas écrire dans cette conversation." };
  await db.insert(message).values({
    organizationId: ctx.org.id,
    threadKey: parsed.data.threadKey,
    fromUserId: ctx.user.id,
    fromName: ctx.user.name,
    channel: "app",
    body: parsed.data.body,
  });
  revalidatePath(parsed.data.path);
  return { ok: true, at: Date.now() };
}
