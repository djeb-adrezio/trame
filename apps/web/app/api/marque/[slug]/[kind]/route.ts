import { and, brandAsset, db, eq, organization } from "@trame/db";
import type { NextRequest } from "next/server";
import { isBrandKind } from "@/lib/brand/shared";

/**
 * Image de marque publique d'un espace (logo, logo carré, bannière du catalogue).
 * Les images sont publiques par nature (catalogue, e-mails) ; l'adresse versionnée
 * (?v=<empreinte>) est mise en cache sans limite, les autres quelques minutes.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string; kind: string }> }) {
  const { slug, kind } = await params;
  if (!isBrandKind(kind)) return new Response("Image introuvable.", { status: 404 });
  const [row] = await db
    .select({ mime: brandAsset.mime, data: brandAsset.data, hash: brandAsset.hash })
    .from(brandAsset)
    .innerJoin(organization, eq(organization.id, brandAsset.organizationId))
    .where(and(eq(organization.slug, slug), eq(brandAsset.kind, kind)))
    .limit(1);
  if (!row) return new Response("Image introuvable.", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });

  const etag = `"${row.hash}"`;
  const versioned = req.nextUrl.searchParams.get("v") === row.hash;
  const headers: Record<string, string> = {
    "Content-Type": row.mime,
    "Cache-Control": versioned ? "public, max-age=31536000, immutable" : "public, max-age=300, stale-while-revalidate=86400",
    ETag: etag,
    "X-Content-Type-Options": "nosniff",
    // Défense en profondeur (SVG stocké tel quel en mode de repli) : aucun script, aucune ressource externe.
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox",
    "Cross-Origin-Resource-Policy": "cross-origin",
  };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers });
  return new Response(Buffer.from(row.data, "base64"), { headers });
}
