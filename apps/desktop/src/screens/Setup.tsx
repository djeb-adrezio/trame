/**
 * Premier lancement : adresse du serveur, puis activation de la licence du poste
 * (et création de l'espace si la clé le prévoit).
 */
import { dateCourte } from "@trame/core";
import { Alert, Button, Field, LogoMark } from "@trame/ui";
import { ArrowLeft, ArrowRight, Building2, Check, KeyRound, Monitor, Server } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, type NewTenant } from "../lib/tauri";
import type { ApiError, Snapshot } from "../lib/types";

type Step = "server" | "licence" | "tenant" | "done";

/** Met en forme la saisie : TRM-XXXX-XXXX-XXXX. */
function formatKey(input: string): string {
  let raw = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (raw.length > 0 && !"TRM".startsWith(raw.slice(0, 3)) && !raw.startsWith("TRM")) raw = `TRM${raw}`;
  raw = raw.slice(0, 15);
  const blocks = [raw.slice(0, 3), raw.slice(3, 7), raw.slice(7, 11), raw.slice(11, 15)].filter(Boolean);
  return blocks.join("-");
}
const KEY_OK = /^TRM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function Setup({ snap, reactivate, onDone, onCancel }: {
  snap: Snapshot;
  /** poste déjà activé mais bloqué : nouvelle clé */
  reactivate?: boolean;
  onDone: (s: Snapshot) => void;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState<Step>(reactivate && snap.serverUrl ? "licence" : "server");
  const [server, setServer] = useState(snap.serverUrl ?? snap.defaultServerUrl);
  const [key, setKey] = useState("");
  const [deviceName, setDeviceName] = useState(snap.deviceName ?? snap.device.hostname);
  const [tenant, setTenant] = useState<NewTenant>({ name: "", type: "cfa", city: "", adminName: "", adminEmail: "" });
  const [planLabel, setPlanLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Snapshot | null>(null);

  async function submitServer(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const normalized = await api.checkServer(server);
      setServer(normalized);
      setStep("licence");
    } catch (err) {
      setError((err as ApiError).message);
    } finally {
      setBusy(false);
    }
  }

  async function activate(organization?: NewTenant) {
    setBusy(true);
    setError(null);
    try {
      const s = await api.activate({ serverUrl: server, key, deviceName, organization });
      setResult(s);
      setStep("done");
    } catch (err) {
      const e = err as ApiError;
      if (e.code === "espace_requis") {
        const extra = e.extra as { planLabel?: string } | undefined;
        setPlanLabel(extra?.planLabel ?? null);
        setStep("tenant");
      } else {
        setError(e.message);
      }
    } finally {
      setBusy(false);
    }
  }

  const tenantValid = tenant.name.trim().length >= 2 && tenant.adminName.trim().length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tenant.adminEmail.trim());

  return (
    <div className="screen">
      <div className="center-card col g24">
        <div className="col g12" style={{ alignItems: "center", textAlign: "center" }}>
          <LogoMark size={48} />
          <div className="col g6">
            <h1 className="h1">{reactivate ? "Réactiver ce poste" : "Bienvenue sur trame"}</h1>
            <p className="muted">
              {step === "server" && "Indiquez l'adresse du serveur trame de votre centre."}
              {step === "licence" && "Saisissez la clé de licence fournie par trame pour activer ce poste."}
              {step === "tenant" && "Cette clé ouvre un nouvel espace : présentez votre centre."}
              {step === "done" && "Ce poste est prêt."}
            </p>
          </div>
        </div>

        <ol className="row g8 center" aria-label="Étapes" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {(["server", "licence", "done"] as const).map((k, i) => {
            const order = { server: 0, licence: 1, tenant: 1, done: 2 }[step];
            const state = i < order ? "done" : i === order ? "now" : "todo";
            return (
              <li key={k} className="row g8">
                <span className={state === "now" ? "badge badge-mauve" : state === "done" ? "badge badge-emeraude" : "badge"}>
                  {state === "done" ? <Check className="i i-sm" aria-hidden style={{ width: 12, height: 12 }} /> : i + 1}
                  {" "}{["Serveur", "Licence", "Prêt"][i]}
                </span>
                {i < 2 && <span className="faint" aria-hidden>—</span>}
              </li>
            );
          })}
        </ol>

        {error && <Alert tone="rouge" title="Impossible de continuer">{error}</Alert>}

        {step === "server" && (
          <form className="card" onSubmit={submitServer}>
            <Field label="Adresse du serveur" hint="Fournie par trame ; par défaut le service en ligne de trame." htmlFor="server">
              <div className="input-wrap">
                <Server className="i i-sm" aria-hidden />
                <input id="server" className="input input-lg mono" value={server} onChange={(e) => setServer(e.target.value)} autoFocus spellCheck={false} autoComplete="url" required />
              </div>
            </Field>
            <div className="row g8 between">
              {onCancel ? <Button type="button" variant="ghost" icon={ArrowLeft} onClick={onCancel}>Annuler</Button> : <span />}
              <Button type="submit" variant="primary" loading={busy}>Continuer<ArrowRight className="i i-sm" aria-hidden /></Button>
            </div>
          </form>
        )}

        {step === "licence" && (
          <form className="card" onSubmit={(e) => { e.preventDefault(); void activate(); }}>
            <Field label="Clé de licence" hint="Format TRM-XXXX-XXXX-XXXX, sans distinction de majuscules." htmlFor="key">
              <div className="input-wrap">
                <KeyRound className="i i-sm" aria-hidden />
                <input
                  id="key"
                  className="input input-lg mono"
                  value={key}
                  onChange={(e) => setKey(formatKey(e.target.value))}
                  placeholder="TRM-XXXX-XXXX-XXXX"
                  autoFocus
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={key.length === 18 && !KEY_OK.test(key)}
                  required
                />
              </div>
            </Field>
            <Field label="Nom de ce poste" hint="Pour le reconnaître dans la liste des postes (ex. PC-ACCUEIL, PORTABLE-FORMATEUR)." htmlFor="device-name">
              <div className="input-wrap">
                <Monitor className="i i-sm" aria-hidden />
                <input id="device-name" className="input" value={deviceName} maxLength={120} onChange={(e) => setDeviceName(e.target.value)} required />
              </div>
            </Field>
            <div className="card-sunk col g4 small">
              <span className="muted">Serveur : <span className="mono">{server}</span></span>
              <span className="muted">Système : {snap.device.os} · application {snap.appVersion}</span>
              <span className="muted selectable">Identifiant de l'appareil : <span className="mono">{snap.device.id.slice(0, 24)}…</span></span>
            </div>
            <div className="row g8 between">
              <Button type="button" variant="ghost" icon={ArrowLeft} onClick={() => { setError(null); setStep("server"); }}>Changer de serveur</Button>
              <Button type="submit" variant="primary" loading={busy} disabled={!KEY_OK.test(key) || !deviceName.trim()}>Activer ce poste</Button>
            </div>
          </form>
        )}

        {step === "tenant" && (
          <form className="card" onSubmit={(e) => { e.preventDefault(); void activate({ ...tenant, city: tenant.city?.trim() || undefined }); }}>
            <div className="row g10">
              <span className="ic-box ic-soft-mauve"><Building2 className="i" aria-hidden /></span>
              <div className="col g2">
                <span className="h3">Création de votre espace</span>
                <span className="small muted">Offre {planLabel ?? "incluse dans la clé"} · le responsable recevra un e-mail pour se connecter.</span>
              </div>
            </div>
            <Field label="Nom du centre" htmlFor="t-name">
              <input id="t-name" className="input" value={tenant.name} maxLength={120} onChange={(e) => setTenant({ ...tenant, name: e.target.value })} placeholder="Ex. CFA des Hauts" autoFocus required />
            </Field>
            <div className="grid" style={{ gridTemplateColumns: "1fr 1fr" }}>
              <Field label="Type de centre" htmlFor="t-type">
                <select id="t-type" className="select" value={tenant.type} onChange={(e) => setTenant({ ...tenant, type: e.target.value as NewTenant["type"] })}>
                  <option value="cfa">CFA</option>
                  <option value="of">Organisme de formation</option>
                  <option value="cfa_of">CFA + organisme de formation</option>
                </select>
              </Field>
              <Field label="Commune" hint="Facultatif" htmlFor="t-city">
                <input id="t-city" className="input" value={tenant.city} maxLength={80} onChange={(e) => setTenant({ ...tenant, city: e.target.value })} placeholder="Ex. Saint-Pierre" />
              </Field>
            </div>
            <Field label="Responsable de l'espace" htmlFor="t-admin">
              <input id="t-admin" className="input" value={tenant.adminName} maxLength={120} onChange={(e) => setTenant({ ...tenant, adminName: e.target.value })} placeholder="Prénom Nom" autoComplete="name" required />
            </Field>
            <Field label="E-mail du responsable" hint="Il servira à se connecter (code à usage unique)." htmlFor="t-email">
              <input id="t-email" type="email" className="input" value={tenant.adminEmail} maxLength={254} onChange={(e) => setTenant({ ...tenant, adminEmail: e.target.value })} placeholder="direction@moncentre.re" autoComplete="email" required />
            </Field>
            <div className="row g8 between">
              <Button type="button" variant="ghost" icon={ArrowLeft} onClick={() => { setError(null); setStep("licence"); }}>Retour</Button>
              <Button type="submit" variant="primary" loading={busy} disabled={!tenantValid}>Créer l'espace et activer</Button>
            </div>
          </form>
        )}

        {step === "done" && result && (
          <div className="card" style={{ alignItems: "center", textAlign: "center" }}>
            <span className="ic-box ic-emeraude" style={{ width: 48, height: 48, borderRadius: 14 }}><Check className="i i-lg" aria-hidden /></span>
            <div className="col g4">
              <span className="h2">Poste activé</span>
              <span className="muted">Espace <span className="strong" style={{ color: "var(--text)" }}>{result.org?.name}</span></span>
            </div>
            {result.licence && (
              <div className="row g8 wrap center small">
                <span className="badge badge-outline">Offre {result.licence.planLabel}</span>
                {result.licence.maxActivations != null && (
                  <span className="badge badge-outline">{result.licence.activeDevices ?? "?"} / {result.licence.maxActivations} postes</span>
                )}
                {result.licence.expiresAt && <span className="badge badge-outline">Valable jusqu'au {dateCourte(result.licence.expiresAt)}</span>}
              </div>
            )}
            <p className="small muted">Connectez-vous ensuite au back-office avec votre compte habituel.</p>
            <Button variant="primary" size="lg" onClick={() => onDone(result)}>Ouvrir le back-office<ArrowRight className="i i-sm" aria-hidden /></Button>
          </div>
        )}
      </div>
    </div>
  );
}
