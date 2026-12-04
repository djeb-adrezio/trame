/**
 * Génère les icônes et l'écran de lancement de l'app à partir du logo trame
 * (maquettes/mobile/project/AppIcon.dc.html). Usage : `node scripts/generate-assets.mjs`.
 * Utilise `sharp` (présent dans le monorepo).
 */
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const sharp = require("sharp");
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "assets");
mkdirSync(out, { recursive: true });

const T = (stroke, dot) =>
  `<path d="M9 10.5H23M16 10.5V18.6C16 21.4 17.6 23 20.4 23" fill="none" stroke="${stroke}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>` +
  (dot ? `<circle cx="23.7" cy="23" r="2.1" fill="${dot}"/>` : "");

/** Icône : fond noir, T blanc, point mauve. Le tracé occupe ~73 % de la surface (comme la maquette 240/176). */
const icon = (size, bg = "#0A0A0B") => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" fill="${bg}"/>
  <g transform="translate(${size * 0.1333} ${size * 0.1333}) scale(${(size * 0.7333) / 32})">${T("#FFFFFF", "#8B5CF6")}</g>
</svg>`;

/** Premier plan de l'icône adaptative Android (zone sûre : 66 % centraux), fond transparent. */
const adaptive = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <g transform="translate(${size * 0.21} ${size * 0.21}) scale(${(size * 0.58) / 32})">${T("#FFFFFF", "#8B5CF6")}</g>
</svg>`;

/** Lancement sombre : carré blanc arrondi, T noir, point mauve (maquette « Lancement — sombre »). */
const splash = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 76 76">
  <rect width="76" height="76" rx="17" fill="#FFFFFF"/>
  <g transform="translate(10 10) scale(1.75)">${T("#0A0A0B", "#8B5CF6")}</g>
</svg>`;

/** Icône de notification Android : silhouette blanche sur fond transparent. */
const notif = (size) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32">${T("#FFFFFF", "#FFFFFF")}</svg>`;

const jobs = [
  ["icon.png", icon(1024)],
  ["adaptive-icon.png", adaptive(1024)],
  ["splash-icon.png", splash(512)],
  ["favicon.png", icon(48)],
  ["notification-icon.png", notif(96)],
];
for (const [name, svg] of jobs) {
  await sharp(Buffer.from(svg)).png().toFile(join(out, name));
  console.log("✓", name);
}
