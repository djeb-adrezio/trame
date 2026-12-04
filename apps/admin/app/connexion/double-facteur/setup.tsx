"use client";
import { Alert, Button } from "@trame/ui";
import { Check, Copy, Lock, ShieldCheck, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { authClient } from "@/lib/auth-client";
import { toQR } from "@/lib/vendor/toqr/toqr.mjs";
import { enableTwoFactor, postponeTwoFactor, verifySecondFactor } from "../actions";
import { OtpInput } from "../otp-input";

function QrCode({ text, size = 196 }: { text: string; size?: number }) {
  const path = useMemo(() => {
    const m = toQR(text);
    const n = Math.round(Math.sqrt(m.length));
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (m[y * n + x]) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { d, n: n + 8 };
  }, [text]);
  return (
    <svg width={size} height={size} viewBox={`0 0 ${path.n} ${path.n}`} role="img" aria-label="QR code à scanner avec votre application d’authentification" style={{ background: "#fff", borderRadius: 12, shapeRendering: "crispEdges" }}>
      <path d={path.d} fill="#0A0A0B" />
    </svg>
  );
}

export function TwoFactorSetup({ email, canPostpone }: { email: string; canPostpone: boolean }) {
  const [step, setStep] = useState<"password" | "scan">("password");
  const [password, setPassword] = useState("");
  const [uri, setUri] = useState("");
  const [codes, setCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const router = useRouter();
  const secret = useMemo(() => { try { return new URL(uri).searchParams.get("secret") ?? ""; } catch { return ""; } }, [uri]);

  const verify = (c = code) => start(async () => {
    const r = await verifySecondFactor(c, "totp");
    if (!r.ok) { setError(r.error); return; }
    router.replace("/");
    router.refresh();
  });

  return (
    <div className="col g24" style={{ width: "100%", maxWidth: 460 }}>
      <div className="col g8">
        <span className="ic-box ic-soft-mauve"><ShieldCheck className="i" /></span>
        <h2 className="h1">Activez le double facteur</h2>
        <p className="muted">Premier accès à la console avec <span className="strong" style={{ color: "var(--text)" }}>{email}</span> : associez une application d’authentification (Google Authenticator, Microsoft Authenticator, 1Password…). Elle vous sera demandée à chaque connexion.</p>
      </div>
      {error ? <Alert tone="rouge" title="Vérification impossible">{error}</Alert> : null}

      {step === "password" ? (
        <form className="col g16" onSubmit={(e) => { e.preventDefault(); setError(undefined); start(async () => { const r = await enableTwoFactor(password); if (!r.ok) { setError(r.error); return; } setUri(r.totpURI); setCodes(r.backupCodes); setStep("scan"); }); }}>
          <div className="field">
            <label className="label" htmlFor="tf-pass">Confirmez votre mot de passe</label>
            <div className="input-wrap"><Lock className="i" /><input id="tf-pass" className="input input-lg" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
          </div>
          <Button type="submit" variant="primary" size="lg" block loading={pending} icon={Smartphone}>Générer le QR code</Button>
        </form>
      ) : (
        <form className="col g16" onSubmit={(e) => { e.preventDefault(); verify(); }}>
          <div className="row g16 wrap" style={{ alignItems: "flex-start" }}>
            <QrCode text={uri} />
            <div className="col g8 grow" style={{ minWidth: 180 }}>
              <span className="small strong">1. Scannez le QR code</span>
              <span className="xs muted">Ou saisissez la clé manuellement :</span>
              <span className="mono" style={{ wordBreak: "break-all", color: "var(--text)" }}>{secret.replace(/(.{4})/g, "$1 ").trim()}</span>
              <Button type="button" size="sm" icon={copied ? Check : Copy} onClick={() => { navigator.clipboard?.writeText(secret); setCopied(true); }}>{copied ? "Clé copiée" : "Copier la clé"}</Button>
            </div>
          </div>
          {codes.length ? (
            <div className="card-sunk col g8">
              <span className="small strong">2. Conservez vos codes de secours</span>
              <span className="xs muted">Chacun permet une connexion si vous perdez votre téléphone. Ils ne seront plus affichés.</span>
              <div className="grid mono" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6, fontSize: 12.5 }}>{codes.map((c) => <span key={c}>{c}</span>)}</div>
            </div>
          ) : null}
          <span className="small strong">3. Saisissez le code affiché</span>
          <OtpInput label="Code de l’application" value={code} onChange={setCode} onComplete={(c) => verify(c)} disabled={pending} />
          <Button type="submit" variant="primary" size="lg" block loading={pending} disabled={code.length !== 6}>Activer et entrer dans la console</Button>
        </form>
      )}

      <div className="row between wrap g8">
        {canPostpone ? (
          <button type="button" className="link small" style={{ background: "none", border: 0, padding: 0 }} disabled={pending}
            onClick={() => start(async () => { const r = await postponeTwoFactor(); if (!r.ok) { setError(r.error); return; } router.replace("/"); router.refresh(); })}>
            Plus tard (développement uniquement)
          </button>
        ) : <span className="xs faint">Obligatoire en production.</span>}
        <button type="button" className="link small" style={{ background: "none", border: 0, padding: 0 }} onClick={async () => { await authClient.signOut(); router.replace("/connexion"); }}>Se déconnecter</button>
      </div>
    </div>
  );
}
