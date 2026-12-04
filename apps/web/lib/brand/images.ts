import "server-only";
import { createHash } from "node:crypto";
import { BRAND_MAX_BYTES, type BrandKind } from "./shared";

/**
 * Traitement des images de marque envoyées depuis les paramètres.
 * - le type réel est déduit de la signature du fichier (jamais du nom ni du type annoncé) ;
 * - un SVG est nettoyé (script, gestionnaires on*, liens javascript: ou externes) puis converti en PNG ;
 * - les images sont redimensionnées et compressées (quelques dizaines de Ko) avant d'être stockées en base.
 */

export class BrandImageError extends Error {}

export type ProcessedImage = { mime: string; data: Buffer; width: number | null; height: number | null; hash: string };

type Sniffed = "png" | "jpeg" | "webp" | "svg";

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

export function sniffImage(buf: Buffer): Sniffed | null {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(PNG_SIG)) return "png";
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpeg";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  const head = buf.subarray(0, 8192).toString("utf8").replace(/^﻿/, "").trimStart();
  if (/^(<\?xml[^>]*\?>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE\s+svg[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) return "svg";
  return null;
}

const DANGEROUS_ELEMENTS = ["script", "foreignObject", "iframe", "embed", "object", "audio", "video", "handler", "listener", "set"];
const SAFE_DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i;

/** Nettoie un SVG : éléments actifs, gestionnaires d'événements, liens javascript: ou externes, entités XML. */
export function sanitizeSvg(input: string): string {
  if (/<!ENTITY/i.test(input)) throw new BrandImageError("Ce SVG déclare des entités XML : il est refusé par sécurité.");
  let s = input.replace(/<!DOCTYPE[^>[]*(\[[\s\S]*?\])?\s*>/gi, "");
  for (const tag of DANGEROUS_ELEMENTS) {
    s = s.replace(new RegExp(`<${tag}\\b[\\s\\S]*?<\\/${tag}\\s*>`, "gi"), "");
    s = s.replace(new RegExp(`<\\/?${tag}\\b[^>]*>`, "gi"), "");
  }
  // Animations qui modifieraient un lien.
  s = s.replace(/<animate\w*\b[^>]*attributeName\s*=\s*["']?(xlink:)?href[^>]*>/gi, "");
  // Gestionnaires d'événements (onload, onclick…).
  s = s.replace(/[\s/]on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, " ");
  // Liens : seulement les ancres internes (#id) et les images embarquées.
  s = s.replace(/(\s)((?:xlink:)?href)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi, (_m, sp: string, attr: string, _q, d?: string, sq?: string, bare?: string) => {
    const v = (d ?? sq ?? bare ?? "").trim();
    return v.startsWith("#") || SAFE_DATA_IMAGE.test(v) ? `${sp}${attr}="${v}"` : sp;
  });
  // CSS : pas d'import ni de ressource externe.
  s = s.replace(/@import[^;]*;?/gi, "");
  s = s.replace(/url\(\s*(['"]?)(?!#)[^)]*\1\s*\)/gi, "none");
  s = s.replace(/javascript\s*:/gi, "");
  if (!/<svg[\s>]/i.test(s)) throw new BrandImageError("Fichier SVG illisible.");
  return s;
}

type Spec = { width: number; height: number; fit: "inside" | "contain"; format: "png" | "jpeg"; maxBytes: number };
const SPECS: Record<BrandKind, Spec> = {
  logo: { width: 800, height: 400, fit: "inside", format: "png", maxBytes: 400_000 },
  icon: { width: 256, height: 256, fit: "contain", format: "png", maxBytes: 200_000 },
  banner: { width: 1920, height: 1080, fit: "inside", format: "jpeg", maxBytes: 800_000 },
};
/** Sans sharp (cas de repli), image brute acceptée jusqu'à cette taille. */
const RAW_FALLBACK_MAX = 512 * 1024;

type SharpFn = typeof import("sharp").default;
let sharpLoader: Promise<SharpFn | null> | null = null;
function loadSharp(): Promise<SharpFn | null> {
  sharpLoader ??= import("sharp").then((m) => ((m as { default?: SharpFn }).default ?? (m as unknown as SharpFn))).catch((e) => {
    console.warn("[marque] sharp indisponible, images stockées sans redimensionnement :", (e as Error).message);
    return null;
  });
  return sharpLoader;
}

const shortHash = (b: Buffer) => createHash("sha256").update(b).digest("hex").slice(0, 16);

const MIME: Record<Sniffed, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" };

export async function processBrandImage(file: File, kind: BrandKind): Promise<ProcessedImage> {
  if (file.size === 0) throw new BrandImageError("Le fichier est vide.");
  if (file.size > BRAND_MAX_BYTES) throw new BrandImageError("Image trop lourde : 2 Mo au maximum.");
  const raw = Buffer.from(await file.arrayBuffer());
  if (raw.length > BRAND_MAX_BYTES) throw new BrandImageError("Image trop lourde : 2 Mo au maximum.");
  const type = sniffImage(raw);
  if (!type) throw new BrandImageError("Format non reconnu : envoyez une image PNG, JPG, SVG ou WebP.");

  let input = raw;
  if (type === "svg") input = Buffer.from(sanitizeSvg(raw.toString("utf8")), "utf8");

  const sharp = await loadSharp();
  const spec = SPECS[kind];
  if (!sharp) {
    // Repli : image d'origine (SVG nettoyé), servie avec une politique de sécurité stricte.
    if (input.length > RAW_FALLBACK_MAX) throw new BrandImageError("Image trop lourde pour être enregistrée telle quelle : réduisez-la sous 500 Ko.");
    return { mime: MIME[type], data: input, width: null, height: null, hash: shortHash(input) };
  }

  try {
    let density: number | undefined;
    if (type === "svg") {
      // Rastérisation nette : densité calculée pour atteindre la taille cible.
      const meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata();
      const side = Math.max(meta.width ?? 0, meta.height ?? 0) || 300;
      density = Math.min(1200, Math.max(72, Math.ceil((72 * Math.max(spec.width, spec.height)) / side)));
    }
    const base = () => sharp(input, { limitInputPixels: 40_000_000, density, animated: false })
      .rotate()
      .resize({
        width: spec.width, height: spec.height, fit: spec.fit,
        withoutEnlargement: type !== "svg",
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      });
    let out: { data: Buffer; info: { width: number; height: number } };
    if (spec.format === "jpeg") {
      out = await base().flatten({ background: "#ffffff" }).jpeg({ quality: 80, mozjpeg: true }).toBuffer({ resolveWithObject: true });
      if (out.data.length > spec.maxBytes) out = await base().flatten({ background: "#ffffff" }).jpeg({ quality: 62, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    } else {
      out = await base().png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer({ resolveWithObject: true });
      if (out.data.length > 120_000) {
        const pal = await base().png({ compressionLevel: 9, palette: true, quality: 90, effort: 8 }).toBuffer({ resolveWithObject: true });
        if (pal.data.length < out.data.length) out = pal;
      }
    }
    if (out.data.length > spec.maxBytes) throw new BrandImageError("Image trop complexe pour être compressée : simplifiez-la ou réduisez-la.");
    return { mime: spec.format === "jpeg" ? "image/jpeg" : "image/png", data: out.data, width: out.info.width, height: out.info.height, hash: shortHash(out.data) };
  } catch (e) {
    if (e instanceof BrandImageError) throw e;
    console.warn("[marque] image illisible :", (e as Error).message);
    throw new BrandImageError("Image illisible ou corrompue. Essayez un autre fichier.");
  }
}
