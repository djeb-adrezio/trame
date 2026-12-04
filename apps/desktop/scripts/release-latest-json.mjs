#!/usr/bin/env node
/**
 * Prépare les fichiers d'une release de l'application de bureau (job « Publication » de
 * .github/workflows/bureau.yml) :
 *   - copie à plat les installateurs, les archives de mise à jour et leurs signatures ;
 *   - renomme l'archive macOS (trame.app.tar.gz → trame_<version>_universal.app.tar.gz) ;
 *   - vérifie que chaque signature a bien été produite pour <version> ;
 *   - écrit latest.json, le manifeste lu par le plugin updater
 *     (https://github.com/<dépôt>/releases/latest/download/latest.json).
 *
 * Usage : node release-latest-json.mjs <dossier-artefacts> <version> <tag> <dépôt> <dossier-sortie> <notes.md>
 * Échoue (code 1) s'il manque une plateforme : la release n'est alors pas publiée.
 */
import { copyFileSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

const [input, version, tag, repo, out, notesFile] = process.argv.slice(2);
if (!input || !version || !tag || !repo || !out) {
  console.error("Usage : node release-latest-json.mjs <artefacts> <version> <tag> <dépôt> <sortie> [notes.md]");
  process.exit(1);
}

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

mkdirSync(out, { recursive: true });
const files = walk(input);
const published = new Map(); // nom publié → chemin source
for (const f of files) {
  let name = basename(f);
  if (name === "trame.app.tar.gz" || name === "trame.app.tar.gz.sig") {
    name = name.replace("trame.app.tar.gz", `trame_${version}_universal.app.tar.gz`);
  }
  if (published.has(name)) {
    console.error(`Fichier en double dans les artefacts : ${name}`);
    process.exit(1);
  }
  published.set(name, f);
  copyFileSync(f, join(out, name));
}

const url = (name) => `https://github.com/${repo}/releases/download/${encodeURIComponent(tag)}/${encodeURIComponent(name)}`;

/** Entrée du manifeste pour l'archive dont le nom vérifie `test`, avec sa signature. */
function entry(label, test) {
  const name = [...published.keys()].find((n) => !n.endsWith(".sig") && test(n));
  if (!name) {
    console.error(`Archive de mise à jour introuvable : ${label}`);
    process.exit(1);
  }
  const sigPath = published.get(`${name}.sig`);
  if (!sigPath) {
    console.error(`Signature introuvable pour ${name} : la clé de signature est-elle configurée ?`);
    process.exit(1);
  }
  const signature = readFileSync(sigPath, "utf8").trim();
  // La CLI Tauri inscrit la version dans le commentaire de confiance de la signature ;
  // l'application l'exige (requireSignedVersion) pour empêcher un retour à une ancienne version.
  const decoded = Buffer.from(signature, "base64").toString("utf8");
  if (!decoded.includes(`\tversion:${version}`) && !decoded.includes(` version:${version}`)) {
    console.error(`La signature de ${name} n'a pas été produite pour la version ${version}.`);
    process.exit(1);
  }
  console.log(`${label} : ${name}`);
  return { signature, url: url(name) };
}

const mac = entry("macOS (universel)", (n) => n.endsWith(".app.tar.gz"));
const nsis = entry("Windows (NSIS)", (n) => n.endsWith("-setup.exe"));
const msi = entry("Windows (MSI)", (n) => n.endsWith(".msi"));

const notes = notesFile ? readFileSync(notesFile, "utf8").trim() : "";
const manifest = {
  version,
  notes,
  pub_date: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
  // L'application cherche d'abord « <os>-<arch>-<type d'installation> », puis « <os>-<arch> ».
  // Un poste installé avec le MSI se met à jour avec le MSI, un poste installé avec le
  // setup.exe (par utilisateur, sans droits administrateur) avec le setup.exe.
  platforms: {
    "darwin-aarch64": mac,
    "darwin-x86_64": mac,
    "darwin-aarch64-app": mac,
    "darwin-x86_64-app": mac,
    "windows-x86_64": nsis,
    "windows-x86_64-nsis": nsis,
    "windows-x86_64-msi": msi,
  },
};
writeFileSync(join(out, "latest.json"), `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`latest.json écrit (${Object.keys(manifest.platforms).length} entrées, version ${version}).`);
