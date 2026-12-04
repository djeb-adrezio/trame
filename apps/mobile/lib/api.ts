/**
 * Appels à l'API mobile `/api/v1/*` de l'app web.
 * Le cookie de session Better Auth (trousseau) est joint à chaque requête.
 * Les réponses consultables hors ligne sont gardées en cache (AsyncStorage).
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import { sessionCookie } from "./auth";
import { API_URL } from "./config";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
  /** Erreur réseau (pas de réponse du serveur). */
  get offline() {
    return this.status === 0;
  }
}

const DEFAULT_MESSAGES: Record<number, string> = {
  400: "La demande est incomplète.",
  401: "Votre session a expiré. Reconnectez-vous.",
  403: "Vous n'avez pas accès à cette information.",
  404: "Élément introuvable.",
  409: "Cette action n'est plus possible.",
  413: "Le fichier est trop volumineux.",
  422: "Certaines informations sont invalides.",
  429: "Trop de demandes : patientez un instant.",
  500: "Le serveur a rencontré une erreur. Réessayez dans un instant.",
};

type Options = { method?: "GET" | "POST" | "DELETE"; body?: unknown; signal?: AbortSignal; auth?: boolean; timeoutMs?: number };

export async function api<T>(path: string, opts: Options = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.body !== undefined) headers["Content-Type"] = "application/json";
  if (opts.auth !== false) {
    const cookie = await sessionCookie();
    if (cookie) headers.Cookie = cookie;
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 20_000);
  opts.signal?.addEventListener("abort", () => controller.abort());
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v1${path}`, {
      method: opts.method ?? (opts.body !== undefined ? "POST" : "GET"),
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      credentials: "omit",
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(0, "Connexion au serveur impossible. Vérifiez votre réseau.");
  } finally {
    clearTimeout(timer);
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* réponse vide */
  }
  if (!res.ok) {
    const body = data as { error?: string; details?: unknown } | null;
    throw new ApiError(res.status, body?.error ?? DEFAULT_MESSAGES[res.status] ?? DEFAULT_MESSAGES[500], body?.details);
  }
  return data as T;
}

/* ---------------------------------------------------------------------
 * Cache des lectures (mémoire + disque pour le mode hors ligne)
 * ------------------------------------------------------------------- */

const CACHE_PREFIX = "trame.cache.";
const memory = new Map<string, { data: unknown; at: number }>();
const listeners = new Map<string, Set<() => void>>();

/** Chemins conservés sur l'appareil (consultables sans réseau). */
const PERSISTED = [/^\/me$/, /^\/planning/, /^\/documents$/, /^\/grades$/, /^\/attendance/, /^\/notifications$/, /^\/tutor\/apprentis$/, /^\/direction\/kpi$/, /^\/public\/catalogue\//];

async function readDisk<T>(path: string): Promise<{ data: T; at: number } | null> {
  try {
    const raw = await AsyncStorage.getItem(CACHE_PREFIX + path);
    return raw ? (JSON.parse(raw) as { data: T; at: number }) : null;
  } catch {
    return null;
  }
}

function writeCache(path: string, data: unknown) {
  const entry = { data, at: Date.now() };
  memory.set(path, entry);
  listeners.get(path)?.forEach((l) => l());
  if (PERSISTED.some((r) => r.test(path))) AsyncStorage.setItem(CACHE_PREFIX + path, JSON.stringify(entry)).catch(() => undefined);
}

/** Invalide (et recharge chez les écrans abonnés) les données dont le chemin commence par `prefix`. */
export function invalidate(prefix: string) {
  for (const key of [...memory.keys()]) if (key.startsWith(prefix)) memory.delete(key);
  for (const [key, set] of listeners) if (key.startsWith(prefix)) set.forEach((l) => l());
}

/** À la déconnexion : aucune donnée d'un compte ne reste sur l'appareil. */
export async function clearCache() {
  memory.clear();
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(CACHE_PREFIX));
  if (keys.length) await AsyncStorage.multiRemove(keys);
}

export type ApiState<T> = {
  data: T | undefined;
  error: ApiError | null;
  loading: boolean;
  refreshing: boolean;
  /** Données issues du cache de l'appareil (réseau indisponible). */
  stale: boolean;
  savedAt: number | null;
  reload: () => Promise<void>;
  mutate: (fn: (prev: T | undefined) => T | undefined) => void;
};

/** Lecture d'un endpoint avec cache, rechargement et repli hors ligne. */
export function useApi<T>(path: string | null): ApiState<T> {
  const cached = path ? (memory.get(path) as { data: T; at: number } | undefined) : undefined;
  const [data, setData] = useState<T | undefined>(cached?.data);
  const [savedAt, setSavedAt] = useState<number | null>(cached?.at ?? null);
  const [error, setError] = useState<ApiError | null>(null);
  const [loading, setLoading] = useState(!cached && !!path);
  const [refreshing, setRefreshing] = useState(false);
  const [stale, setStale] = useState(false);
  const alive = useRef(true);
  const current = useRef(path);
  current.current = path;

  const load = useCallback(
    async (mode: "initial" | "refresh") => {
      if (!path) return;
      if (mode === "refresh") setRefreshing(true);
      try {
        const res = await api<T>(path);
        if (!alive.current || current.current !== path) return;
        writeCache(path, res);
        setData(res);
        setSavedAt(Date.now());
        setError(null);
        setStale(false);
      } catch (e) {
        if (!alive.current || current.current !== path) return;
        const err = e instanceof ApiError ? e : new ApiError(500, "Erreur inattendue.");
        if (err.offline) {
          const disk = memory.get(path) ?? (await readDisk<T>(path));
          if (disk) {
            setData(disk.data as T);
            setSavedAt(disk.at);
            setStale(true);
            setError(null);
            return;
          }
        }
        setError(err);
      } finally {
        if (alive.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [path],
  );

  useEffect(() => {
    alive.current = true;
    if (!path) {
      setLoading(false);
      return;
    }
    const mem = memory.get(path) as { data: T; at: number } | undefined;
    setData(mem?.data);
    setSavedAt(mem?.at ?? null);
    setLoading(!mem);
    setError(null);
    void load("initial");
    const set = listeners.get(path) ?? new Set();
    const onChange = () => {
      const m = memory.get(path);
      if (m) setData(m.data as T);
      else void load("refresh");
    };
    set.add(onChange);
    listeners.set(path, set);
    return () => {
      alive.current = false;
      set.delete(onChange);
    };
  }, [path, load]);

  const mutate = useCallback(
    (fn: (prev: T | undefined) => T | undefined) => {
      setData((prev) => {
        const next = fn(prev);
        if (path && next !== undefined) memory.set(path, { data: next, at: Date.now() });
        return next;
      });
    },
    [path],
  );

  const reload = useCallback(() => load("refresh"), [load]);
  return { data, error, loading, refreshing, stale, savedAt, reload, mutate };
}
