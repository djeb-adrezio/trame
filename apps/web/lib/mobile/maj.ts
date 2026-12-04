import "server-only";
import { createSign, randomBytes } from "node:crypto";
import { env } from "@trame/env";

/**
 * Serveur de mises à jour « over the air » de l'app mobile (protocole Expo Updates v1).
 *
 * Les mises à jour sont des GitHub Releases du dépôt public, étiquetées
 * `mobile-<version d'exécution>-<n>` par le workflow `.github/workflows/mobile-maj.yml`.
 * Chaque release contient `maj.json` (index produit par `apps/mobile/scripts/preparer-maj.mjs`
 * avec les hachages déjà calculés), `metadata.json` (sortie de `expo export`) et les fichiers
 * du bundle et des assets. Les URL servies au téléphone sont les téléchargements publics de la release.
 */

export type Platform = "ios" | "android";

type IndexAsset = { name: string; hash: string; key: string; contentType: string; fileExtension?: string };

/** Contenu de `maj.json`. */
type UpdateIndex = {
  format: 1;
  id: string;
  createdAt: string;
  runtimeVersion: string;
  platforms: Partial<Record<Platform, { launchAsset: IndexAsset; assets: IndexAsset[] }>>;
  expoClient?: Record<string, unknown>;
};

type ManifestAsset = { hash: string; key: string; contentType: string; fileExtension?: string; url: string };

export type Manifest = {
  id: string;
  createdAt: string;
  runtimeVersion: string;
  launchAsset: ManifestAsset;
  assets: ManifestAsset[];
  metadata: Record<string, string>;
  extra: { expoClient?: Record<string, unknown> };
};

type GhRelease = { tag_name: string; draft: boolean; prerelease: boolean; assets: { name: string; browser_download_url: string; state?: string }[] };

/** GitHub injoignable ou limite atteinte : distinct de « aucune mise à jour ». */
export class UpstreamError extends Error {}

/** Durées de cache (secondes) : l'API GitHub non authentifiée est limitée à 60 requêtes par heure. */
const CACHE_TAGS_LIST = 300;
const CACHE_RELEASE = 3600;
const CACHE_INDEX = 600;

