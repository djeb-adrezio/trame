/**
 * File d'attente hors ligne (réseau irrégulier à La Réunion).
 * Les émargements (QR, signature) et l'appel du formateur sont enregistrés
 * sur l'appareil, puis envoyés dès le retour du réseau avec `offline: true`
 * (le serveur les marque `synced_from_offline`). L'appel d'un même cours est
 * fusionné : une seule entrée par cours, la saisie la plus récente par apprenant.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";
import { addNetworkStateListener, getNetworkStateAsync } from "expo-network";
import { useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { api, ApiError, invalidate } from "./api";

const KEY = "trame.queue.v1";

export type QueuedAttendance =
  | { mode: "qr"; data: string; signedAt: string; offline: true }
  | { mode: "signature"; courseId: string; signature: string; signedAt: string; offline: true }
  | {
      mode: "appel";
      courseId: string;
      entries: { learnerId: string; status: "present" | "retard" | "absent" | "excuse"; recordedAt: string }[];
      close: boolean;
      offline: true;
    };

export type QueueItem = {
  id: string;
  kind: "attendance";
  label: string;
  body: QueuedAttendance;
  createdAt: string;
  attempts: number;
  lastError?: string;
};

type State = { items: QueueItem[]; failed: QueueItem[]; syncing: boolean; progress: number; lastSyncAt: number | null; online: boolean };

let state: State = { items: [], failed: [], syncing: false, progress: 0, lastSyncAt: null, online: true };
const subs = new Set<() => void>();
let loaded = false;

function emit(next: Partial<State>) {
  state = { ...state, ...next };
  subs.forEach((s) => s());
}

async function persist() {
  await AsyncStorage.setItem(KEY, JSON.stringify({ items: state.items, failed: state.failed.slice(-20), lastSyncAt: state.lastSyncAt }));
}

async function load() {
  if (loaded) return;
  loaded = true;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<State>;
      emit({ items: saved.items ?? [], failed: saved.failed ?? [], lastSyncAt: saved.lastSyncAt ?? null });
    }
  } catch {
    /* file illisible : on repart de zéro */
  }
}

function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Ajoute un envoi à la file (avec fusion des appels d'un même cours). */
export async function enqueue(body: QueuedAttendance, label: string) {
  await load();
  let items = [...state.items];
  if (body.mode === "appel") {
    const i = items.findIndex((x) => x.body.mode === "appel" && x.body.courseId === body.courseId);
    if (i >= 0) {
      const prev = items[i]!.body as Extract<QueuedAttendance, { mode: "appel" }>;
      const byLearner = new Map(prev.entries.map((e) => [e.learnerId, e]));
      for (const e of body.entries) byLearner.set(e.learnerId, e);
      items[i] = { ...items[i]!, label, body: { ...body, entries: [...byLearner.values()], close: prev.close || body.close } };
    } else items.push({ id: uid(), kind: "attendance", label, body, createdAt: new Date().toISOString(), attempts: 0 });
  } else {
    items = items.filter((x) => JSON.stringify(x.body) !== JSON.stringify(body));
    items.push({ id: uid(), kind: "attendance", label, body, createdAt: new Date().toISOString(), attempts: 0 });
  }
  emit({ items });
  await persist();
}

/** Envoie la file. S'arrête à la première erreur réseau ; écarte les envois refusés par le serveur. */
export async function flush(): Promise<{ sent: number; failed: number }> {
  await load();
  if (state.syncing || !state.items.length) return { sent: 0, failed: 0 };
  emit({ syncing: true, progress: 0 });
  let sent = 0;
  let failed = 0;
  const total = state.items.length;
  try {
    for (const item of [...state.items]) {
      try {
        await api("/attendance", { body: item.body });
        sent++;
        emit({ items: state.items.filter((x) => x.id !== item.id), progress: (sent + failed) / total });
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError(500, "Erreur inattendue.");
        if (err.offline || err.status === 401 || err.status === 429 || err.status >= 500) {
          emit({ items: state.items.map((x) => (x.id === item.id ? { ...x, attempts: x.attempts + 1, lastError: err.message } : x)) });
          break;
        }
        failed++;
        emit({
          items: state.items.filter((x) => x.id !== item.id),
          failed: [...state.failed, { ...item, attempts: item.attempts + 1, lastError: err.message }],
          progress: (sent + failed) / total,
        });
      }
    }
  } finally {
    emit({ syncing: false, lastSyncAt: sent ? Date.now() : state.lastSyncAt });
    await persist();
    if (sent) {
      invalidate("/attendance");
      invalidate("/planning");
    }
  }
  return { sent, failed };
}

export async function clearFailed() {
  emit({ failed: [] });
  await persist();
}

export async function clearQueue() {
  emit({ items: [], failed: [] });
  await AsyncStorage.removeItem(KEY);
}

/** Démarre la surveillance du réseau : synchronisation au retour de la connexion et au retour dans l'app. */
export function startOfflineSync() {
  void load().then(async () => {
    const s = await getNetworkStateAsync().catch(() => null);
    const online = !!s?.isConnected && s?.isInternetReachable !== false;
    emit({ online });
    if (online) void flush();
  });
  const net = addNetworkStateListener((s) => {
    const online = !!s.isConnected && s.isInternetReachable !== false;
    const wasOffline = !state.online;
    emit({ online });
    if (online && wasOffline) void flush();
  });
  const app = AppState.addEventListener("change", (s) => {
    if (s === "active" && state.online) void flush();
  });
  return () => {
    net.remove();
    app.remove();
  };
}

export function useQueue(): State {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      void load();
      return () => subs.delete(cb);
    },
    () => state,
  );
}

export function isOnline() {
  return state.online;
}
