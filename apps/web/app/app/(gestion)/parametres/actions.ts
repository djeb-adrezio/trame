"use server";
import { ROLES, STAFF_ROLES, roleLabel } from "@trame/core";
import { and, db, eq, invitation, member, organization, tenant } from "@trame/db";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { ActionError, staffAction, type OrgContext } from "@/lib/app/ctx";
import type { ActionResult } from "@/lib/app/result";
import { optStr, safe, str } from "@/lib/app/safe";

const ADMIN_ROLES = ["owner", "direction"];
/** Rôles qu'on peut attribuer depuis les paramètres (la propriété de l'espace ne se transfère pas ici). */
const ASSIGNABLE = [...STAFF_ROLES.filter((r) => r !== "owner"), "formateur"] as string[];

function requireAdmin(ctx: OrgContext) {
  if (!ADMIN_ROLES.includes(ctx.role)) throw new ActionError("Seules la direction et la personne propriétaire de l'espace peuvent modifier ces réglages.");
}
function apiMessage(e: unknown): string {
  const body = (e as { body?: { message?: string; code?: string } })?.body;
  const code = body?.code ?? "";
  if (/ALREADY_A_MEMBER|ALREADY_MEMBER/i.test(code)) return "Cette personne fait déjà partie de l'espace.";
  if (/ALREADY_INVITED/i.test(code)) return "Une invitation est déjà en attente pour cette adresse.";
  if (/NOT_ALLOWED|FORBIDDEN|UNAUTHORIZED/i.test(code)) return "Vous n'avez pas les droits nécessaires pour cette opération.";
  return body?.message ? `Opération refusée : ${body.message}` : "L'opération a échoué. Réessayez dans un instant.";
}

const PHONE = /^[+0-9 ().-]{6,20}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Identité de l'espace (organization + tenant). */
export async function updateIdentity(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    requireAdmin(ctx);
    const name = str(fd, "name");
    if (name.length < 2 || name.length > 80) throw new ActionError("Le nom de l'espace doit faire entre 2 et 80 caractères.");
    // La mise en forme saisie (espaces) est conservée ; seul le nombre de chiffres est contrôlé.
    const siret = optStr(fd, "siret");
    if (siret && !/^\d{14}$/.test(siret.replace(/\s/g, ""))) throw new ActionError("Le SIRET comporte 14 chiffres.");
    const nda = optStr(fd, "nda");
    if (nda && !/^\d{11}$/.test(nda.replace(/\s/g, ""))) throw new ActionError("Le numéro de déclaration d'activité comporte 11 chiffres.");
    const uai = optStr(fd, "uai")?.toUpperCase() ?? null;
    if (uai && !/^\d{7}[A-Z]$/.test(uai)) throw new ActionError("Le code UAI comporte 7 chiffres suivis d'une lettre (ex. 9741234A).");
    const email = optStr(fd, "email");
    if (email && !EMAIL.test(email)) throw new ActionError("Adresse e-mail de contact invalide.");
    const phone = optStr(fd, "phone");
    if (phone && !PHONE.test(phone)) throw new ActionError("Numéro de téléphone invalide.");
    let website = optStr(fd, "website");
    if (website && !/^https?:\/\//.test(website)) website = `https://${website}`;
    const brandColor = optStr(fd, "brandColor");
    if (brandColor && !/^#[0-9a-fA-F]{6}$/.test(brandColor)) throw new ActionError("Couleur invalide (format #RRGGBB).");
    await db.transaction(async (tx) => {
      await tx.update(organization).set({ name }).where(eq(organization.id, ctx.org.id));
      await tx.update(tenant).set({
        siret, nda, uai, email, phone, website, brandColor,
        address: optStr(fd, "address"), city: optStr(fd, "city"), tagline: optStr(fd, "tagline"),
      }).where(eq(tenant.id, ctx.org.id));
    });
    revalidatePath("/app", "layout");
    return { ok: true, message: "Identité de l'espace enregistrée." };
  });
}

