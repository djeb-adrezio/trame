"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { ActionError, staffAction } from "@/lib/app/ctx";
import type { ActionResult } from "@/lib/app/result";
import { safe, str } from "@/lib/app/safe";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Invite un formateur : il reçoit un e-mail et accède au portail formateur. Réservé à la direction. */
export async function inviteFormateur(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    if (ctx.role !== "owner" && ctx.role !== "direction") throw new ActionError("Seules la direction et la personne propriétaire de l'espace peuvent inviter un formateur.");
    const email = str(fd, "email").toLowerCase();
    if (!EMAIL.test(email)) throw new ActionError("Adresse e-mail invalide.");
    try {
      await auth.api.createInvitation({ headers: await headers(), body: { email, role: "formateur" as "direction", organizationId: ctx.org.id } });
    } catch (e) {
      const code = (e as { body?: { code?: string } })?.body?.code ?? "";
      if (/ALREADY_A_MEMBER|ALREADY_MEMBER/i.test(code)) throw new ActionError("Cette personne fait déjà partie de l'espace.");
      if (/ALREADY_INVITED/i.test(code)) throw new ActionError("Une invitation est déjà en attente pour cette adresse.");
      throw new ActionError("L'invitation n'a pas pu être envoyée. Réessayez dans un instant.");
    }
    revalidatePath("/app/formateurs");
    revalidatePath("/app/equipe");
    return { ok: true, message: `Invitation envoyée à ${email} (formateur).` };
  });
}
