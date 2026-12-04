"use client";
import { Alert, Button } from "@trame/ui";
import { ArrowLeft, KeyRound, Lock, Mail, ShieldCheck } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { sendOtp, signInPassword, verifyOtp, verifySecondFactor, type LoginResult } from "./actions";
import { OtpInput } from "./otp-input";

type Step = "email" | "otp" | "totp";

export function LoginForm({ initialError, initialStep = "email", initialEmail = "" }: { initialError?: string; initialStep?: Step; initialEmail?: string }) {
  const [step, setStep] = useState<Step>(initialStep);
  const [method, setMethod] = useState<"otp" | "password">("otp");
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [backup, setBackup] = useState(false);
  const [error, setError] = useState<string | undefined>(initialError);
  const [info, setInfo] = useState<string | undefined>();
  const [cooldown, setCooldown] = useState(0);
  const [pending, start] = useTransition();
  const router = useRouter();
  const reduce = useReducedMotion();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [cooldown]);

  function handle(r: LoginResult) {
    if (!r.ok) { setError(r.error); return; }
    setError(undefined);
    if (r.next === "done") { router.replace("/"); router.refresh(); return; }
    if (r.next === "setup") { router.replace("/connexion/double-facteur"); return; }
    setCode("");
    setInfo(r.message);
    if (r.next === "otp") setCooldown(45);
    setStep(r.next);
  }

  const submitEmail = () => start(async () => handle(method === "otp" ? await sendOtp(email) : await signInPassword(email, password)));
  const submitOtp = (c = code) => start(async () => handle(await verifyOtp(email, c)));
  const submitTotp = (c = code) => start(async () => handle(await verifySecondFactor(c, backup ? "backup" : "totp")));

  const anim = reduce ? {} : { initial: { opacity: 0, x: 12 }, animate: { opacity: 1, x: 0 }, exit: { opacity: 0, x: -12 }, transition: { duration: 0.18 } };

  return (
    <div className="col g24" style={{ width: "100%", maxWidth: 420 }}>
      {error ? <Alert tone="rouge" title="Accès refusé">{error}</Alert> : null}
      <AnimatePresence mode="wait" initial={false}>
        {step === "email" ? (
          <motion.form key="email" {...anim} className="col g24" onSubmit={(e) => { e.preventDefault(); submitEmail(); }}>
            <div className="col g8">
              <h2 className="h1">Connexion</h2>
              <p className="muted">{method === "otp" ? "Recevez un code à usage unique sur votre adresse administrateur." : "Connectez-vous avec votre adresse et votre mot de passe administrateur."}</p>
            </div>
            <div className="field">
              <label className="label" htmlFor="adm-mail">Adresse e-mail</label>
              <div className="input-wrap">
                <Mail className="i" />
                <input id="adm-mail" className="input input-lg" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="prenom@trame.re" />
              </div>
            </div>
            {method === "password" ? (
              <div className="field">
                <label className="label" htmlFor="adm-pass">Mot de passe</label>
                <div className="input-wrap">
                  <Lock className="i" />
                  <input id="adm-pass" className="input input-lg" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
              </div>
            ) : null}
            <Button type="submit" variant="primary" size="lg" block loading={pending}>{method === "otp" ? "Recevoir un code" : "Continuer"}</Button>
            <div className="row g12 small faint"><span className="hr grow" />ou<span className="hr grow" /></div>
            <Button type="button" size="lg" block icon={method === "otp" ? KeyRound : Mail} onClick={() => { setError(undefined); setMethod(method === "otp" ? "password" : "otp"); }}>
              {method === "otp" ? "Se connecter avec un mot de passe" : "Recevoir plutôt un code par e-mail"}
            </Button>
          </motion.form>
        ) : null}

        {step === "otp" ? (
          <motion.form key="otp" {...anim} className="col g24" onSubmit={(e) => { e.preventDefault(); submitOtp(); }}>
            <Button type="button" variant="ghost" size="sm" icon={ArrowLeft} style={{ alignSelf: "flex-start" }} onClick={() => { setStep("email"); setError(undefined); }}>Changer d’adresse</Button>
            <div className="col g8">
              <h2 className="h1">Saisissez votre code</h2>
              <p className="muted">Envoyé à <span className="strong" style={{ color: "var(--text)" }}>{email}</span>. Valable 10 minutes.</p>
              {info ? <p className="xs faint">{info}</p> : null}
            </div>
            <OtpInput label="Code à 6 chiffres" value={code} onChange={setCode} onComplete={(c) => submitOtp(c)} disabled={pending} />
            <div className="card card-tight" style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <span className="ic-box ic-soft-mauve"><ShieldCheck className="i" /></span>
              <div className="grow"><p className="strong small">Second facteur</p><p className="xs muted">Après le code, saisissez celui de votre application d’authentification.</p></div>
            </div>
            <Button type="submit" variant="primary" size="lg" block loading={pending} disabled={code.length !== 6}>Se connecter à la console</Button>
            <p className="small muted">
              Pas reçu ?{" "}
              {cooldown > 0 ? <span>Renvoyer le code dans 0:{String(cooldown).padStart(2, "0")}</span> : (
                <button type="button" className="link" style={{ background: "none", border: 0, padding: 0 }} onClick={() => start(async () => handle(await sendOtp(email)))}>Renvoyer le code</button>
              )}
            </p>
          </motion.form>
        ) : null}

        {step === "totp" ? (
          <motion.form key="totp" {...anim} className="col g24" onSubmit={(e) => { e.preventDefault(); submitTotp(); }}>
            <div className="col g8">
              <span className="ic-box ic-soft-mauve"><ShieldCheck className="i" /></span>
              <h2 className="h1">Double facteur</h2>
              <p className="muted">{backup ? "Saisissez l’un de vos codes de secours (usage unique)." : "Ouvrez votre application d’authentification et saisissez le code « trame Console »."}</p>
            </div>
            {backup ? (
              <div className="field">
                <label className="label" htmlFor="adm-backup">Code de secours</label>
                <input id="adm-backup" className="input input-lg mono" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} />
              </div>
            ) : (
              <OtpInput label="Code de l’application" value={code} onChange={setCode} onComplete={(c) => submitTotp(c)} disabled={pending} />
            )}
            <Button type="submit" variant="primary" size="lg" block loading={pending} disabled={!backup && code.length !== 6}>Valider</Button>
            <button type="button" className="link small" style={{ background: "none", border: 0, padding: 0, alignSelf: "flex-start" }} onClick={() => { setBackup(!backup); setCode(""); setError(undefined); }}>
              {backup ? "Utiliser l’application d’authentification" : "Utiliser un code de secours"}
            </button>
          </motion.form>
        ) : null}
      </AnimatePresence>
      <p className="xs faint">Console réservée à l’équipe trame. Les tentatives refusées sont inscrites au journal d’audit.</p>
    </div>
  );
}
