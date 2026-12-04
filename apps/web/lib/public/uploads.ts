import "server-only";

/**
 * Dépôt de pièces (justificatifs, pièces de candidature).
 * Sans stockage objet configuré, le fichier est conservé en « data URL »
 * dans `document.content` (taille limitée) ; il est servi par
 * /portail/documents/[id].
 */
export const UPLOAD_MAX_BYTES = 4 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "application/pdf": "PDF", "image/jpeg": "JPG", "image/png": "PNG", "image/webp": "WEBP", "image/heic": "HEIC", "image/heif": "HEIF",
};
export const UPLOAD_ACCEPT = Object.keys(TYPES).join(",");

export type Upload = { dataUrl: string; name: string; size: number; type: string };

export async function readUpload(form: FormData, field = "fichier", maxBytes = UPLOAD_MAX_BYTES): Promise<{ ok: true; file: Upload } | { ok: false; error: string }> {
  const f = form.get(field);
  if (!f || typeof f === "string" || f.size === 0) return { ok: false, error: "Choisissez un fichier." };
  if (f.size > maxBytes) return { ok: false, error: `Fichier trop volumineux (${Math.round(maxBytes / 1024 / 1024)} Mo au maximum).` };
  const type = f.type || "application/octet-stream";
  if (!TYPES[type]) return { ok: false, error: "Format non accepté : PDF, JPG, PNG, WEBP ou HEIC." };
  const buf = Buffer.from(await f.arrayBuffer());
  return { ok: true, file: { dataUrl: `data:${type};base64,${buf.toString("base64")}`, name: f.name.slice(0, 120) || "document", size: f.size, type } };
}

export function tailleLisible(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo`;
}
