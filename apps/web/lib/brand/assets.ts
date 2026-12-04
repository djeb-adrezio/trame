import "server-only";
import { and, brandAsset, db, eq, organization, tenant } from "@trame/db";
import { env } from "@trame/env";
import type { ProcessedImage } from "./images";
import type { BrandKind } from "./shared";

/**
 * Images de marque : stockées en base (table `brand_asset`) et servies par
 * /api/marque/<slug>/<type>?v=<empreinte>. L'adresse versionnée est recopiée dans
 * `organization.logo` (logo) ou `tenant.icon_url` / `tenant.banner_url` :
 * les pages n'ont jamais à charger l'image elle-même, et le cache navigateur
 * est permanent tant que l'image ne change pas.
 */

export function brandAssetPath(slug: string, kind: BrandKind, hash: string): string {
  return `/api/marque/${encodeURIComponent(slug)}/${kind}?v=${hash}`;
}

/** Adresse absolue (e-mails, application mobile) ; les adresses http(s) sont gardées telles quelles. */
export function absoluteUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  if (path.startsWith("/")) return `${env.WEB_URL.replace(/\/+$/, "")}${path}`;
  return null;
}

export async function saveBrandAsset(org: { id: string; slug: string }, kind: BrandKind, img: ProcessedImage): Promise<string> {
  const url = brandAssetPath(org.slug, kind, img.hash);
  const values = { mime: img.mime, data: img.data.toString("base64"), width: img.width, height: img.height, bytes: img.data.length, hash: img.hash, updatedAt: new Date() };
  await db.transaction(async (tx) => {
    await tx.insert(brandAsset).values({ organizationId: org.id, kind, ...values })
      .onConflictDoUpdate({ target: [brandAsset.organizationId, brandAsset.kind], set: values });
    if (kind === "logo") await tx.update(organization).set({ logo: url }).where(eq(organization.id, org.id));
    else await tx.update(tenant).set(kind === "icon" ? { iconUrl: url } : { bannerUrl: url }).where(eq(tenant.id, org.id));
  });
  return url;
}

export async function deleteBrandAsset(orgId: string, kind: BrandKind): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.delete(brandAsset).where(and(eq(brandAsset.organizationId, orgId), eq(brandAsset.kind, kind)));
    if (kind === "logo") await tx.update(organization).set({ logo: null }).where(eq(organization.id, orgId));
    else await tx.update(tenant).set(kind === "icon" ? { iconUrl: null } : { bannerUrl: null }).where(eq(tenant.id, orgId));
  });
}

export type BrandImage = { mime: string; bytes: Uint8Array; width: number | null; height: number | null };

/**
 * Image de marque pour un PDF (PNG ou JPEG uniquement) : le logo, sinon le logo carré.
 * Ne lève jamais d'erreur : un document reste générable sans logo.
 */
export async function loadPdfLogo(orgId: string | null | undefined): Promise<BrandImage | null> {
  if (!orgId) return null;
  try {
    const rows = await db.select({ kind: brandAsset.kind, mime: brandAsset.mime, data: brandAsset.data, width: brandAsset.width, height: brandAsset.height })
      .from(brandAsset).where(eq(brandAsset.organizationId, orgId));
    const pick = ["logo", "icon"].map((k) => rows.find((r) => r.kind === k && (r.mime === "image/png" || r.mime === "image/jpeg"))).find(Boolean);
    if (!pick) return null;
    return { mime: pick.mime, bytes: new Uint8Array(Buffer.from(pick.data, "base64")), width: pick.width, height: pick.height };
  } catch (e) {
    console.warn("[marque] logo PDF indisponible :", (e as Error).message);
    return null;
  }
}

export type EmailBrand = { name: string; logoUrl: string | null; color: string | null };

/** Habillage des e-mails envoyés au nom d'un espace. */
export function emailBrand(src: { org: { name: string; logo: string | null }; tenant?: { brandColor: string | null } | null }): EmailBrand {
  return { name: src.org.name, logoUrl: absoluteUrl(src.org.logo), color: src.tenant?.brandColor ?? null };
}