/** Nombre de releases candidates essayées (de la plus récente à la plus ancienne). */
const MAX_CANDIDATES = 3;

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function githubHeaders(): HeadersInit {
  const token = env.GITHUB_TOKEN;
  return {
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "trame-mises-a-jour-mobile",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
}

async function githubJson<T>(path: string, revalidate: number): Promise<T | null> {
  let res: Response;
  try {
    res = await fetch(`${env.MOBILE_MAJ_GITHUB_API}${path}`, { headers: githubHeaders(), cache: "force-cache", next: { revalidate, tags: ["mobile-maj"] } });
  } catch (e) {
    throw new UpstreamError(`GitHub injoignable : ${(e as Error).message}`);
  }
  if (res.status === 404) return null;
  if (!res.ok) throw new UpstreamError(`GitHub a répondu ${res.status} pour ${path}`);
  return (await res.json()) as T;
}

/** Étiquettes `mobile-<runtime>-<n>` existantes, de la plus récente (n le plus grand) à la plus ancienne. */
async function candidateTags(runtimeVersion: string): Promise<string[]> {
  const prefix = `mobile-${runtimeVersion}-`;
  const refs = await githubJson<{ ref: string }[]>(`/repos/${env.MOBILE_MAJ_DEPOT}/git/matching-refs/tags/${encodeURIComponent(prefix)}`, CACHE_TAGS_LIST);
  const re = new RegExp(`^refs/tags/${escapeRegExp(prefix)}(\\d+)$`);
  return (refs ?? [])
    .map((r) => {
      const m = re.exec(r.ref);
      return m ? { tag: r.ref.slice("refs/tags/".length), n: Number(m[1]) } : null;
    })
    .filter((x): x is { tag: string; n: number } => !!x)
    .sort((a, b) => b.n - a.n)
    .map((x) => x.tag);
}

function isIndexAsset(a: unknown): a is IndexAsset {
  const o = a as IndexAsset;
  return !!o && typeof o.name === "string" && typeof o.hash === "string" && /^[A-Za-z0-9_-]{43}$/.test(o.hash) && typeof o.key === "string" && !!o.key && typeof o.contentType === "string";
}

function isIndex(x: unknown, runtimeVersion: string, platform: Platform): x is UpdateIndex {
  const o = x as UpdateIndex;
  const p = o?.platforms?.[platform];
  return (
    !!o &&
    o.format === 1 &&
    typeof o.id === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(o.id) &&
    !Number.isNaN(Date.parse(o.createdAt)) &&
    o.runtimeVersion === runtimeVersion &&
    !!p &&
    isIndexAsset(p.launchAsset) &&
    Array.isArray(p.assets) &&
    p.assets.every(isIndexAsset)
  );
}

/** Construit le manifeste d'une release, ou `null` si elle est incomplète ou ne vise pas cette plateforme. */
async function manifestFromRelease(tag: string, runtimeVersion: string, platform: Platform): Promise<Manifest | null> {
  const release = await githubJson<GhRelease>(`/repos/${env.MOBILE_MAJ_DEPOT}/releases/tags/${encodeURIComponent(tag)}`, CACHE_RELEASE);
  if (!release || release.draft || release.prerelease) return null;

  const urls = new Map(release.assets.filter((a) => !a.state || a.state === "uploaded").map((a) => [a.name, a.browser_download_url]));
  const indexUrl = urls.get("maj.json");
  if (!indexUrl) return null;

  let index: unknown;
  try {
    const res = await fetch(indexUrl, { headers: { "user-agent": "trame-mises-a-jour-mobile" }, cache: "force-cache", next: { revalidate: CACHE_INDEX, tags: ["mobile-maj"] } });
    if (!res.ok) throw new UpstreamError(`maj.json de ${tag} : ${res.status}`);
    index = await res.json();
  } catch (e) {
    if (e instanceof UpstreamError) throw e;
    throw new UpstreamError(`maj.json de ${tag} illisible : ${(e as Error).message}`);
  }
  if (!isIndex(index, runtimeVersion, platform)) return null;

  const files = index.platforms[platform]!;
  const toAsset = (a: IndexAsset, launch: boolean): ManifestAsset | null => {
    const url = urls.get(a.name);
    if (!url) return null;
    return { hash: a.hash, key: a.key, contentType: a.contentType, ...(!launch && a.fileExtension ? { fileExtension: a.fileExtension } : {}), url };
  };
  const launchAsset = toAsset(files.launchAsset, true);
  const assets = files.assets.map((a) => toAsset(a, false));
  if (!launchAsset || assets.some((a) => !a)) return null;

  return {
    id: index.id.toLowerCase(),
    createdAt: new Date(index.createdAt).toISOString(),
    runtimeVersion,
    launchAsset,
    assets: assets as ManifestAsset[],
    metadata: {},
    extra: index.expoClient ? { expoClient: index.expoClient } : {},
  };
}

/** Dernière mise à jour publiée pour cette plateforme et cette version d'exécution, ou `null`. */
export async function latestManifest(runtimeVersion: string, platform: Platform): Promise<Manifest | null> {
  const tags = await candidateTags(runtimeVersion);
  for (const tag of tags.slice(0, MAX_CANDIDATES)) {
    const manifest = await manifestFromRelease(tag, runtimeVersion, platform);
    if (manifest) return manifest;
  }
  return null;
}

/**
 * Signature du manifeste (RSA SHA-256, base64), au format dictionnaire « structured field »
 * attendu dans l'en-tête `expo-signature`. `null` si aucune clé n'est configurée.
 */
export function signManifest(body: string): string | null {
  const key = env.MOBILE_MAJ_CLE_PRIVEE;
  if (!key) return null;
  const sig = createSign("RSA-SHA256").update(body, "utf8").sign(key, "base64");
  return `sig="${sig}", keyid="main"`;
}

/** Corps `multipart/mixed` d'une réponse contenant le manifeste. */
export function multipartManifest(body: string, signature: string | null): { body: string; contentType: string } {
  const boundary = `trame-${randomBytes(12).toString("hex")}`;
  const headers = [`content-disposition: form-data; name="manifest"`, `content-type: application/json; charset=utf-8`, ...(signature ? [`expo-signature: ${signature}`] : [])];
  return {
    body: `--${boundary}\r\n${headers.join("\r\n")}\r\n\r\n${body}\r\n--${boundary}--\r\n`,
    contentType: `multipart/mixed; boundary=${boundary}`,
  };
}

/**
 * Négociation de contenu (en-tête `accept`) : `multipart/mixed` (client expo-updates)
 * ou JSON (`application/expo+json`, `application/json`). `null` si rien d'acceptable.
 */
export function negotiate(accept: string | null): "multipart/mixed" | "application/expo+json" | "application/json" | null {
  if (!accept) return "multipart/mixed";
  const supported = ["multipart/mixed", "application/expo+json", "application/json"] as const;
  let best: { type: (typeof supported)[number]; q: number } | null = null;
  for (const part of accept.split(",")) {
    const [rawType, ...params] = part.trim().split(";").map((s) => s.trim());
    const type = rawType?.toLowerCase();
    const q = Number(params.find((p) => p.startsWith("q="))?.slice(2) ?? 1);
    if (!type || !(q > 0)) continue;
    const candidates = type === "*/*" ? supported : type === "multipart/*" ? (["multipart/mixed"] as const) : type === "application/*" ? (["application/expo+json", "application/json"] as const) : supported.filter((s) => s === type);
    for (const c of candidates) {
      if (!best || q > best.q) best = { type: c, q };
    }
  }
  return best?.type ?? null;
}
