/**
 * Accès typé aux commandes Rust et aux événements.
 * Hors de Tauri (aperçu Vite dans un navigateur), les appels échouent proprement.
 */
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { ApiError, OfflineData, PackSummary, Snapshot, SyncReport, UpdateInfo } from "./types";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
/** Aperçu dans un navigateur en développement : processus Rust simulé (voir mock.ts). */
const preview = !inTauri && import.meta.env.DEV;

function asApiError(e: unknown): ApiError {
  if (e && typeof e === "object" && "message" in e && "code" in e) return e as ApiError;
  if (typeof e === "string") return { status: 0, code: "interne", message: e };
  return { status: 0, code: "interne", message: "Erreur inattendue de l'application." };
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (preview) {
    const { mockCall } = await import("./mock");
    try {
      return (await mockCall(cmd, args)) as T;
    } catch (e) {
      throw asApiError(e);
    }
  }
  if (!inTauri) throw { status: 0, code: "hors_tauri", message: "Cette fenêtre doit être ouverte dans l'application de bureau trame." } satisfies ApiError;
  try {
    return await invoke<T>(cmd, args);
  } catch (e) {
    throw asApiError(e);
  }
}

export const api = {
  getState: () => call<Snapshot>("get_state"),
  checkServer: (url: string) => call<string>("check_server", { url }),
  checkConnectivity: () => call<boolean>("check_connectivity"),
  activate: (args: { serverUrl: string; key: string; deviceName?: string; organization?: NewTenant }) =>
    call<Snapshot>("activate", { args }),
  login: (args: { serverUrl: string; email: string; password: string; organizationId?: string }) =>
    call<{ snapshot: Snapshot; handoff: string | null }>("login", { args }),
  openBackoffice: (path?: string) => call<void>("open_backoffice", { path: path ?? null }),
  showPanel: () => call<void>("show_panel"),
  webAction: (action: "reload" | "back" | "forward" | "search" | "focus") => call<void>("web_action", { action }),
  checkLicence: () => call<Snapshot>("check_licence"),
  refreshPack: () => call<PackSummary>("refresh_pack"),
  getOfflineData: () => call<OfflineData>("get_offline_data"),
  markAttendance: (args: { clientId: string; courseId: string; learnerId: string; status: string; signedAt: string; justification?: string | null }) =>
    call<Snapshot>("mark_attendance", { args }),
  syncNow: () => call<SyncReport>("sync_now"),
  clearRejected: () => call<Snapshot>("clear_rejected"),
  resetDevice: (discardPending: boolean) => call<Snapshot>("reset_device", { discardPending }),
  openExternal: (url: string) => call<void>("open_external", { url }),
  hideToTray: () => call<void>("hide_to_tray"),
  quit: () => call<void>("quit_app"),
  checkUpdate: () => call<UpdateInfo>("check_update"),
  /** `force` : installer malgré des émargements hors ligne non synchronisés */
  installUpdate: (force = false) => call<void>("install_update", { force }),
  setAutoUpdate: (enabled: boolean) => call<Snapshot>("set_auto_update", { enabled }),
  /** Hauteur du bandeau sous la barre de titre (mode « barre ») : le back-office descend d'autant. */
  setBanner: (height: number) => call<void>("set_banner", { height: Math.max(0, Math.round(height)) }),
};

export type NewTenant = { name: string; type: "cfa" | "of" | "cfa_of"; city?: string; adminName: string; adminEmail: string };

export function onState(cb: (s: Snapshot) => void): Promise<UnlistenFn> {
  if (preview) return import("./mock").then((m) => m.mockListen("trame://state", (p) => cb(p as Snapshot)));
  if (!inTauri) return Promise.resolve(() => {});
  return listen<Snapshot>("trame://state", (e) => cb(e.payload));
}

export function onAction(cb: (name: string) => void): Promise<UnlistenFn> {
  if (preview) return import("./mock").then((m) => m.mockListen("trame://action", (p) => cb((p as { name: string }).name)));
  if (!inTauri) return Promise.resolve(() => {});
  return listen<{ name: string }>("trame://action", (e) => cb(e.payload.name));
}

export function onUpdate(cb: (u: UpdateInfo) => void): Promise<UnlistenFn> {
  if (preview) return import("./mock").then((m) => m.mockListen("trame://update", (p) => cb(p as UpdateInfo)));
  if (!inTauri) return Promise.resolve(() => {});
  return listen<UpdateInfo>("trame://update", (e) => cb(e.payload));
}

export function onWebLoad(cb: (p: { url: string; loading: boolean }) => void): Promise<UnlistenFn> {
  if (!inTauri) return Promise.resolve(() => {});
  return listen<{ url: string; loading: boolean }>("trame://web-load", (e) => cb(e.payload));
}

export const win = {
  minimize: () => (inTauri ? getCurrentWindow().minimize() : Promise.resolve()),
  toggleMaximize: () => (inTauri ? getCurrentWindow().toggleMaximize() : Promise.resolve()),
  isMaximized: () => (inTauri ? getCurrentWindow().isMaximized() : Promise.resolve(false)),
  isFullscreen: () => (inTauri ? getCurrentWindow().isFullscreen() : Promise.resolve(false)),
  onResized: (cb: () => void) => (inTauri ? getCurrentWindow().onResized(cb) : Promise.resolve(() => {})),
  setFullscreen: async () => {
    if (!inTauri) return;
    const w = getCurrentWindow();
    await w.setFullscreen(!(await w.isFullscreen()));
  },
};

/** Identifiant local d'un émargement (rend la synchronisation rejouable sans doublon). */
export function newClientId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 12)}`;
}
