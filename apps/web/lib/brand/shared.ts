/**
 * Identité visuelle d'un espace : constantes et utilitaires partagés
 * entre le serveur et le navigateur (aucune dépendance serveur ici).
 */

export const BRAND_KINDS = ["logo", "icon", "banner"] as const;
export type BrandKind = (typeof BRAND_KINDS)[number];

export function isBrandKind(v: unknown): v is BrandKind {
  return typeof v === "string" && (BRAND_KINDS as readonly string[]).includes(v);
}

/** Taille maximale d'une image envoyée (avant redimensionnement). */
export const BRAND_MAX_BYTES = 2 * 1024 * 1024;
export const BRAND_ACCEPT = "image/png,image/jpeg,image/svg+xml,image/webp,.png,.jpg,.jpeg,.svg,.webp";
export const BRAND_ACCEPT_MIME = ["image/png", "image/jpeg", "image/svg+xml", "image/webp"];

export const BRAND_LABEL: Record<BrandKind, { title: string; noun: string; hint: string }> = {
  logo: { title: "Logo", noun: "le logo", hint: "Affiché en tête du catalogue, des portails, des documents PDF et des e-mails. Fond transparent conseillé." },
  icon: { title: "Logo carré ou favicon", noun: "le logo carré", hint: "Icône de l'onglet du navigateur et version compacte du logo. Format carré, 256 px suffisent." },
  banner: { title: "Bannière du catalogue public", noun: "la bannière", hint: "Grande image en tête du catalogue public (photo du centre, d'un atelier…). Format paysage, 1 920 × 720 px conseillé." },
};

export const SOCIALS = [
  { key: "facebook", label: "Facebook", placeholder: "https://www.facebook.com/…" },
  { key: "instagram", label: "Instagram", placeholder: "https://www.instagram.com/…" },
  { key: "linkedin", label: "LinkedIn", placeholder: "https://www.linkedin.com/company/…" },
  { key: "youtube", label: "YouTube", placeholder: "https://www.youtube.com/@…" },
  { key: "tiktok", label: "TikTok", placeholder: "https://www.tiktok.com/@…" },
  { key: "x", label: "X (Twitter)", placeholder: "https://x.com/…" },
] as const;
export type SocialKey = (typeof SOCIALS)[number]["key"];

export const DEFAULT_CATALOG_TITLE = "Trouvez la formation qui vous lance, près de chez vous.";

export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

/** Couleur de texte lisible sur la couleur de marque (blanc ou encre, au meilleur contraste). */
export function readableOn(hex: string): "#FFFFFF" | "#0A0A0B" {
  if (!HEX_COLOR.test(hex)) return "#FFFFFF";
  const l = luminance(hex);
  const onWhite = 1.05 / (l + 0.05);
  const onInk = (l + 0.05) / (luminance("#0A0A0B") + 0.05);
  return onWhite >= onInk ? "#FFFFFF" : "#0A0A0B";
}

/** Variables CSS de la couleur de marque (`--brand`, `--brand-on`), ou rien si aucune couleur. */
export function brandVars(hex: string | null | undefined): Record<string, string> {
  if (!hex || !HEX_COLOR.test(hex)) return {};
  return { "--brand": hex, "--brand-on": readableOn(hex) };
}

/** Lien externe sûr (http/https uniquement) ; `null` sinon. */
export function safeHttpUrl(v: string | null | undefined): string | null {
  if (!v) return null;
  try {
    const u = new URL(v);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}
