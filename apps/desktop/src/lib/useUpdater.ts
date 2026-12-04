/**
 * État des mises à jour partagé par le bandeau et les paramètres.
 * Le processus Rust fait tout le travail (recherche, téléchargement, vérification de la signature,
 * installation) ; la coquille affiche l'état et relaie les choix de l'utilisateur.
 */
import { useCallback, useEffect, useState } from "react";
import { api, onUpdate } from "./tauri";
import type { ApiError, Snapshot, UpdateInfo } from "./types";

const SHOWN: UpdateInfo["phase"][] = ["available", "downloading", "ready", "installing"];

export type Updater = ReturnType<typeof useUpdater>;

export function useUpdater(snap: Snapshot | null) {
  const [update, setUpdate] = useState<UpdateInfo | null>(snap?.update ?? null);
  /** Version masquée par « Plus tard » (jusqu'au prochain démarrage ou à une recherche manuelle). */
  const [dismissed, setDismissed] = useState<string | null>(null);
  /** Émargements hors ligne non synchronisés : message du refus, en attente d'un choix. */
  const [confirm, setConfirm] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [checking, setChecking] = useState(false);

  const snapUpdate = snap?.update;
  useEffect(() => {
    if (snapUpdate) setUpdate(snapUpdate);
  }, [snapUpdate]);
  useEffect(() => {
    const p = onUpdate(setUpdate);
    return () => { p.then((off) => off()); };
  }, []);

  const install = useCallback(async (force = false) => {
    setError(null);
    try {
      await api.installUpdate(force);
      setConfirm(null);
    } catch (e) {
      const err = e as ApiError;
      if (err.code === "emargements_en_attente") setConfirm(err.message);
      else { setConfirm(null); setError(err.message); }
    }
  }, []);

  /** « Synchroniser puis installer » : envoie les émargements, puis installe s'il n'en reste plus. */
  const syncThenInstall = useCallback(async () => {
    setSyncing(true);
    setError(null);
    try {
      const r = await api.syncNow();
      if (r.pending > 0) {
        setError(`${r.message} Il reste ${r.pending} émargement${r.pending > 1 ? "s" : ""} en attente.`);
        return;
      }
      setConfirm(null);
      await install(false);
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setSyncing(false);
    }
  }, [install]);

  /** Recherche manuelle : réaffiche le bandeau même après « Plus tard ». */
  const check = useCallback(async () => {
    setChecking(true);
    setError(null);
    try {
      const u = await api.checkUpdate();
      setUpdate(u);
      setDismissed(null);
      return u;
    } finally {
      setChecking(false);
    }
  }, []);

  const setAuto = useCallback(async (enabled: boolean) => {
    const s = await api.setAutoUpdate(enabled);
    setUpdate(s.update);
  }, []);

  const dismiss = useCallback(() => {
    if (update?.version) setDismissed(update.version);
    setConfirm(null);
    setError(null);
  }, [update?.version]);

  const reveal = useCallback(() => setDismissed(null), []);

  const active = !!update && SHOWN.includes(update.phase);
  const hidden = !!update && dismissed === update.version && (update.phase === "available" || update.phase === "ready") && !confirm;

  return {
    update,
    /** le bandeau doit être affiché */
    visible: active && !hidden,
    confirm,
    cancelConfirm: () => setConfirm(null),
    error,
    syncing,
    checking: checking || update?.phase === "checking",
    install,
    syncThenInstall,
    check,
    setAuto,
    dismiss,
    reveal,
  };
}

/** 9 830 400 → « 9,4 Mo » */
export function megaOctets(n: number): string {
  return `${(n / 1_048_576).toLocaleString("fr-FR", { maximumFractionDigits: 1, minimumFractionDigits: 1 })} Mo`;
}

export function percent(u: UpdateInfo): number {
  return u.total ? Math.min(100, Math.round((u.downloaded / u.total) * 100)) : 0;
}
