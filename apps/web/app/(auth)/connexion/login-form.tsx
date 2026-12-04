"use client";
import { Alert, Button } from "@trame/ui";
import { ArrowLeft, KeyRound, Link2, Mail } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { authClient, emailOtp, signIn } from "@/lib/auth-client";
import { authErrorMessage, GoogleIcon, MicrosoftIcon } from "@/lib/public/auth-ui";
import { OtpInput } from "@/lib/public/otp-input";

type Step = "email" | "otp" | "lien";
type Method = "otp" | "pwd";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RESEND_DELAY = 60;
const LINK_BTN = { background: "none", border: 0, padding: 0, font: "inherit" } as const;

function go(url: string) {
  // Navigation complète : le serveur relit le cookie de session tout juste posé.
  window.location.assign(url);
}

export function LoginForm({ suiteUrl, loginPath, social, initialError, initialEmail, initialMethod }: {
  suiteUrl: string; loginPath: string; social: { google: boolean; microsoft: boolean };
  initialError?: string; initialEmail: string; initialMethod: Method;
}) {
  const [step, setStep] = useState<Step>("email");
  const [method, setMethod] = useState<Method>(initialMethod);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>(initialError);
  const [codeError, setCodeError] = useState<string | undefined>();
  const [cooldown, setCooldown] = useState(0);
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<null | "google" | "microsoft" | "lien">(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  useEffect(() => { if (step !== "email") headingRef.current?.focus(); }, [step]);

  const cleanEmail = email.trim().toLowerCase();
  function checkEmail(): boolean {
    if (!EMAIL_RE.test(cleanEmail)) { setError("Indiquez une adresse e-mail valide, par exemple prenom.nom@exemple.re."); return false; }
    return true;
  }

  function sendCode() {
    if (!checkEmail()) return;
    start(async () => {
      const { error: err } = await emailOtp.sendVerificationOtp({ email: cleanEmail, type: "sign-in" });
      if (err) { setError(authErrorMessage(err, "Impossible d'envoyer le code pour le moment.")); return; }
      setError(undefined); setCodeError(undefined); setCode("");
      setCooldown(RESEND_DELAY);
      setStep("otp");
    });
  }

  function verify(c = code) {
    if (c.length !== 6) { setCodeError("Saisissez les 6 chiffres du code."); return; }
    start(async () => {
      const { error: err } = await signIn.emailOtp({ email: cleanEmail, otp: c });
      if (err) { setCodeError(authErrorMessage(err, "Ce code est incorrect.")); setCode(""); return; }
      go(suiteUrl);
    });
  }

  function signInPassword() {
    if (!checkEmail()) return;
    if (!password) { setError("Saisissez votre mot de passe."); return; }
    start(async () => {
      const { error: err } = await signIn.email({ email: cleanEmail, password, rememberMe: remember });
      if (err) { setError(authErrorMessage(err, "Adresse e-mail ou mot de passe incorrect.")); return; }
      go(suiteUrl);
    });
  }

  async function sendMagicLink() {
    if (!checkEmail()) return;
    setBusy("lien");
    const { error: err } = await signIn.magicLink({ email: cleanEmail, callbackURL: suiteUrl, errorCallbackURL: loginPath });
    setBusy(null);
    if (err) { setError(authErrorMessage(err, "Impossible d'envoyer le lien pour le moment.")); return; }
    setError(undefined);
    setStep("lien");
  }

  async function socialSignIn(provider: "google" | "microsoft") {
    setBusy(provider);
    const sep = loginPath.includes("?") ? "&" : "?";
    const { error: err } = await signIn.social({ provider, callbackURL: suiteUrl, errorCallbackURL: `${loginPath}${sep}erreur=social` });
    if (err) { setBusy(null); setError(authErrorMessage(err, "La connexion avec ce fournisseur n'a pas abouti.")); }
  }

  if (step === "otp") {
    return (
      <form className="col g20 anim-rise" onSubmit={(e) => { e.preventDefault(); verify(); }} noValidate>
        <div className="col g6">
          <h1 className="h1" tabIndex={-1} ref={headingRef} style={{ outline: "none" }}>Vérifiez vos e-mails</h1>
          <p className="muted">Nous avons envoyé un code à 6 chiffres à <span className="strong" style={{ color: "var(--text)" }}>{cleanEmail}</span>. Il expire dans 10 minutes.</p>
        </div>
        <fieldset style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <legend className="label" style={{ marginBottom: 10 }}>Code de connexion</legend>
          <OtpInput value={code} onChange={(v) => { setCode(v); if (codeError) setCodeError(undefined); }} onComplete={verify} invalid={!!codeError} disabled={pending} describedBy={codeError ? "otp-err" : undefined} />
          {codeError ? <span id="otp-err" className="small c-rouge" role="alert">{codeError}</span> : null}
        </fieldset>
        <Button type="submit" variant="primary" size="lg" block loading={pending}>Valider et me connecter</Button>
        <div className="row between wrap g8 small">
          <span className="muted" aria-live="polite">
            Pas reçu ?{" "}
            {cooldown > 0
              ? <span className="faint">Renvoyer dans {Math.floor(cooldown / 60)}:{String(cooldown % 60).padStart(2, "0")}</span>
              : <button type="button" className="link" onClick={() => sendCode()} disabled={pending} style={LINK_BTN}>Renvoyer le code</button>}
          </span>
          <button type="button" className="link" onClick={() => { setStep("email"); setCode(""); setCodeError(undefined); }} style={LINK_BTN}>Changer d'adresse</button>
        </div>
        <p className="xs faint">Vérifiez aussi vos courriers indésirables. Le code fonctionne aussi depuis l'application mobile et le logiciel desktop trame. Ne le communiquez jamais : notre équipe ne vous le demandera pas.</p>
      </form>
    );
  }

  if (step === "lien") {
    return (
      <div className="col g20 anim-rise">
        <div className="col g6">
          <h1 className="h1" tabIndex={-1} ref={headingRef} style={{ outline: "none" }}>Lien envoyé</h1>
          <p className="muted">Ouvrez l'e-mail « Votre lien de connexion trame » envoyé à <span className="strong" style={{ color: "var(--text)" }}>{cleanEmail}</span>, sur cet appareil. Le lien est valable 10 minutes et ne fonctionne qu'une fois.</p>
        </div>
        <Button type="button" size="lg" block icon={ArrowLeft} onClick={() => setStep("email")}>Retour à la connexion</Button>
      </div>
    );
  }

  return (
    <form className="col g20" onSubmit={(e) => { e.preventDefault(); if (method === "otp") sendCode(); else signInPassword(); }} noValidate>
      <div className="col g6">
        <h1 className="h1">Connexion</h1>
        <p className="muted">Apprenants, équipe, formateurs, entreprises : un seul accès.</p>
      </div>
      {error ? <Alert tone="rouge">{error}</Alert> : null}
      <div className="seg seg-lg seg-block" role="group" aria-label="Méthode de connexion">
        {([["otp", "Code par e-mail", Mail], ["pwd", "Mot de passe", KeyRound]] as const).map(([m, label, Icon]) => (
          <button key={m} type="button" className={method === m ? "on" : undefined} aria-pressed={method === m}
            onClick={() => { if (method !== m) { setError(undefined); setMethod(m); } }}>
            <Icon className="i i-sm" aria-hidden="true" />{label}
          </button>
        ))}
      </div>
      <div className="col g12">
        <div className="field">
          <label className="label" htmlFor="email">Adresse e-mail</label>
          <input id="email" type="email" className="input input-lg" autoComplete="username" required autoFocus={!initialEmail}
            value={email} onChange={(e) => { setEmail(e.target.value); if (error) setError(undefined); }} placeholder="prenom.nom@exemple.re" />
        </div>
        {method === "pwd" ? (
          <>
            <div className="field">
              <div className="row between">
                <label className="label" htmlFor="pass">Mot de passe</label>
                <Link className="small" href={`/mot-de-passe-oublie${cleanEmail ? `?email=${encodeURIComponent(cleanEmail)}` : ""}`}>Mot de passe oublié ?</Link>
              </div>
              <input id="pass" type="password" className="input input-lg" autoComplete="current-password" required autoFocus={!!initialEmail}
                value={password} onChange={(e) => { setPassword(e.target.value); if (error) setError(undefined); }} />
            </div>
            <label className="check"><input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />Rester connecté sur cet appareil</label>
          </>
        ) : null}
        <Button type="submit" variant="primary" size="lg" block loading={pending} icon={method === "otp" ? Mail : undefined}>
          {method === "otp" ? "Recevoir un code de connexion" : "Se connecter"}
        </Button>
        <div className="row g8 wrap" style={{ justifyContent: "center" }}>
          <button className="btn btn-ghost btn-sm" type="button" onClick={sendMagicLink} disabled={busy === "lien"}>
            <Link2 className="i i-sm" aria-hidden="true" />{busy === "lien" ? "Envoi…" : "Recevoir un lien de connexion"}
          </button>
        </div>
      </div>

      {social.google || social.microsoft ? (
        <>
          <div className="row g12" aria-hidden="true"><span className="hr grow" /><span className="xs faint">ou</span><span className="hr grow" /></div>
          <div className="col g10">
            {social.google ? <Button type="button" size="lg" block loading={busy === "google"} onClick={() => socialSignIn("google")}><GoogleIcon />Continuer avec Google</Button> : null}
            {social.microsoft ? <Button type="button" size="lg" block loading={busy === "microsoft"} onClick={() => socialSignIn("microsoft")}><MicrosoftIcon />Continuer avec Microsoft</Button> : null}
          </div>
        </>
      ) : null}

      <p className="xs faint" style={{ textAlign: "center" }}>
        Première connexion ? Utilisez l'adresse indiquée dans votre invitation. En continuant, vous acceptez les <Link href="/mentions-legales">conditions d'utilisation</Link>.
        {" "}Pas encore client ? <Link href="/essai">Essayer trame gratuitement</Link>.
      </p>
    </form>
  );
}

/** Déjà connecté : continuer ou changer de compte. */
export function SignedInCard({ name, email, continueUrl, children }: { name: string; email: string; continueUrl: string; children?: ReactNode }) {
  const [pending, setPending] = useState(false);
  return (
    <div className="col g20">
      <div className="col g6">
        <h1 className="h1">Vous êtes déjà connecté</h1>
        <p className="muted">Reprenez là où vous en étiez, ou connectez-vous avec un autre compte.</p>
      </div>
      <div className="card-sunk row g12">
        {children}
        <div className="col" style={{ minWidth: 0 }}><span className="strong">{name || email}</span><span className="small muted" style={{ overflowWrap: "anywhere" }}>{email}</span></div>
      </div>
      <a className="btn btn-primary btn-lg btn-block" href={continueUrl}>Continuer</a>
      <Button type="button" size="lg" block loading={pending} onClick={async () => { setPending(true); await authClient.signOut(); window.location.reload(); }}>Changer de compte</Button>
    </div>
  );
}