/** Invite une personne dans l'équipe (e-mail d'invitation envoyé par Better Auth). */
export async function inviteMember(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    requireAdmin(ctx);
    const email = str(fd, "email").toLowerCase();
    if (!EMAIL.test(email)) throw new ActionError("Adresse e-mail invalide.");
    const role = str(fd, "role");
    if (!ASSIGNABLE.includes(role)) throw new ActionError("Rôle non proposé.");
    try {
      await auth.api.createInvitation({ headers: await headers(), body: { email, role: role as "direction", organizationId: ctx.org.id } });
    } catch (e) {
      throw new ActionError(apiMessage(e));
    }
    revalidatePath("/app/parametres");
    return { ok: true, message: `Invitation envoyée à ${email} (${roleLabel(role)}).` };
  });
}

export async function cancelInvite(invitationId: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    requireAdmin(ctx);
    const [inv] = await db.select().from(invitation).where(and(eq(invitation.id, invitationId), eq(invitation.organizationId, ctx.org.id))).limit(1);
    if (!inv) throw new ActionError("Invitation introuvable dans cet espace.");
    try {
      await auth.api.cancelInvitation({ headers: await headers(), body: { invitationId: inv.id } });
    } catch (e) {
      throw new ActionError(apiMessage(e));
    }
    revalidatePath("/app/parametres");
    return { ok: true, message: `Invitation de ${inv.email} annulée.` };
  });
}

export async function changeMemberRole(memberId: string, role: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    requireAdmin(ctx);
    if (!ASSIGNABLE.includes(role)) throw new ActionError("Rôle non proposé.");
    const [m] = await db.select().from(member).where(and(eq(member.id, memberId), eq(member.organizationId, ctx.org.id))).limit(1);
    if (!m) throw new ActionError("Membre introuvable dans cet espace.");
    if (m.userId === ctx.user.id) throw new ActionError("Vous ne pouvez pas modifier votre propre rôle.");
    if (m.role === "owner") throw new ActionError("Le rôle de la personne propriétaire de l'espace ne peut pas être modifié.");
    if (!(m.role in ROLES) || !(ASSIGNABLE.includes(m.role))) throw new ActionError("Ce compte n'est pas un membre de l'équipe.");
    if (m.role === role) return { ok: true };
    try {
      await auth.api.updateMemberRole({ headers: await headers(), body: { memberId: m.id, role, organizationId: ctx.org.id } });
    } catch (e) {
      throw new ActionError(apiMessage(e));
    }
    revalidatePath("/app/parametres");
    return { ok: true, message: `Rôle mis à jour : ${roleLabel(role)}.` };
  });
}

/** Référents handicap, qualité et mobilité (affichés au public et dans les documents). */
export async function updateReferents(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    requireAdmin(ctx);
    const clean = (k: string) => {
      const v = optStr(fd, k);
      if (v && v.length > 120) throw new ActionError("Nom de référent trop long.");
      return v ?? undefined;
    };
    await db.update(tenant).set({ referents: { handicap: clean("handicap"), qualite: clean("qualite"), mobilite: clean("mobilite") } }).where(eq(tenant.id, ctx.org.id));
    revalidatePath("/app/parametres");
    return { ok: true, message: "Référents enregistrés." };
  });
}

/** Profil de la personne connectée (nom, téléphone). */
export async function updateProfile(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    await staffAction({ readOnly: true });
    const name = str(fd, "name");
    if (name.length < 2 || name.length > 80) throw new ActionError("Indiquez votre nom (2 à 80 caractères).");
    const phone = optStr(fd, "phone");
    if (phone && !PHONE.test(phone)) throw new ActionError("Numéro de téléphone invalide.");
    try {
      await auth.api.updateUser({ headers: await headers(), body: { name, phone: phone ?? undefined } as { name: string } });
    } catch (e) {
      throw new ActionError(apiMessage(e));
    }
    revalidatePath("/app", "layout");
    return { ok: true, message: "Profil mis à jour." };
  });
}
