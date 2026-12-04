/**
 * Génère l'icône source (PNG 1024 × 1024) de l'application de bureau
 * à partir du logo de `maquettes/_shared/DESIGN.md`.
 *
 * Usage (depuis apps/desktop) :
 *   npx tsx scripts/generate-icon.ts
 *   npx tauri icon src-tauri/icons/app-icon.png
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "src-tauri", "icons", "app-icon.png");

// Logo officiel : carré noir arrondi, « T » blanc dont la jambe repart en fil, point mauve.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="9" fill="#0A0A0B"/>
  <path d="M9 10.5H23M16 10.5V18.6C16 21.4 17.6 23 20.4 23" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="23.7" cy="23" r="2.1" fill="#8B5CF6"/>
</svg>`;

mkdirSync(dirname(out), { recursive: true });
const png = await sharp(Buffer.from(svg), { density: 72 }).resize(1024, 1024).png().toBuffer();
writeFileSync(out, png);
console.log(`Icône source écrite : ${out}`);
