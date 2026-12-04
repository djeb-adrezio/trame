/**
 * Mises à jour « over the air » (expo-updates, serveur auto-hébergé `/api/mobile/maj/manifeste`).
 *
 * - Au lancement à froid, expo-updates vérifie et télécharge lui-même en arrière-plan
 *   (`checkAutomatically: ON_LOAD`, `fallbackToCacheTimeout: 0`) : l'app démarre sans attendre,
 *   et la mise à jour téléchargée s'applique toute seule au prochain lancement à froid.
 * - Au retour au premier plan (au plus toutes les 15 min), on vérifie et télécharge à nouveau.
 * - Une mise à jour prête déclenche le bandeau « Mise à jour prête » (Redémarrer / Plus tard).
 * - Garde-fou : si le binaire installé est plus ancien que la version minimale annoncée par
 *   `/api/mobile/version` (changement de code natif), l'app demande une nouvelle installation.
 *
 * Dans Expo Go et en développement, `Updates.isEnabled` est faux : rien n'est vérifié.
 */
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Updates from "expo-updates";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState } from "react-native";
import { API_URL } from "@/lib/config";

/** Intervalle minimal entre deux vérifications automatiques au retour au premier plan. */
const FOREGROUND_INTERVAL = 15 * 60 * 1000;

export type CheckResult = "a-jour" | "telechargee" | "erreur" | "indisponible";

export type RequiredVersion = { versionMinimale: string; telechargement: string };

type UpdatesValue = {
  /** Faux dans Expo Go et en développement. */
  enabled: boolean;
  /** Pourquoi les mises à jour sont désactivées (texte affiché dans le profil). */
  disabledReason: string | null;
  /** Version de l'application installée (binaire). */
  appVersion: string;
  /** Mise à jour en cours d'exécution (`null` : code intégré à l'application). */
  current: { id: string | null; createdAt: Date | null; embedded: boolean };
  /** Vérification ou téléchargement en cours. */
  busy: boolean;
  /** Une mise à jour est téléchargée et attend un redémarrage. */
  ready: boolean;
  /** Bandeau masqué par « Plus tard » pour cette mise à jour. */
  dismissed: boolean;
  /** Nouvelle installation nécessaire (binaire trop ancien), sinon `null`. */
  required: RequiredVersion | null;
  check: (opts?: { manual?: boolean }) => Promise<CheckResult>;
  restart: () => Promise<void>;
  dismiss: () => void;
  recheckRequired: () => Promise<void>;
};

const UpdatesContext = createContext<UpdatesValue | null>(null);

/** Compare deux versions « 1.2.10 » segment par segment (négatif si a < b). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split(/[.+-]/).map((x) => Number.parseInt(x, 10) || 0);
  const pb = b.split(/[.+-]/).map((x) => Number.parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Version du binaire : avec la politique `appVersion`, c'est la version d'exécution. */
function binaryVersion(): string {
  return (Updates.isEnabled ? Updates.runtimeVersion : null) ?? Constants.expoConfig?.version ?? "0.0.0";
}

function disabledReason(): string | null {
  if (Updates.isEnabled) return null;
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return "Mises à jour gérées par Expo Go";
  if (__DEV__) return "Désactivées en développement";
  return "Indisponibles dans cette version de l'application";
}

