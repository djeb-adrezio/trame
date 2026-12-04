/**
 * Génère les illustrations des e-mails (PNG en 2x) dans apps/web/public/email/.
 *
 * Chaque illustration compose une icône Lucide (licence ISC, lue dans
 * node_modules/lucide-react, rien n'est téléchargé) dans une scène aux couleurs
 * de trame : halo et cercles concentriques qui s'estompent, pastille dégradée,
 * deux petites cartes « satellites » et quelques éclats décoratifs.
 * Le fond reste transparent pour s'accorder au mode clair comme au mode sombre.
 *
 * Gmail et Outlook n'affichent pas le SVG : on rastérise avec sharp.
 *
 * Utilisation : pnpm --filter web email:images
 * (ou node apps/web/scripts/email-images.ts depuis la racine, Node 22.18+).
 */
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const OUT = join(here, "..", "public", "email");
const require = createRequire(import.meta.url);
// …/node_modules/lucide-react/dist/cjs/lucide-react.js → racine du paquet
const LUCIDE = join(dirname(require.resolve("lucide-react")), "..", "..");

type IconNode = [string, Record<string, string>][];

/** Lit les tracés d'une icône Lucide depuis son module ESM (objet `__iconData`). */
function iconNode(name: string): IconNode {
  const src = readFileSync(join(LUCIDE, "dist", "esm", "icons", `${name}.mjs`), "utf8");
  // Certains noms sont des alias : `export { default } from './autre-nom.mjs'`.
  const alias = src.match(/from '\.\/([a-z0-9-]+)\.mjs'/);
  if (alias && !src.includes("__iconData")) return iconNode(alias[1]!);
  const m = src.match(/const __iconData = (\{[\s\S]*?\n\});/);
  if (!m) throw new Error(`Icône Lucide introuvable ou format inattendu : ${name}`);
  const data = new Function(`return (${m[1]});`)() as { node: IconNode };
  return data.node;
}

/** Icône Lucide (grille 24) placée au centre (cx, cy), à la taille `size`. */
function icon(name: string, cx: number, cy: number, size: number, stroke: string, width = 2): string {
  const s = size / 24;
  const inner = iconNode(name)
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== "key").map(([k, v]) => `${k}="${v}"`).join(" ")}/>`)
    .join("");
  return `<g transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${s})" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${inner}</g>`;
}

/** Palettes de trame (packages/ui/src/trame.css). */
const PALETTES = {
  mauve: { from: "#A78BFA", to: "#6D28D9", accent: "#6D28D9", ink: "#5B21B6" },
  roi: { from: "#60A5FA", to: "#1D4ED8", accent: "#1D4ED8", ink: "#1E40AF" },
  emeraude: { from: "#34D399", to: "#047857", accent: "#059669", ink: "#047857" },
  rouge: { from: "#F87171", to: "#B91C1C", accent: "#DC2626", ink: "#B91C1C" },
  ink: { from: "#52525B", to: "#0A0A0B", accent: "#3F3F46", ink: "#18181B" },
} as const;
type Palette = keyof typeof PALETTES;

type Spec = { icon: string; satellites: [string, string]; palette: Palette };

/** Une illustration par famille d'e-mails (même clés que packages/auth/src/email-layout.ts). */
const SPECS: Record<string, Spec> = {
  connexion: { icon: "lock-keyhole", satellites: ["key-round", "smartphone"], palette: "roi" },
  securite: { icon: "shield-check", satellites: ["key-round", "lock-keyhole"], palette: "roi" },
  verification: { icon: "mail-check", satellites: ["shield-check", "at-sign"], palette: "roi" },
  invitation: { icon: "user-plus", satellites: ["users", "mail"], palette: "mauve" },
  bienvenue: { icon: "rocket", satellites: ["sparkles", "layout-dashboard"], palette: "mauve" },
  bureau: { icon: "monitor-check", satellites: ["hard-drive-download", "key-round"], palette: "ink" },
  inscription: { icon: "graduation-cap", satellites: ["file-text", "sparkles"], palette: "mauve" },
  dossier: { icon: "folder-open", satellites: ["file-up", "paperclip"], palette: "roi" },
  planning: { icon: "calendar-check", satellites: ["clock", "map-pin"], palette: "roi" },
  facture: { icon: "receipt-euro", satellites: ["credit-card", "wallet"], palette: "ink" },
  signature: { icon: "file-pen-line", satellites: ["signature", "file-check"], palette: "mauve" },
  document: { icon: "file-text", satellites: ["download", "file-check"], palette: "roi" },
  message: { icon: "message-square-text", satellites: ["mail", "send"], palette: "roi" },
  alerte: { icon: "triangle-alert", satellites: ["bell", "clock"], palette: "rouge" },
  absence: { icon: "calendar-x", satellites: ["user-x", "bell"], palette: "rouge" },
  succes: { icon: "badge-check", satellites: ["party-popper", "sparkles"], palette: "emeraude" },
  resultats: { icon: "award", satellites: ["clipboard-check", "star"], palette: "mauve" },
  echeance: { icon: "hourglass", satellites: ["calendar-clock", "bell"], palette: "mauve" },
  support: { icon: "life-buoy", satellites: ["message-circle", "headphones"], palette: "roi" },
};

/* Dimensions : affichage 520 × 150 dans l'e-mail, rendu en 2x. */
const W = 1040;
const H = 300;
const CX = W / 2;
const CY = H / 2;

