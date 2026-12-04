/** Paramètres du poste : serveur, licence, appareil, synchronisation, mises à jour, raccourcis. */
import { dateCourte, dateHeure, depuis } from "@trame/core";
import { Alert, Button, Card, CardHeader, Progress, cn } from "@trame/ui";
import { ArrowRight, Download, Info, KeyRound, Keyboard, LogOut, Monitor, RefreshCw, ShieldCheck, Sparkles, UploadCloud } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useToast } from "../components/Toasts";
import { isMac } from "../lib/platform";
import { api } from "../lib/tauri";
import type { ApiError, Snapshot } from "../lib/types";
import { megaOctets, percent, type Updater } from "../lib/useUpdater";

const SHORTCUTS: [string, string][] = isMac
  ? [
      ["⌘ K", "Rechercher dans le back-office"],
      ["⌘ ⇧ E", "Émargement hors ligne"],
      ["⌘ ⇧ S", "Synchroniser maintenant"],
      ["⌘ ⇧ D", "Tableau de bord"],
      ["⌘ ,", "Paramètres du poste"],
      ["⌘ R", "Recharger la page"],
      ["⌘ [ · ⌘ ]", "Page précédente / suivante"],
      ["⌘ + · ⌘ − · ⌘ 0", "Zoom du back-office"],
      ["⌃ ⌘ F", "Plein écran"],
      ["⌘ W", "Fermer la fenêtre (trame reste dans la barre des menus)"],
    ]
  : [
      ["Ctrl K", "Rechercher dans le back-office"],
      ["Ctrl Maj E", "Émargement hors ligne"],
      ["Ctrl Maj S", "Synchroniser maintenant"],
      ["Ctrl Maj D", "Tableau de bord"],
      ["Ctrl ,", "Paramètres du poste"],
      ["F5 · Ctrl R", "Recharger la page"],
      ["Alt ← · Alt →", "Page précédente / suivante"],
      ["Ctrl + · Ctrl − · Ctrl 0", "Zoom du back-office"],
      ["F11", "Plein écran"],
    ];

const STATUS_LABEL: Record<string, string> = {
  actif: "Actif",
  revoque: "Révoqué",
  suspendu: "Suspendu",
  expire: "Expiré",
  verification_requise: "Vérification requise",
  inactif: "Non activé",
};

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="set-row">
      <span className="small muted">{label}</span>
      <span className="small strong selectable text-right">{children}</span>
    </div>
  );
}