async function fetchRequired(): Promise<RequiredVersion | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(`${API_URL}/api/mobile/version`, { signal: ctrl.signal, headers: { accept: "application/json" } });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RequiredVersion>;
    if (typeof data.versionMinimale !== "string" || typeof data.telechargement !== "string") return null;
    return compareVersions(binaryVersion(), data.versionMinimale) < 0 ? { versionMinimale: data.versionMinimale, telechargement: data.telechargement } : null;
  } catch {
    // Hors ligne ou serveur indisponible : on ne bloque jamais l'app sur une incertitude.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function UpdatesProvider({ children }: { children: ReactNode }) {
  const enabled = Updates.isEnabled;
  const native = Updates.useUpdates();
  const [busy, setBusy] = useState(false);
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  const [required, setRequired] = useState<RequiredVersion | null>(null);
  const inFlight = useRef<Promise<CheckResult> | null>(null);
  const lastCheck = useRef(0);

  const ready = enabled && native.isUpdatePending;
  const pendingId = native.downloadedUpdate?.updateId ?? (ready ? "en-attente" : null);
  const dismissed = !!pendingId && dismissedId === pendingId;

  const check = useCallback(
    async (opts?: { manual?: boolean }): Promise<CheckResult> => {
      if (!enabled) return "indisponible";
      if (opts?.manual) setDismissedId(null);
      if (inFlight.current) return inFlight.current;
      const run = (async (): Promise<CheckResult> => {
        setBusy(true);
        try {
          const found = await Updates.checkForUpdateAsync();
          if (!found.isAvailable && !found.isRollBackToEmbedded) return "a-jour";
          const fetched = await Updates.fetchUpdateAsync();
          return fetched.isNew || fetched.isRollBackToEmbedded ? "telechargee" : "a-jour";
        } catch {
          return "erreur";
        } finally {
          lastCheck.current = Date.now();
          setBusy(false);
        }
      })();
      inFlight.current = run;
      void run.finally(() => {
        inFlight.current = null;
      });
      return run;
    },
    [enabled],
  );

  const recheckRequired = useCallback(async () => {
    if (!enabled) return;
    setRequired(await fetchRequired());
  }, [enabled]);

  // Lancement : expo-updates vérifie déjà au démarrage (ON_LOAD) ; on ne relance une vérification
  // que s'il ne l'a pas faite (réglage modifié, erreur au démarrage). Garde-fou de version en parallèle.
  const startupDone = !native.isStartupProcedureRunning;
  const nativeChecked = !!native.lastCheckForUpdateTimeSinceRestart;
  useEffect(() => {
    if (!enabled || !startupDone) return;
    void recheckRequired();
    if (!nativeChecked) void check();
    else lastCheck.current = native.lastCheckForUpdateTimeSinceRestart?.getTime() ?? Date.now();
  }, [enabled, startupDone]); // eslint-disable-line react-hooks/exhaustive-deps

  // Retour au premier plan : nouvelle vérification (espacée) et garde-fou.
  useEffect(() => {
    if (!enabled) return;
    let previous = AppState.currentState;
    const sub = AppState.addEventListener("change", (next) => {
      const back = previous !== "active" && next === "active";
      previous = next;
      if (!back || Date.now() - lastCheck.current < FOREGROUND_INTERVAL) return;
      void recheckRequired();
      void check();
    });
    return () => sub.remove();
  }, [enabled, check, recheckRequired]);

  const restart = useCallback(async () => {
    if (!enabled) return;
    try {
      await Updates.reloadAsync();
    } catch {
      // Redémarrage refusé : la mise à jour s'appliquera au prochain lancement à froid.
    }
  }, [enabled]);

  const value = useMemo<UpdatesValue>(
    () => ({
      enabled,
      disabledReason: disabledReason(),
      appVersion: binaryVersion(),
      current: {
        id: enabled ? (native.currentlyRunning.updateId ?? Updates.updateId) : null,
        createdAt: enabled ? (native.currentlyRunning.createdAt ?? Updates.createdAt) : null,
        embedded: enabled ? native.currentlyRunning.isEmbeddedLaunch : true,
      },
      busy: busy || (enabled && (native.isChecking || native.isDownloading)),
      ready,
      dismissed,
      required,
      check,
      restart,
      dismiss: () => setDismissedId(pendingId),
      recheckRequired,
    }),
    [enabled, native.currentlyRunning, native.isChecking, native.isDownloading, busy, ready, dismissed, required, check, restart, pendingId, recheckRequired],
  );

  return <UpdatesContext.Provider value={value}>{children}</UpdatesContext.Provider>;
}

export function useAppUpdates() {
  const ctx = useContext(UpdatesContext);
  if (!ctx) throw new Error("useAppUpdates doit être utilisé dans <UpdatesProvider>.");
  return ctx;
}