/** Petit éclat à quatre branches. */
const sparkle = (x: number, y: number, r: number, fill: string, opacity: number) =>
  `<path d="M${x} ${y - r} C${x + r * 0.18} ${y - r * 0.18} ${x + r * 0.18} ${y - r * 0.18} ${x + r} ${y} C${x + r * 0.18} ${y + r * 0.18} ${x + r * 0.18} ${y + r * 0.18} ${x} ${y + r} C${x - r * 0.18} ${y + r * 0.18} ${x - r * 0.18} ${y + r * 0.18} ${x - r} ${y} C${x - r * 0.18} ${y - r * 0.18} ${x - r * 0.18} ${y - r * 0.18} ${x} ${y - r}Z" fill="${fill}" fill-opacity="${opacity}"/>`;

/** Carte satellite : petite carte blanche inclinée portant une icône secondaire. */
function satellite(name: string, x: number, y: number, rot: number, accent: string): string {
  const s = 84;
  return `<g transform="rotate(${rot} ${x} ${y})">
    <rect x="${x - s / 2}" y="${y - s / 2 + 6}" width="${s}" height="${s}" rx="22" fill="${accent}" fill-opacity="0.10" filter="url(#blur)"/>
    <rect x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" rx="22" fill="#FFFFFF" stroke="${accent}" stroke-opacity="0.18" stroke-width="2"/>
    ${icon(name, x, y, 40, accent, 2)}
  </g>`;
}

function scene(spec: Spec): string {
  const p = PALETTES[spec.palette];
  const tile = 136;
  const rings = [92, 140, 190, 242, 296, 352]
    .map((r) => `<circle cx="${CX}" cy="${CY}" r="${r}" fill="none" stroke="${p.accent}" stroke-opacity="0.22" stroke-width="2"/>`)
    .join("");
  const dots = [
    [CX - 300, CY - 96, 7, 0.28], [CX + 318, CY + 92, 9, 0.22], [CX - 120, CY + 128, 5, 0.3],
    [CX + 150, CY - 128, 6, 0.26], [CX - 380, CY + 40, 4, 0.2], [CX + 400, CY - 30, 5, 0.2],
  ].map(([x, y, r, o]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${p.accent}" fill-opacity="${o}"/>`).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="glow" cx="50%" cy="50%" r="50%">
      <stop offset="0" stop-color="${p.accent}" stop-opacity="0.16"/>
      <stop offset="0.6" stop-color="${p.accent}" stop-opacity="0.05"/>
      <stop offset="1" stop-color="${p.accent}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="fade" cx="50%" cy="50%" r="50%">
      <stop offset="0.15" stop-color="#FFFFFF" stop-opacity="1"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </radialGradient>
    <mask id="ringsMask" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}">
      <ellipse cx="${CX}" cy="${CY}" rx="${W * 0.36}" ry="${H * 0.62}" fill="url(#fade)"/>
    </mask>
    <linearGradient id="tile" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${p.from}"/>
      <stop offset="1" stop-color="${p.to}"/>
    </linearGradient>
    <linearGradient id="shine" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.38"/>
      <stop offset="0.5" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
    <filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10"/></filter>
    <filter id="shadow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="18"/></filter>
  </defs>
  <ellipse cx="${CX}" cy="${CY}" rx="${W * 0.42}" ry="${H * 0.7}" fill="url(#glow)"/>
  <g mask="url(#ringsMask)">${rings}</g>
  ${dots}
  ${sparkle(CX + 236, CY - 92, 16, p.accent, 0.55)}
  ${sparkle(CX - 250, CY + 100, 11, p.accent, 0.4)}
  ${sparkle(CX + 96, CY + 116, 8, p.accent, 0.35)}
  ${satellite(spec.satellites[0], CX - 196, CY + 26, -8, p.accent)}
  ${satellite(spec.satellites[1], CX + 196, CY - 22, 7, p.accent)}
  <rect x="${CX - tile / 2 + 6}" y="${CY - tile / 2 + 22}" width="${tile - 12}" height="${tile - 12}" rx="36" fill="${p.to}" fill-opacity="0.45" filter="url(#shadow)"/>
  <rect x="${CX - tile / 2}" y="${CY - tile / 2}" width="${tile}" height="${tile}" rx="38" fill="url(#tile)"/>
  <rect x="${CX - tile / 2}" y="${CY - tile / 2}" width="${tile}" height="${tile}" rx="38" fill="url(#shine)"/>
  <rect x="${CX - tile / 2 + 1.5}" y="${CY - tile / 2 + 1.5}" width="${tile - 3}" height="${tile - 3}" rx="36.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.28" stroke-width="3"/>
  ${icon(spec.icon, CX, CY, 68, "#FFFFFF", 2)}
</svg>`;
}

/** Marque trame (packages/ui LogoMark) pour l'en-tête des e-mails : 32 px affichés, 2x. */
const LOGO_MARK = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="#0A0A0B"/><path d="M9 10.5H23M16 10.5V18.6C16 21.4 17.6 23 20.4 23" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="23.7" cy="23" r="2.1" fill="#8B5CF6"/></svg>`;

async function png(svg: string, file: string) {
  const buf = await sharp(Buffer.from(svg)).png({ compressionLevel: 9, palette: true, quality: 92, effort: 10, dither: 0.6 }).toBuffer();
  writeFileSync(join(OUT, file), buf);
  const kb = statSync(join(OUT, file)).size / 1024;
  console.log(`${kb > 40 ? "⚠" : "✓"} ${file.padEnd(22)} ${kb.toFixed(1)} Ko`);
  if (kb > 40) process.exitCode = 1;
}

mkdirSync(OUT, { recursive: true });
await png(LOGO_MARK, "trame-mark.png");
for (const [key, spec] of Object.entries(SPECS)) await png(scene(spec), `${key}.png`);
console.log(`\n${Object.keys(SPECS).length + 1} images écrites dans ${OUT}`);