export function Settings({ snap, upd, onBackToWeb, onOffline, onReset }: {
  snap: Snapshot;
  upd: Updater;
  onBackToWeb: () => void;
  onOffline: () => void;
  onReset: () => void;
}) {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  async function run(name: string, fn: () => Promise<string>) {
    setBusy(name);
    try {
      const msg = await fn();
      toast({ tone: "success", title: msg });
    } catch (e) {
      toast({ tone: "error", title: "Action impossible", body: (e as ApiError).message });
    } finally {
      setBusy(null);
    }
  }

  async function reset(discard: boolean) {
    setBusy("reset");
    try {
      await api.resetDevice(discard);
      onReset();
    } catch (e) {
      const err = e as ApiError;
      toast({ tone: "error", title: "Désactivation impossible", body: err.message });
    } finally {
      setBusy(null);
    }
  }

  const offline = snap.onlineKnown && !snap.online;
  const l = snap.licence;

  return (
    <div className="screen t-root app-shell">
      <div className="content screen-narrow">
        <div className="page-h">
          <div className="col g6">
            <span className="eyebrow">Application de bureau · version {snap.appVersion}</span>
            <h1 className="h1">Paramètres du poste</h1>
          </div>
          <div className="row g8 wrap">
            <Button onClick={onOffline}>Émargement hors ligne</Button>
            {!offline && <Button variant="primary" onClick={onBackToWeb}>Revenir au back-office<ArrowRight className="i i-sm" aria-hidden /></Button>}
          </div>
        </div>

        <div className="split">
          <Card>
            <CardHeader title="Licence" icon={ShieldCheck} actions={
              <span className={snap.licenceStatus === "actif" ? "badge badge-emeraude" : "badge badge-rouge"}>{STATUS_LABEL[snap.licenceStatus] ?? snap.licenceStatus}</span>
            } />
            <div className="col">
              <Row label="Espace">{snap.org?.name ?? "—"}</Row>
              <Row label="Clé">{<span className="mono font-medium">{snap.keyHint ?? "—"}</span>}</Row>
              <Row label="Offre">{l?.planLabel || l?.plan || "—"}</Row>
              <Row label="Valable jusqu'au">{l?.expiresAt ? dateCourte(l.expiresAt) : "Sans échéance"}</Row>
              {l?.maxActivations != null && <Row label="Postes activés">{l.activeDevices ?? "?"} / {l.maxActivations}</Row>}
              <Row label="Dernière vérification">{snap.lastCheckOkMs ? `${dateHeure(new Date(snap.lastCheckOkMs))} (${depuis(new Date(snap.lastCheckOkMs))})` : "—"}</Row>
            </div>
            <Button icon={KeyRound} loading={busy === "licence"} disabled={offline || !!busy} onClick={() => run("licence", async () => {
              const s = await api.checkLicence();
              return s.licenceStatus === "actif" ? "Licence vérifiée : poste actif." : `Statut de la licence : ${STATUS_LABEL[s.licenceStatus] ?? s.licenceStatus}.`;
            })}>
              Vérifier la licence maintenant
            </Button>
          </Card>

          <Card>
            <CardHeader title="Ce poste" icon={Monitor} />
            <div className="col">
              <Row label="Nom du poste">{snap.deviceName ?? snap.device.hostname}</Row>
              <Row label="Système">{snap.device.os}</Row>
              <Row label="Serveur">{<span className="mono font-medium">{snap.serverUrl ?? "—"}</span>}</Row>
              <Row label="Réseau">{offline ? <span className="c-rouge">Hors ligne</span> : "En ligne"}</Row>
              <Row label="Identifiant">{<span className="mono font-medium" title={snap.device.id}>{snap.device.id.slice(0, 20)}…</span>}</Row>
              <Row label="Activé le">{snap.activatedAtMs ? dateHeure(new Date(snap.activatedAtMs)) : "—"}</Row>
            </div>
          </Card>

          <Card>
            <CardHeader title="Émargement hors ligne" icon={UploadCloud} />
            <div className="col">
              <Row label="Pack en cache">{snap.pack ? `${snap.pack.courses} cours · ${snap.pack.learners} apprenants` : "Aucun"}</Row>
              <Row label="Préparé">{snap.pack?.generatedAt ? `${depuis(snap.pack.generatedAt)}${snap.pack.userName ? ` pour ${snap.pack.userName}` : ""}` : "—"}</Row>
              <Row label="En attente d'envoi">{snap.pending}</Row>
              <Row label="Dernière synchronisation">{snap.lastSyncMs ? depuis(new Date(snap.lastSyncMs)) : "—"}</Row>
            </div>
            <div className="row g8 wrap">
              <Button icon={RefreshCw} loading={busy === "pack"} disabled={offline || !!busy} onClick={() => run("pack", async () => {
                const p = await api.refreshPack();
                return `Pack à jour : ${p.courses} cours.`;
              })}>Mettre à jour le pack</Button>
              <Button icon={UploadCloud} loading={busy === "sync"} disabled={offline || !snap.pending || !!busy} onClick={() => run("sync", async () => (await api.syncNow()).message)}>
                Synchroniser
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader title="Raccourcis clavier" icon={Keyboard} />
            <div className="col">
              {SHORTCUTS.map(([k, label]) => (
                <div key={k} className="set-row py-2">
                  <span className="small">{label}</span>
                  <span className="row g4">{k.split(" · ").map((x) => <span key={x} className="kbd">{x}</span>)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <UpdatesCard snap={snap} upd={upd} offline={offline} />

        <Card>
          <CardHeader title="Désactiver ce poste" icon={LogOut} subtitle="Oublie la licence, la session du back-office et le cache hors ligne de cet ordinateur." />
          {snap.pending > 0 && (
            <Alert tone="rouge" icon={Info} title={`${snap.pending} émargement${snap.pending > 1 ? "s" : ""} pas encore synchronisé${snap.pending > 1 ? "s" : ""}`}>
              Synchronisez-les avant de désactiver ce poste, sinon ils seront perdus.
            </Alert>
          )}
          {!confirmReset ? (
            <div><Button variant="danger-ghost" icon={LogOut} onClick={() => setConfirmReset(true)}>Désactiver ce poste…</Button></div>
          ) : (
            <div className="row g8 wrap">
              <span className="small grow">Confirmez-vous la désactivation ? Le poste restera compté dans la licence tant qu'un administrateur ne l'aura pas révoqué.</span>
              <Button onClick={() => setConfirmReset(false)}>Annuler</Button>
              <Button variant="danger" loading={busy === "reset"} onClick={() => reset(snap.pending > 0)}>
                {snap.pending > 0 ? "Désactiver et perdre les saisies" : "Désactiver"}
              </Button>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

/** Section « Mises à jour » : version, recherche manuelle, installation automatique. */
function UpdatesCard({ snap, upd, offline }: { snap: Snapshot; upd: Updater; offline: boolean }) {
  const toast = useToast();
  const u = upd.update ?? snap.update;
  const [savingAuto, setSavingAuto] = useState(false);
  const available = u.phase === "available" || u.phase === "ready";
  const busy = u.phase === "downloading" || u.phase === "installing";

  async function check() {
    try {
      const r = await upd.check();
      if (r.phase === "available" || r.phase === "ready") toast({ tone: "info", title: `La version ${r.version} est disponible.` });
      else toast({ tone: "success", title: `trame est à jour (version ${r.currentVersion}).` });
    } catch (e) {
      toast({ tone: "error", title: "Recherche impossible", body: (e as ApiError).message });
    }
  }

  async function toggleAuto() {
    setSavingAuto(true);
    try {
      await upd.setAuto(!u.autoInstall);
    } catch (e) {
      toast({ tone: "error", title: "Réglage non enregistré", body: (e as ApiError).message });
    } finally {
      setSavingAuto(false);
    }
  }

  let state: ReactNode = "À jour";
  if (u.phase === "checking") state = "Recherche en cours…";
  else if (u.phase === "available") state = <span className="c-roi">Version {u.version} disponible</span>;
  else if (u.phase === "downloading") state = `Téléchargement… ${percent(u)} %`;
  else if (u.phase === "ready") state = <span className="c-roi">Version {u.version} prête à installer</span>;
  else if (u.phase === "installing") state = "Installation…";
  else if (!u.lastCheckMs) state = "Pas encore vérifié";
  else if (u.error) state = <span className="c-rouge">Dernière recherche en échec</span>;

  return (
    <Card>
      <CardHeader
        title="Mises à jour"
        icon={Sparkles}
        subtitle="trame se met à jour tout seul : plus besoin de télécharger ni de réinstaller l'application."
        actions={available ? <span className="badge badge-roi"><span className="dot dot-roi" />Nouvelle version</span> : undefined}
      />
      <div className="col">
        <Row label="Version installée">{u.currentVersion || snap.appVersion}</Row>
        <Row label="Dernière vérification">{u.lastCheckMs ? `${dateHeure(new Date(u.lastCheckMs))} (${depuis(new Date(u.lastCheckMs))})` : "Jamais"}</Row>
        <Row label="État">{state}</Row>
        <div className="set-row">
          <div className="col g2" style={{ minWidth: 0 }}>
            <span className="small strong">Installer automatiquement les mises à jour</span>
            <span className="small muted">Téléchargées en arrière-plan, installées à la fermeture de trame ou au prochain démarrage. Jamais tant que des émargements hors ligne attendent d'être synchronisés.</span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={u.autoInstall}
            aria-label="Installer automatiquement les mises à jour"
            className={cn("switch", u.autoInstall && "on")}
            disabled={savingAuto}
            onClick={() => void toggleAuto()}
          />
        </div>
      </div>

      {u.error && !busy && u.phase !== "checking" && (
        <Alert tone="rouge" icon={Info}>{upd.error ?? u.error}</Alert>
      )}
      {upd.confirm && (
        <Alert tone="rouge" icon={Info} title={upd.confirm}>
          {offline
            ? "Hors ligne : les saisies restent enregistrées sur ce poste et partiront après le redémarrage."
            : "Synchronisez d'abord : les saisies sont conservées sur ce poste, mais mieux vaut les envoyer avant le redémarrage."}
        </Alert>
      )}
      {u.phase === "downloading" && (
        <div className="col g6">
          <Progress value={percent(u)} tone="roi" />
          <span className="small muted">{u.total ? `${megaOctets(u.downloaded)} sur ${megaOctets(u.total)}` : megaOctets(u.downloaded)}</span>
        </div>
      )}
      {available && u.notes && (
        <div className="col g6">
          <span className="small strong">Nouveautés de la version {u.version}</span>
          <pre className="upd-notes selectable">{u.notes}</pre>
        </div>
      )}

      <div className="row g8 wrap">
        <Button icon={RefreshCw} loading={upd.checking} disabled={busy || upd.checking} onClick={() => void check()}>
          Rechercher des mises à jour
        </Button>
        {upd.confirm ? (
          <>
            <Button onClick={upd.cancelConfirm} disabled={upd.syncing}>Annuler</Button>
            <Button onClick={() => void upd.install(true)} disabled={upd.syncing}>Installer quand même</Button>
            <Button variant="primary" icon={UploadCloud} loading={upd.syncing} disabled={offline} onClick={() => void upd.syncThenInstall()}>
              Synchroniser puis installer
            </Button>
          </>
        ) : available && (
          <Button variant="primary" icon={Download} disabled={!u.canInstall} onClick={() => void upd.install(false)}>
            Installer et redémarrer
          </Button>
        )}
        {!u.canInstall && <span className="small muted">Compilation de développement : l'installation est désactivée.</span>}
      </div>
    </Card>
  );
}
