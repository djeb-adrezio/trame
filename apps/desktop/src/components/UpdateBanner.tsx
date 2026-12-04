/**
 * Bandeau « La version X est disponible » (verre dépoli, arrivée à ressort).
 *
 * - `bar`   : sous la barre de titre, quand le back-office est affiché. La coquille ne fait alors que
 *             44 px de haut : le bandeau annonce sa hauteur (`onHeight`) et Rust agrandit la coquille
 *             d'autant, le back-office descend (voir `set_banner`).
 * - `float` : carte flottante en haut de l'écran sur les écrans plein cadre (hors ligne, blocage…).
 */
import { Button, Progress, Spinner, cn } from "@trame/ui";
import { AlertTriangle, ChevronDown, Download, RotateCw, Sparkles } from "lucide-react";
import { useLayoutEffect, useRef, useState } from "react";
import type { Updater } from "../lib/useUpdater";
import { megaOctets, percent } from "../lib/useUpdater";

type Props = {
  u: Updater;
  variant: "bar" | "float";
  online: boolean;
  pending: number;
  onHeight?: (h: number) => void;
};

export function UpdateBanner({ u, variant, online, pending, onHeight }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [notesOpen, setNotesOpen] = useState(variant === "float");

  useLayoutEffect(() => {
    if (!onHeight || !ref.current) return;
    const el = ref.current;
    const report = () => onHeight(el.getBoundingClientRect().height);
    report();
    const ro = new ResizeObserver(report);
    ro.observe(el);
    return () => { ro.disconnect(); onHeight(0); };
  }, [onHeight]);

  const up = u.update;
  if (!up) return null;
  const v = up.version ?? "";
  const busy = up.phase === "downloading" || up.phase === "installing";
  const autoReady = up.phase === "ready" && up.autoInstall;

  let icon = <Sparkles className="i i-sm" aria-hidden />;
  let title = `La version ${v} est disponible`;
  let sub: string | null = up.canInstall ? null : "Compilation de développement : l'installation est désactivée.";
  if (up.phase === "downloading") {
    icon = <Download className="i i-sm" aria-hidden />;
    title = `Téléchargement de la version ${v}…`;
    sub = up.total ? `${percent(up)} % · ${megaOctets(up.downloaded)} sur ${megaOctets(up.total)}` : megaOctets(up.downloaded);
  } else if (up.phase === "installing") {
    icon = <Spinner size={14} />;
    title = `Installation de la version ${v}…`;
    sub = "trame va redémarrer dans un instant.";
  } else if (autoReady) {
    title = `La version ${v} est prête`;
    sub = "Elle s'installera à la fermeture de trame ou au prochain démarrage.";
  }
  if (u.confirm) {
    icon = <AlertTriangle className="i i-sm" aria-hidden />;
    title = u.confirm;
    sub = online
      ? "Synchronisez d'abord : les saisies sont conservées sur ce poste, mais mieux vaut les envoyer avant le redémarrage."
      : "Hors ligne : les saisies restent enregistrées sur ce poste et partiront après le redémarrage, dès le retour du réseau.";
  }

  const actions = u.confirm ? (
    <>
      <Button size="sm" variant="ghost" onClick={u.cancelConfirm} disabled={u.syncing}>Annuler</Button>
      <Button size="sm" onClick={() => void u.install(true)} disabled={u.syncing}>Installer quand même</Button>
      <Button size="sm" variant="primary" loading={u.syncing} disabled={!online} title={online ? undefined : "Hors ligne"} onClick={() => void u.syncThenInstall()}>
        Synchroniser puis installer
      </Button>
    </>
  ) : busy ? null : (
    <>
      <Button size="sm" variant="ghost" onClick={u.dismiss}>Plus tard</Button>
      <Button
        size="sm"
        variant="primary"
        icon={u.error ? RotateCw : undefined}
        disabled={!up.canInstall}
        onClick={() => void u.install(false)}
        title={pending > 0 ? `${pending} émargement${pending > 1 ? "s" : ""} en attente de synchronisation` : undefined}
      >
        {u.error ? "Réessayer" : "Installer et redémarrer"}
      </Button>
    </>
  );

  const notes = up.notes && !u.confirm && !busy ? (
    variant === "bar" ? (
      <button type="button" className="btn btn-ghost btn-sm upd-notes-btn" aria-expanded={notesOpen} onClick={() => setNotesOpen((o) => !o)}>
        Notes de version
        <ChevronDown className="i i-sm" aria-hidden style={{ transform: notesOpen ? "rotate(180deg)" : undefined, transition: "transform var(--t) var(--ease-ios)" }} />
      </button>
    ) : null
  ) : null;

  const body = (
    <div ref={ref} className={cn("upd", `upd-${variant}`, u.confirm && "upd-warn")} role="status" aria-live="polite">
      <div className="upd-row">
        <span className={cn("upd-ic", u.confirm ? "ic-rouge" : "ic-roi")}>{icon}</span>
        <div className="col g2 grow" style={{ minWidth: 0 }}>
          <span className="strong upd-title">{title}</span>
          {sub && <span className="small muted">{sub}</span>}
        </div>
        {notes}
        {actions && <div className="row g6 upd-actions">{actions}</div>}
      </div>
      {up.phase === "downloading" && <Progress value={percent(up)} tone="roi" />}
      {u.error && !busy && <div className="small c-rouge selectable">{u.error}</div>}
      {up.notes && notesOpen && !u.confirm && !busy && (
        <pre className="upd-notes selectable">{up.notes}</pre>
      )}
    </div>
  );

  return variant === "float" ? <div className="upd-float-wrap">{body}</div> : body;
}
