/**
 * Premier lancement : connexion avec le compte trame de l'utilisateur. Le serveur trouve la
 * licence de bureau de son espace et active le poste ; le back-office s'ouvre déjà connecté.
 * Le serveur est prérempli et le nom du poste est celui du système. Repli : clé de licence
 * (et création de l'espace si la clé le prévoit).
 */
import { dateCourte } from "@trame/core";
import { Alert, Button, Field, LogoMark } from "@trame/ui";
import { ArrowLeft, ArrowRight, Building2, Check, KeyRound, Lock, Mail, Monitor, Server } from "lucide-react";
import { useState, type FormEvent } from "react";
import { api, type NewTenant } from "../lib/tauri";
import type { ApiError, Snapshot } from "../lib/types";

type Step = "login" | "space" | "licence" | "tenant" | "done";
type Space = { id: string; name: string; role: string };

/** Met en forme la saisie : TRM-XXXX-XXXX-XXXX. */
function formatKey(input: string): string {
  let raw = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (raw.length > 0 && !"TRM".startsWith(raw.slice(0, 3)) && !raw.startsWith("TRM")) raw = `TRM${raw}`;
  raw = raw.slice(0, 15);
  const blocks = [raw.slice(0, 3), raw.slice(3, 7), raw.slice(7, 11), raw.slice(11, 15)].filter(Boolean);
  return blocks.join("-");
}
const KEY_OK = /^TRM-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/;
const ROLE_LABEL: Record<string, string> = {
  owner: "Propriétaire", direction: "Direction", pedagogie: "Pédagogie", relations_entreprises: "Relations entreprises",
  scolarite: "Scolarité", qualite: "Qualité", handicap: "Référent handicap", formateur: "Formateur",
};

