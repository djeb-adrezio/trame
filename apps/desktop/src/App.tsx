/**
 * Coquille de l'application de bureau.
 *
 * Écrans : premier lancement (serveur + licence) → back-office distant (la coquille se réduit
 * à la barre de titre de 44 px) ⇄ émargement hors ligne / paramètres (plein cadre) ;
 * écran bloquant si la licence du poste n'est plus valide. Une mise à jour disponible s'annonce par un
 * bandeau sous la barre de titre (back-office) ou une carte flottante (écrans plein cadre).
 */
import { LogoMark, Spinner } from "@trame/ui";
import { useCallback, useEffect, useRef, useState } from "react";
import { TitleBar, type View } from "./components/TitleBar";
import { useToast } from "./components/Toasts";
import { UpdateBanner } from "./components/UpdateBanner";
import { useUpdater } from "./lib/useUpdater";
import { api, onAction, onState, onWebLoad, win } from "./lib/tauri";
import { cmdKey, isMac } from "./lib/platform";
import type { ApiError, Snapshot } from "./lib/types";
import { Blocked } from "./screens/Blocked";
import { Offline } from "./screens/Offline";
import { Settings } from "./screens/Settings";
import { Setup } from "./screens/Setup";

type Mode = "loading" | "setup" | "blocked" | View;

const STAFF = ["owner", "direction", "pedagogie", "relations_entreprises", "scolarite", "qualite", "handicap"];

