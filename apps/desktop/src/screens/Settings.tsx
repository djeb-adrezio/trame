/** Paramètres du poste : serveur, licence, appareil, synchronisation, raccourcis. */
import { dateCourte, dateHeure, depuis } from "@trame/core";
import { Alert, Button, Card, CardHeader } from "@trame/ui";
import { ArrowRight, Info, KeyRound, Keyboard, LogOut, Monitor, RefreshCw, ShieldCheck, UploadCloud } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useToast } from "../components/Toasts";
import { isMac } from "../lib/platform";
import { api } from "../lib/tauri";
import type { ApiError, Snapshot } from "../lib/types";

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
    <div className="row between g16" style={{ padding: "10px 0", borderBottom: "1px solid var(--line-2)" }}>
      <span className="small muted">{label}</span>
      <span className="small strong selectable" style={{ textAlign: "right" }}>{children}</span>
    </div>
  );
}

export function Settings({ snap, onBackToWeb, onOffline, onReset }: {
  snap: Snapshot;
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
    <div className="screen t-root">
      <div className="content" style={{ maxWidth: 980, margin: "0 auto" }}>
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
              <Row label="Clé">{<span className="mono" style={{ fontWeight: 500 }}>{snap.keyHint ?? "—"}</span>}</Row>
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
              <Row label="Serveur">{<span className="mono" style={{ fontWeight: 500 }}>{snap.serverUrl ?? "—"}</span>}</Row>
              <Row label="Réseau">{offline ? <span className="c-rouge">Hors ligne</span> : "En ligne"}</Row>
              <Row label="Identifiant">{<span className="mono" style={{ fontWeight: 500 }} title={snap.device.id}>{snap.device.id.slice(0, 20)}…</span>}</Row>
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
                <div key={k} className="row between g16" style={{ padding: "7px 0" }}>
                  <span className="small">{label}</span>
                  <span className="row g4">{k.split(" · ").map((x) => <span key={x} className="kbd">{x}</span>)}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>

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
