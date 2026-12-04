/**
 * Barre de titre personnalisée (maquettes/desktop/project/TitleBar.dc.html).
 * Windows : fenêtre sans décorations natives, boutons réduire / agrandir / fermer dessinés à droite.
 * macOS : barre native transparente, les trois boutons ronds du système restent en haut à gauche
 * (la barre leur laisse la place). Partout : glisser la fenêtre par les zones `data-tauri-drag-region`,
 * double-clic pour agrandir.
 */
import { depuis, initiales } from "@trame/core";
import { LogoMark, cn } from "@trame/ui";
import { ArrowLeft, Bell, ChevronDown, Copy, Globe, Minus, RotateCw, Search, Square, X, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { isMac, kbd, trayPlace } from "../lib/platform";
import { win } from "../lib/tauri";
import type { Snapshot } from "../lib/types";

export type View = "web" | "offline" | "settings";

type Props = {
  snap: Snapshot | null;
  /** barre réduite à la marque et aux boutons de fenêtre (premier lancement, blocage) */
  minimal?: boolean;
  view?: View;
  webLoading?: boolean;
  onHome?: () => void;
  onSwitchSpace?: () => void;
  onSearch?: () => void;
  onBoost?: () => void;
  onNotifications?: () => void;
  onOffline?: () => void;
  onSettings?: () => void;
  onBack?: () => void;
  onReload?: () => void;
  /** catalogue public de l'espace (/c/<slug>) */
  onCatalogue?: () => void;
  onClose: () => void;
};

export function TitleBar(p: Props) {
  const [maximized, setMaximized] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [, tick] = useState(0);

  useEffect(() => {
    let off: (() => void) | undefined;
    const refresh = () => {
      win.isMaximized().then(setMaximized).catch(() => {});
      if (isMac) win.isFullscreen().then(setFullscreen).catch(() => {});
    };
    refresh();
    win.onResized(refresh).then((u) => { off = u; });
    const t = window.setInterval(() => tick((n) => n + 1), 15_000);
    return () => { off?.(); window.clearInterval(t); };
  }, []);

  const s = p.snap;
  const orgName = s?.webSession?.orgName ?? s?.org?.name ?? null;
  const userName = s?.webSession?.userName ?? null;
  const unread = Number(s?.webSession?.unreadNotifications ?? 0);
  const offline = !!s && s.onlineKnown && !s.online;
  const lastSync = s?.lastSyncMs ?? s?.lastCheckOkMs ?? null;

  return (
    <header className={cn("titlebar t-root", isMac && "titlebar-mac", isMac && fullscreen && "is-fullscreen")} data-tauri-drag-region>
      {p.minimal || !p.onHome ? (
        <span className="logo" style={{ gap: 8 }} data-tauri-drag-region>
          <LogoMark size={22} />
          <span className="logo-word" style={{ fontSize: 16 }}>trame</span>
        </span>
      ) : (
        <button
          type="button"
          className="logo"
          style={{ gap: 8, background: "none", border: 0, padding: 0 }}
          aria-label="trame — tableau de bord"
          title={`Tableau de bord (${kbd("Ctrl+Maj+D")})`}
          onClick={p.onHome}
        >
          <LogoMark size={22} />
          <span className="logo-word" style={{ fontSize: 16 }}>trame</span>
        </button>
      )}

      {!p.minimal && (
        <>
          <span className="vr" style={{ height: 20, alignSelf: "center" }} />
          {orgName && (
            <button type="button" className="btn btn-ghost btn-sm" style={{ gap: 8 }} onClick={p.onSwitchSpace} title="Changer d'espace">
              <span className="avatar avatar-sq" style={{ width: 20, height: 20, fontSize: 9, borderRadius: 6 }}>{initiales(orgName)}</span>
              <span className="strong truncate" style={{ maxWidth: 220 }}>{orgName}</span>
              <ChevronDown className="i i-sm" aria-hidden />
            </button>
          )}
          {p.view === "web" && (
            <div className="row g2" style={{ alignSelf: "center" }}>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Page précédente (${isMac ? "⌘[" : "Alt+←"})`} title={`Page précédente (${isMac ? "⌘[" : "Alt+←"})`} onClick={p.onBack}>
                <ArrowLeft className="i i-sm" aria-hidden />
              </button>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Recharger la page (${isMac ? "⌘R" : "F5"})`} title={`Recharger la page (${isMac ? "⌘R" : "F5"})`} onClick={p.onReload}>
                <RotateCw className="i i-sm" aria-hidden />
              </button>
              {p.onCatalogue && (
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Catalogue public du centre" title="Catalogue public du centre" onClick={p.onCatalogue}>
                  <Globe className="i i-sm" aria-hidden />
                </button>
              )}
            </div>
          )}

          <div className="drag" data-tauri-drag-region />
          <button type="button" className="btn btn-sm tb-search" onClick={p.onSearch} aria-label={`Rechercher un apprenant, une session, une action (${kbd("Ctrl+K")})`}>
            <Search className="i i-sm" aria-hidden />
            <span className="grow truncate" style={{ textAlign: "left" }}>Rechercher un apprenant, une session, une action…</span>
            <span className="kbd">{kbd("Ctrl K")}</span>
          </button>
          <div className="drag" data-tauri-drag-region />

          {s && (offline ? (
            <button type="button" className="badge badge-rouge" style={{ border: "1px solid var(--rouge-line)" }} onClick={p.onOffline} title={`Ouvrir l'émargement hors ligne (${kbd("Ctrl+Maj+E")})`}>
              <span className="dot dot-rouge" />Hors ligne · {s.pending} action{s.pending > 1 ? "s" : ""} en attente
            </button>
          ) : s.pending > 0 ? (
            <button type="button" className="badge badge-roi" onClick={p.onOffline} title="Émargements en attente de synchronisation">
              <span className="dot dot-roi" />{s.pending} en attente de synchronisation
            </button>
          ) : (
            <button
              type="button"
              className="badge badge-outline"
              onClick={p.onOffline}
              title={lastSync ? `Dernière synchronisation ${depuis(new Date(lastSync))}` : "Synchronisé avec le serveur"}
            >
              <span className="dot dot-emeraude" />Synchronisé
            </button>
          ))}

          <button type="button" className="btn btn-sm btn-soft-mauve" aria-label="Ouvrir Boost IA" onClick={p.onBoost}>
            <Zap className="i i-sm" aria-hidden />Boost
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon btn-sm"
            aria-label={unread ? `Notifications, ${unread} non lue${unread > 1 ? "s" : ""}` : "Notifications"}
            style={{ position: "relative" }}
            onClick={p.onNotifications}
          >
            <Bell className="i" aria-hidden />
            {unread > 0 && <span style={{ position: "absolute", top: 5, right: 6, width: 7, height: 7, borderRadius: "50%", background: "var(--rouge)" }} />}
          </button>
          <button
            type="button"
            className={cn("avatar", userName ? "avatar-ink" : "")}
            style={{ width: 26, height: 26, fontSize: 10, border: 0, padding: 0 }}
            title={userName ? `${userName} — paramètres du poste (${kbd("Ctrl+,")})` : `Paramètres du poste (${kbd("Ctrl+,")})`}
            aria-label="Paramètres du poste"
            onClick={p.onSettings}
          >
            {userName ? (s?.webSession?.initials ?? initiales(userName)) : <span aria-hidden>•••</span>}
          </button>
        </>
      )}
      {p.minimal && <div className="drag" data-tauri-drag-region />}

      {!isMac && (
      <div className="win-ctl" style={{ marginLeft: 4 }}>
        <button type="button" aria-label="Réduire" title="Réduire" onClick={() => win.minimize()}>
          <Minus className="i i-sm" aria-hidden />
        </button>
        <button type="button" aria-label={maximized ? "Restaurer" : "Agrandir"} title={maximized ? "Restaurer" : "Agrandir"} onClick={() => win.toggleMaximize()}>
          {maximized ? <Copy className="i i-sm" aria-hidden style={{ transform: "scaleX(-1)" }} /> : <Square className="i i-sm" aria-hidden />}
        </button>
        <button type="button" className="close" aria-label="Fermer" title={`Fermer (trame reste dans ${trayPlace})`} onClick={p.onClose}>
          <X className="i i-sm" aria-hidden />
        </button>
      </div>
      )}
      {p.webLoading && p.view === "web" && <span className="tb-progress" aria-hidden />}
    </header>
  );
}