export function App() {
  const toast = useToast();
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [view, setView] = useState<View>("web");
  const [started, setStarted] = useState(false);
  const [reactivating, setReactivating] = useState(false);
  const [webLoading, setWebLoading] = useState(false);
  const [fatal, setFatal] = useState<string | null>(null);
  /** Première ouverture après connexion : lien à usage unique qui ouvre le back-office déjà connecté. */
  const firstPath = useRef<string | null>(null);
  const upd = useUpdater(snap);
  const [bannerH, setBannerH] = useState(0);

  /* État initial + abonnements aux événements Rust */
  useEffect(() => {
    api.getState().then(setSnap).catch((e: ApiError) => setFatal(e.message));
    const subs = [onState(setSnap), onWebLoad((p) => setWebLoading(p.loading))];
    return () => { subs.forEach((p) => p.then((off) => off())); };
  }, []);

  const activated = !!snap?.activated;
  const licenceOk = snap?.licenceStatus === "actif";

  /* Au démarrage : back-office si le serveur répond, sinon directement l'émargement hors ligne */
  useEffect(() => {
    if (!activated || !licenceOk || started) return;
    let cancelled = false;
    api.checkConnectivity()
      .then((online) => { if (!cancelled) { setView(online ? "web" : "offline"); setStarted(true); } })
      .catch(() => { if (!cancelled) { setView("offline"); setStarted(true); } });
    return () => { cancelled = true; };
  }, [activated, licenceOk, started]);

  const mode: Mode = !snap
    ? "loading"
    : !snap.activated || reactivating
      ? "setup"
      : !licenceOk
        ? "blocked"
        : !started
          ? "loading"
          : view;

  /* Disposition des webviews : barre seule pour le back-office, plein cadre sinon */
  useEffect(() => {
    if (mode === "web") {
      const path = firstPath.current ?? undefined;
      firstPath.current = null;
      api.openBackoffice(path).catch((e: ApiError) => {
        toast({ tone: "error", title: "Back-office indisponible", body: e.message });
        setView("offline");
      });
    } else if (mode !== "loading") {
      api.showPanel().catch(() => {});
    }
  }, [mode, toast]);

  const basePath = snap?.webSession?.role && !STAFF.includes(snap.webSession.role)
    ? snap.webSession.role === "formateur" ? "/portail/formateur" : "/app"
    : "/app";

  const go = useCallback(async (path?: string) => {
    setView("web");
    try {
      await api.openBackoffice(path);
    } catch (e) {
      toast({ tone: "error", title: "Back-office indisponible", body: (e as ApiError).message });
    }
  }, [toast]);

  const search = useCallback(async () => {
    if (view !== "web") {
      await go();
      window.setTimeout(() => api.webAction("search").catch(() => {}), 400);
    } else {
      await api.webAction("search").catch(() => {});
    }
  }, [go, view]);

  const sync = useCallback(async () => {
    try {
      const r = await api.syncNow();
      if (mode !== "web") toast({ tone: r.rejected ? "error" : "success", title: "Synchronisation", body: r.message });
    } catch (e) {
      if (mode !== "web") toast({ tone: "error", title: "Synchronisation impossible", body: (e as ApiError).message });
    }
  }, [mode, toast]);

  const checkLicence = useCallback(async () => {
    try {
      const s = await api.checkLicence();
      if (s.licenceStatus === "actif" && mode !== "web") toast({ tone: "success", title: "Licence vérifiée : poste actif." });
    } catch (e) {
      if (mode !== "web") toast({ tone: "error", title: "Vérification impossible", body: (e as ApiError).message });
    }
  }, [mode, toast]);

  /* Actions venues du menu de la zone de notification ou des raccourcis du back-office */
  const handleAction = useCallback((name: string) => {
    // Menu de l'icône « Rechercher des mises à jour… » : Rust a fait la recherche, on réaffiche le bandeau.
    if (name === "updates") { upd.reveal(); return; }
    if (mode === "setup" || mode === "blocked" || mode === "loading") {
      if (name === "licence") void checkLicence();
      return;
    }
    switch (name) {
      case "offline": setView("offline"); break;
      case "settings": setView("settings"); break;
      case "sync": void sync(); break;
      case "licence": void checkLicence(); break;
      case "home": void go(basePath); break;
      case "catalogue": if (snap?.org?.slug) void go(`/c/${snap.org.slug}`); break;
      case "planning": void go(basePath === "/app" ? "/app/planning" : `${basePath}/planning`); break;
      case "emargement": void go(basePath === "/app" ? "/app/emargement" : basePath); break;
      default: break;
    }
  }, [mode, sync, checkLicence, go, basePath, snap?.org?.slug, upd]);

  const actionRef = useRef(handleAction);
  actionRef.current = handleAction;
  useEffect(() => {
    const p = onAction((n) => actionRef.current(n));
    return () => { p.then((off) => off()); };
  }, []);

  /* Raccourcis quand le focus est dans la coquille (dans le back-office, un script injecté les relaie) */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const cmd = cmdKey(e);
      if (cmd && !e.shiftKey && !e.altKey && k === "k") { e.preventDefault(); if (mode !== "setup" && mode !== "blocked") void search(); }
      else if (cmd && e.shiftKey && k === "e") { e.preventDefault(); actionRef.current("offline"); }
      else if (cmd && e.shiftKey && k === "s") { e.preventDefault(); actionRef.current("sync"); }
      else if (cmd && e.shiftKey && k === "d") { e.preventDefault(); actionRef.current("home"); }
      else if (cmd && !e.shiftKey && k === ",") { e.preventDefault(); actionRef.current("settings"); }
      else if (!isMac && e.key === "F11") { e.preventDefault(); void win.setFullscreen(); }
      else if (mode === "web" && (e.key === "F5" || (cmd && !e.shiftKey && k === "r"))) { e.preventDefault(); void api.webAction("reload"); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, search]);

  /* Bandeau de mise à jour sous la barre de titre : la coquille s'agrandit, le back-office descend */
  const barBanner = mode === "web" && upd.visible;
  useEffect(() => {
    api.setBanner(barBanner ? bannerH : 0).catch(() => {});
  }, [barBanner, bannerH]);

  if (fatal) {
    return (
      <div className="t-root h-full">
        <TitleBar snap={null} minimal onClose={() => api.quit()} />
        <div className="screen"><div className="center-card"><div className="alert alert-rouge">{fatal}</div></div></div>
      </div>
    );
  }

  const full = mode !== "web";
  return (
    <div className="t-root" style={{ height: "100%", background: full ? "var(--bg-2)" : "var(--bg)" }}>
      <TitleBar
        snap={snap}
        minimal={mode === "setup" || mode === "blocked" || mode === "loading"}
        view={mode === "web" || mode === "offline" || mode === "settings" ? mode : undefined}
        webLoading={webLoading}
        onHome={() => void go(basePath)}
        onSwitchSpace={() => void go("/espaces")}
        onSearch={() => void search()}
        onBoost={() => void go(basePath === "/app" ? "/app/boost" : basePath)}
        onNotifications={() => void go(basePath === "/app" ? "/app/messagerie" : basePath)}
        onOffline={() => setView("offline")}
        onSettings={() => setView("settings")}
        onBack={() => void api.webAction("back")}
        onReload={() => void api.webAction("reload")}
        onCatalogue={snap?.org?.slug ? () => void go(`/c/${snap.org!.slug}`) : undefined}
        onClose={() => void api.hideToTray()}
      />
      {barBanner && snap && (
        <UpdateBanner u={upd} variant="bar" online={!(snap.onlineKnown && !snap.online)} pending={snap.pending} onHeight={setBannerH} />
      )}
      {upd.visible && snap && mode !== "web" && mode !== "settings" && mode !== "loading" && (
        <UpdateBanner u={upd} variant="float" online={!(snap.onlineKnown && !snap.online)} pending={snap.pending} />
      )}
      {mode === "loading" && (
        <div className="screen row center" style={{ flexDirection: "column", gap: 16 }} aria-busy="true">
          <LogoMark size={44} />
          <span className="row g8 small muted"><Spinner />Ouverture de trame…</span>
        </div>
      )}
      {mode === "setup" && snap && (
        <Setup
          snap={snap}
          reactivate={reactivating || (snap.activated && !licenceOk)}
          onCancel={reactivating ? () => setReactivating(false) : undefined}
          onDone={(s, handoff) => {
            firstPath.current = handoff ?? null;
            setSnap(s); setReactivating(false); setView("web"); setStarted(true);
            if (handoff && s.org) toast({ tone: "success", title: "Poste activé", body: `Ce poste est rattaché à l'espace « ${s.org.name} ».` });
          }}
        />
      )}
      {mode === "blocked" && snap && <Blocked snap={snap} onNewKey={() => setReactivating(true)} />}
      {mode === "offline" && snap && <Offline snap={snap} onBackToWeb={() => void go()} />}
      {mode === "settings" && snap && (
        <Settings
          snap={snap}
          upd={upd}
          onBackToWeb={() => void go()}
          onOffline={() => setView("offline")}
          onReset={() => { setStarted(false); setView("web"); }}
        />
      )}
    </div>
  );
}