export function Setup({ snap, reactivate, onDone, onCancel }: {
  snap: Snapshot;
  /** poste déjà activé mais bloqué : nouvelle connexion ou nouvelle clé */
  reactivate?: boolean;
  /** `handoff` : chemin à usage unique qui ouvre le back-office déjà connecté */
  onDone: (s: Snapshot, handoff?: string | null) => void;
  onCancel?: () => void;
}) {
  const [step, setStep] = useState<Step>("login");
  const [server, setServer] = useState(snap.serverUrl ?? snap.defaultServerUrl);
  const [editServer, setEditServer] = useState(false);
  const [email, setEmail] = useState(snap.webSession?.email ?? "");
  const [password, setPassword] = useState("");
  const [spaces, setSpaces] = useState<Space[]>([]);
  const [spaceId, setSpaceId] = useState<string>("");
  const [key, setKey] = useState("");
  const deviceName = snap.deviceName ?? snap.device.hostname;
  const [tenant, setTenant] = useState<NewTenant>({ name: "", type: "cfa", city: "", adminName: "", adminEmail: "" });
  const [planLabel, setPlanLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Snapshot | null>(null);

  /** Vérifie (et normalise) l'adresse du serveur avant chaque envoi. */
  async function checkedServer(): Promise<string> {
    const normalized = await api.checkServer(server);
    setServer(normalized);
    setEditServer(false);
    return normalized;
  }

  async function login(organizationId?: string) {
    setBusy(true);
    setError(null);
    try {
      const url = await checkedServer();
      const r = await api.login({ serverUrl: url, email, password, organizationId });
      setPassword("");
      onDone(r.snapshot, r.handoff);
    } catch (err) {
      const e = err as ApiError;
      if (e.code === "choix_espace") {
        const list = ((e.extra as { spaces?: Space[] } | undefined)?.spaces ?? []);
        setSpaces(list);
        setSpaceId(list[0]?.id ?? "");
        setStep("space");
      } else if (e.code === "aucune_licence" || e.code === "double_facteur") {
        setError(e.message);
        setStep("licence");
      } else {
        setError(e.message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function activate(organization?: NewTenant) {
    setBusy(true);
    setError(null);
    try {
      const url = await checkedServer();
      const s = await api.activate({ serverUrl: url, key, deviceName, organization });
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

  function submitLogin(e: FormEvent) {
    e.preventDefault();
    void login();
  }

  const tenantValid = tenant.name.trim().length >= 2 && tenant.adminName.trim().length >= 2 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(tenant.adminEmail.trim());

  const serverRow = (
    <div className="card-sunk col g6 small">
      {editServer ? (
        <Field label="Adresse du serveur" hint="Fournie par trame ; par défaut le service en ligne de trame." htmlFor="server">
          <div className="input-wrap">
            <Server className="i i-sm" aria-hidden />
            <input id="server" className="input mono" value={server} onChange={(e) => setServer(e.target.value)} spellCheck={false} autoComplete="url" required />
          </div>
        </Field>
      ) : (
        <span className="row g6 between">
          <span className="muted row g6"><Server className="i i-sm" aria-hidden />Serveur : <span className="mono">{server.replace(/^https?:\/\//, "")}</span></span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditServer(true)}>Modifier</button>
        </span>
      )}
      <span className="muted row g6"><Monitor className="i i-sm" aria-hidden />Poste : <span className="strong" style={{ color: "var(--text)" }}>{deviceName}</span> · {snap.device.os}</span>
    </div>
  );

  return (
    <div className="screen">
      <div className="center-card col g24">
        <div className="col g12" style={{ alignItems: "center", textAlign: "center" }}>
          <span className="logo-pop"><LogoMark size={56} /></span>
          <div className="col g6">
            <h1 className="h1">{reactivate ? "Reconnecter ce poste" : "Bienvenue sur trame"}</h1>
            <p className="muted">
              {step === "login" && "Connectez-vous avec votre compte trame : ce poste sera rattaché à votre espace."}
              {step === "space" && "Vous faites partie de plusieurs espaces : choisissez celui de ce poste."}
              {step === "licence" && "Saisissez la clé de licence fournie par trame pour activer ce poste."}
              {step === "tenant" && "Cette clé ouvre un nouvel espace : présentez votre centre."}
              {step === "done" && "Ce poste est prêt."}
            </p>
          </div>
        </div>

        {error && <Alert tone="rouge" title="Impossible de continuer">{error}</Alert>}

        {step === "login" && (
          <form key="login" className="card step-enter" onSubmit={submitLogin}>
            <Field label="Adresse e-mail" htmlFor="email">
              <div className="input-wrap">
                <Mail className="i i-sm" aria-hidden />
                <input id="email" type="email" className="input input-lg" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus autoComplete="username" spellCheck={false} required />
              </div>
            </Field>
            <Field label="Mot de passe" htmlFor="password">
              <div className="input-wrap">
                <Lock className="i i-sm" aria-hidden />
                <input id="password" type="password" className="input input-lg" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
              </div>
            </Field>
            {serverRow}
            <div className="row g8 between">
              {onCancel ? <Button type="button" variant="ghost" icon={ArrowLeft} onClick={onCancel}>Annuler</Button> : (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setError(null); setStep("licence"); }}>
                  <KeyRound className="i i-sm" aria-hidden />J'ai une clé de licence
                </button>
              )}
              <Button type="submit" variant="primary" loading={busy} disabled={!email.trim() || !password}>Se connecter<ArrowRight className="i i-sm" aria-hidden /></Button>
            </div>
          </form>
        )}

        {step === "space" && (
          <form key="space" className="card step-enter" onSubmit={(e) => { e.preventDefault(); void login(spaceId); }}>
            <div className="col g8" role="radiogroup" aria-label="Espace de ce poste">
              {spaces.map((sp) => (
                <label key={sp.id} className={`card card-tight space-option${sp.id === spaceId ? " sel" : ""}`} style={{ cursor: "pointer", flexDirection: "row", alignItems: "center", gap: 12, textAlign: "left", padding: 12 }}>
                  <input type="radio" name="space" value={sp.id} checked={sp.id === spaceId} onChange={() => setSpaceId(sp.id)} />
                  <span className="col grow" style={{ lineHeight: 1.25, alignItems: "flex-start" }}>
                    <span className="strong">{sp.name}</span>
                    <span className="xs muted">{sp.role.split(",").map((r) => ROLE_LABEL[r.trim()] ?? r).join(", ")}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="row g8 between">
              <Button type="button" variant="ghost" icon={ArrowLeft} onClick={() => { setError(null); setStep("login"); }}>Retour</Button>
              <Button type="submit" variant="primary" loading={busy} disabled={!spaceId || !password}>Rattacher ce poste<ArrowRight className="i i-sm" aria-hidden /></Button>
            </div>
          </form>
        )}

        {step === "licence" && (
          <form key="licence" className="card step-enter" onSubmit={(e) => { e.preventDefault(); void activate(); }}>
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
            {serverRow}
            <div className="row g8 between">
              <Button type="button" variant="ghost" icon={ArrowLeft} onClick={() => { setError(null); setStep("login"); }}>Se connecter avec un compte</Button>
              <Button type="submit" variant="primary" loading={busy} disabled={!KEY_OK.test(key)}>Activer ce poste</Button>
            </div>
          </form>
        )}

        {step === "tenant" && (
          <form key="tenant" className="card step-enter" onSubmit={(e) => { e.preventDefault(); void activate({ ...tenant, city: tenant.city?.trim() || undefined }); }}>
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
          <div key="done" className="card step-enter" style={{ alignItems: "center", textAlign: "center" }}>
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
