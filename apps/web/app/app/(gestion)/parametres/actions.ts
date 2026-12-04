"use server";
import { ROLES, STAFF_ROLES, roleLabel } from "@trame/core";
import { and, db, eq, invitation, member, organization, tenant, type TenantSocials } from "@trame/db";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import { deleteBrandAsset, saveBrandAsset } from "@/lib/brand/assets";
import { BrandImageError, processBrandImage } from "@/lib/brand/images";
import { BRAND_LABEL, HEX_COLOR, SOCIALS, isBrandKind, safeHttpUrl } from "@/lib/brand/shared";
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

/** Champ texte facultatif limité en longueur. */
function optText(fd: FormData, key: string, max: number, label: string): string | null {
  const v = optStr(fd, key);
  if (v && v.length > max) throw new ActionError(`${label} : ${max} caractères au maximum.`);
  return v;
}
/** Adresse web facultative : https:// ajouté si absent, protocole http(s) obligatoire. */
function optUrl(fd: FormData, key: string, label: string): string | null {
  let v = optStr(fd, key);
  if (!v) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = `https://${v}`;
  // Contrôle par analyse d'URL, mais la saisie est conservée telle quelle (pas de « / » ajouté).
  if (!safeHttpUrl(v) || v.length > 300 || /\s/.test(v)) throw new ActionError(`${label} : adresse web invalide.`);
  return v;
}

/** Les pages qui affichent l'identité de l'espace. */
function revalidateBrand(slug: string) {
  revalidatePath("/app", "layout");
  revalidatePath("/portail", "layout");
  revalidatePath(`/c/${slug}`, "layout");
}

/** Identité et personnalisation de l'espace (organization + tenant). */
export async function updateIdentity(_: unknown, fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    requireAdmin(ctx);
    const name = str(fd, "name");
    if (name.length < 2 || name.length > 80) throw new ActionError("Le nom affiché doit faire entre 2 et 80 caractères.");
    const legalName = optText(fd, "legalName", 120, "Raison sociale");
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
    const website = optUrl(fd, "website", "Site web");
    const brandColor = optStr(fd, "brandColor")?.toUpperCase() ?? null;
    if (brandColor && !HEX_COLOR.test(brandColor)) throw new ActionError("Couleur invalide (format #RRGGBB).");
    const socials: TenantSocials = {};
    for (const s of SOCIALS) {
      const url = optUrl(fd, `social_${s.key}`, s.label);
      if (url) socials[s.key] = url;
    }
    await db.transaction(async (tx) => {
      await tx.update(organization).set({ name }).where(eq(organization.id, ctx.org.id));
      await tx.update(tenant).set({
        siret, nda, uai, email, phone, website, brandColor, legalName, socials,
        address: optText(fd, "address", 200, "Adresse"),
        city: optText(fd, "city", 80, "Commune"),
        tagline: optText(fd, "tagline", 140, "Accroche"),
        catalogTitle: optText(fd, "catalogTitle", 90, "Titre du catalogue"),
        catalogIntro: optText(fd, "catalogIntro", 1500, "Texte de présentation"),
        legalNotice: optText(fd, "legalNotice", 6000, "Mentions légales"),
      }).where(eq(tenant.id, ctx.org.id));
    });
    revalidateBrand(ctx.org.slug);
    return { ok: true, message: "Identité de l'espace enregistrée." };
  });
}

/** Envoi (ou remplacement) d'une image de marque : logo, logo carré ou bannière. */
export async function uploadBrandAsset(fd: FormData): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    requireAdmin(ctx);
    const kind = fd.get("kind");
    if (!isBrandKind(kind)) throw new ActionError("Type d'image inconnu.");
    const file = fd.get("fichier");
    if (!file || typeof file === "string") throw new ActionError("Choisissez une image.");
    let img;
    try {
      img = await processBrandImage(file, kind);
    } catch (e) {
      if (e instanceof BrandImageError) throw new ActionError(e.message);
      throw e;
    }
    await saveBrandAsset(ctx.org, kind, img);
    revalidateBrand(ctx.org.slug);
    const f = kind === "banner" ? "e" : "";
    return { ok: true, message: `${BRAND_LABEL[kind].title} enregistré${f} (${Math.max(1, Math.round(img.data.length / 1024))} Ko après optimisation).` };
  });
}

/** Retire une image de marque (retour aux initiales ou au visuel par défaut). */
export async function removeBrandAsset(kind: string): Promise<ActionResult> {
  return safe(async () => {
    const ctx = await staffAction();
    requireAdmin(ctx);
    if (!isBrandKind(kind)) throw new ActionError("Type d'image inconnu.");
    await deleteBrandAsset(ctx.org.id, kind);
    revalidateBrand(ctx.org.slug);
    return { ok: true, message: `${BRAND_LABEL[kind].title} retiré${kind === "banner" ? "e" : ""}.` };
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
