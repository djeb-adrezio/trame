/** Écran bloquant : poste révoqué, licence suspendue ou expirée, vérification impossible depuis trop longtemps. */
import { depuis } from "@trame/core";
import { Button } from "@trame/ui";
import { KeyRound, LifeBuoy, RefreshCw, ShieldOff } from "lucide-react";
import { useState } from "react";
import { api } from "../lib/tauri";
import type { ApiError, Snapshot } from "../lib/types";

const TITLES: Record<string, string> = {
  revoque: "Ce poste a été révoqué",
  suspendu: "Licence suspendue",
  expire: "Licence expirée",
  verification_requise: "Vérification de la licence requise",
};

export function Blocked({ snap, onNewKey }: { snap: Snapshot; onNewKey: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function retry() {
    setBusy(true);
    setError(null);
    try {
      const s = await api.checkLicence();
      if (s.licenceStatus !== "actif") setError(s.licenceMessage ?? "Le poste n'est toujours pas autorisé.");
    } catch (e) {
      setError((e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen t-root" role="alertdialog" aria-labelledby="blocked-title" aria-describedby="blocked-desc">
      <div className="center-card col g20" style={{ alignItems: "center", textAlign: "center", paddingTop: 80 }}>
        <span className="ic-box ic-soft-rouge" style={{ width: 56, height: 56, borderRadius: 16 }}><ShieldOff className="i i-xl" aria-hidden /></span>
        <div className="col g8">
          <h1 id="blocked-title" className="h1">{TITLES[snap.licenceStatus] ?? "Poste bloqué"}</h1>
          <p id="blocked-desc" className="muted">
            {snap.licenceMessage ?? "Ce poste n'est plus autorisé à utiliser trame."}
          </p>
          {snap.org && <p className="small faint">Espace « {snap.org.name} » · poste {snap.deviceName ?? snap.device.hostname}</p>}
        </div>
        {snap.pending > 0 && (
          <div className="alert alert-roi small" style={{ textAlign: "left" }}>
            {snap.pending} émargement{snap.pending > 1 ? "s" : ""} saisi{snap.pending > 1 ? "s" : ""} hors ligne {snap.pending > 1 ? "sont conservés" : "est conservé"} sur ce poste
            et {snap.pending > 1 ? "seront envoyés" : "sera envoyé"} dès que le poste sera de nouveau autorisé.
          </div>
        )}
        {error && <div className="alert alert-rouge small" role="alert" style={{ textAlign: "left" }}>{error}</div>}
        <div className="row g8 wrap center">
          <Button icon={RefreshCw} loading={busy} onClick={retry}>Vérifier à nouveau</Button>
          <Button variant="primary" icon={KeyRound} onClick={onNewKey}>Saisir une nouvelle clé</Button>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => api.openExternal("mailto:support@trame.re?subject=Licence%20trame%20desktop").catch(() => {})}>
          <LifeBuoy className="i i-sm" aria-hidden />Contacter le support trame
        </button>
        {snap.lastCheckMs && <span className="xs faint">Dernière vérification {depuis(new Date(snap.lastCheckMs))}</span>}
      </div>
    </div>
  );
}
