#!/usr/bin/env node
/**
 * Prépare les fichiers d'une mise à jour « over the air » à joindre à une GitHub Release.
 *
 * Entrée : le dossier produit par `npx expo export` (avec `metadata.json`) et la configuration
 * publique de l'app (`npx expo config --type public --json`).
 * Sortie : un dossier « à plat » (une release GitHub n'accepte pas de sous-dossiers) contenant :
 *   - chaque fichier du bundle et des assets, nommé `<md5>.<extension>` (nom unique par contenu) ;
 *   - `metadata.json`, copié tel quel depuis l'export ;
 *   - `maj.json`, l'index lu par le serveur de mises à jour (`/api/mobile/maj/manifeste`) :
 *     identifiant, date, version d'exécution, et pour chaque plateforme le bundle et les assets
 *     avec leur hachage SHA-256 (base64url) et leur clé, calculés ici sur les octets exacts publiés.
 *
 * Le calcul se fait ici plutôt que sur le serveur : le bundle pèse plusieurs Mo, et la route
 * n'a ainsi qu'un petit fichier JSON à lire.
 *
 * Usage : node scripts/preparer-maj.mjs <dossier-export> <config-publique.json> <dossier-sortie>
 * Dans GitHub Actions, écrit `runtime=<version d'exécution>` et `id=<identifiant>` dans $GITHUB_OUTPUT.
 */
import { createHash } from "node:crypto";
import { appendFileSync, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const [exportDir, configPath, outDir] = process.argv.slice(2).map((p) => p && resolve(p));
if (!exportDir || !configPath || !outDir) {
  console.error("Usage : node scripts/preparer-maj.mjs <dossier-export> <config-publique.json> <dossier-sortie>");
  process.exit(1);
}

const TYPES = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  bmp: "image/bmp",
  svg: "image/svg+xml",
  ttf: "font/ttf",
  otf: "font/otf",
  woff: "font/woff",
  woff2: "font/woff2",
  json: "application/json",
  xml: "application/xml",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  mp4: "video/mp4",
  html: "text/html",
  txt: "text/plain",
};

const metadataRaw = readFileSync(join(exportDir, "metadata.json"));
const metadata = JSON.parse(metadataRaw.toString("utf8"));
const config = JSON.parse(readFileSync(configPath, "utf8").replace(/^﻿/, ""));

/** Version d'exécution : chaîne fixe, ou politique `appVersion` (= `version` de app.json). */
function runtimeVersionOf(cfg) {
  const rv = cfg.runtimeVersion;
  if (typeof rv === "string" && rv) return rv;
  if (rv && typeof rv === "object" && rv.policy === "appVersion" && cfg.version) return cfg.version;
  throw new Error(`Politique de version d'exécution non prise en charge par ce script : ${JSON.stringify(rv)}`);
}

const runtimeVersion = runtimeVersionOf(config);
if (!/^[0-9A-Za-z._-]+$/.test(runtimeVersion)) throw new Error(`Version d'exécution invalide pour une étiquette Git : ${runtimeVersion}`);

mkdirSync(outDir, { recursive: true });

const written = new Set();

/** Hache un fichier de l'export, le copie sous un nom unique et renvoie sa description. */
function describe(relPath, ext, isLaunchAsset) {
  // `expo export` sous Windows écrit des chemins avec « \ ».
  const normalized = relPath.replace(/\\/g, "/");
  const bytes = readFileSync(join(exportDir, normalized));
  const hash = createHash("sha256").update(bytes).digest("base64url");
  const key = createHash("md5").update(bytes).digest("hex");
  const extension = isLaunchAsset ? "bundle" : String(ext ?? "").replace(/^\./, "") || "bin";
  const name = `${key}.${extension}`;
  if (!written.has(name)) {
    copyFileSync(join(exportDir, normalized), join(outDir, name));
    written.add(name);
  }
  return {
    name,
    hash,
    key,
    contentType: isLaunchAsset ? "application/javascript" : TYPES[extension.toLowerCase()] ?? "application/octet-stream",
    ...(isLaunchAsset ? {} : { fileExtension: `.${extension}` }),
    size: bytes.length,
  };
}

const platforms = {};
for (const [platform, files] of Object.entries(metadata.fileMetadata ?? {})) {
  if (platform !== "ios" && platform !== "android") continue;
  platforms[platform] = {
    launchAsset: describe(files.bundle, null, true),
    assets: (files.assets ?? []).map((a) => describe(a.path, a.ext, false)),
  };
}
if (!Object.keys(platforms).length) throw new Error("Aucune plateforme iOS ou Android dans metadata.json.");

// Identifiant stable pour un même contenu : SHA-256 des métadonnées et de la configuration, mis en forme d'UUID.
const digest = createHash("sha256").update(metadataRaw).update(JSON.stringify(config)).digest("hex");
const id = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-${digest.slice(12, 16)}-${digest.slice(16, 20)}-${digest.slice(20, 32)}`;

const index = {
  format: 1,
  id,
  createdAt: new Date().toISOString(),
  runtimeVersion,
  commit: process.env.GITHUB_SHA ?? null,
  platforms,
  expoClient: config,
};

writeFileSync(join(outDir, "maj.json"), JSON.stringify(index, null, 2));
copyFileSync(join(exportDir, "metadata.json"), join(outDir, "metadata.json"));

const summary = Object.entries(platforms)
  .map(([p, f]) => `${p} : bundle ${(f.launchAsset.size / 1e6).toFixed(1)} Mo, ${f.assets.length} assets`)
  .join(" ; ");
console.log(`Mise à jour ${id} (version d'exécution ${runtimeVersion}) : ${summary}. ${written.size + 2} fichiers dans ${outDir}.`);

if (process.env.GITHUB_OUTPUT && existsSync(process.env.GITHUB_OUTPUT)) {
  appendFileSync(process.env.GITHUB_OUTPUT, `runtime=${runtimeVersion}\nid=${id}\n`);
}
