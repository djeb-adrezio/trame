"use client";

import { buttonClass, Field, Spinner } from "@trame/ui";
import { Expand, Mail, QrCode, RefreshCw, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { ActionForm, ModalFooter } from "../_ui/forms";
import { Modal } from "../_ui/modal";
import { useToast } from "../_ui/toaster";
import { draftEmployerMessage, notifyEmployer, setAttendance } from "./actions";

const STATUSES = [
  { key: "present", label: "Présent", on: { background: "var(--emeraude-tint)", color: "var(--emeraude-ink)", borderColor: "var(--emeraude-line)" } },
  { key: "retard", label: "Retard", on: { background: "var(--mauve-tint)", color: "var(--mauve)", borderColor: "var(--mauve-line)" } },
  { key: "absent", label: "Absent", on: { background: "var(--rouge-tint)", color: "var(--rouge-ink)", borderColor: "var(--rouge-line)" } },
  { key: "excuse", label: "Excusé", on: { background: "var(--bg-3)", color: "var(--text)", borderColor: "var(--line)" } },
] as const;

/** Choix rapide du statut d'un apprenant (mise à jour optimiste). */
export function StatusPicker({ courseId, learnerId, learnerName, current, disabled }: { courseId: string; learnerId: string; learnerName: string; current: string | null; disabled?: boolean }) {
  const [optimistic, setOptimistic] = useOptimistic(current);
  const [pending, start] = useTransition();
  const push = useToast();
  const router = useRouter();
  return (
    <div className="row g4" role="radiogroup" aria-label={`Statut de ${learnerName}`} aria-busy={pending}>
      {STATUSES.map((s) => {
        const on = optimistic === s.key;
        return (
          <button
            key={s.key}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => {
              if (on) return;
              start(async () => {
                setOptimistic(s.key);
                const res = await setAttendance(courseId, learnerId, s.key);
                if (res && !res.ok) push({ tone: "error", title: res.message });
                router.refresh();
              });
            }}
            className="btn btn-sm"
            style={{ height: 28, padding: "0 9px", fontSize: 12, ...(on ? s.on : { color: "var(--text-3)" }) }}
          >
            {s.label}
          </button>
        );
      })}
    </div>
  );
}

type QrState = { svg: string; url: string; expiresAt: number; window: string; signed: number } | null;

/** Projection du QR code dynamique (renouvelé toutes les 30 s), avec plein écran. */
export function QrProjector({ courseId, title, subtitle, expected }: { courseId: string; title: string; subtitle: string; expected: number }) {
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState<QrState>(null);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState(30);
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const qrRef = useRef<QrState>(null);
  const loading = useRef(false);
  const load = useCallback(async () => {
    if (loading.current) return;
    loading.current = true;
    try {
      const res = await fetch(`/app/emargement/qr/${courseId}`, { cache: "no-store" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "QR code indisponible.");
      const data = (await res.json()) as QrState;
      qrRef.current = data;
      setQr(data);
      setLeft(data ? Math.max(0, Math.ceil((data.expiresAt - Date.now()) / 1000)) : 30);
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      loading.current = false;
    }
  }, [courseId]);

  useEffect(() => {
    if (!open) return;
    void load();
    const tick = setInterval(() => {
      const q = qrRef.current;
      const remaining = q ? Math.max(0, Math.ceil((q.expiresAt - Date.now()) / 1000)) : 30;
      setLeft(remaining);
      if (q && remaining <= 0) void load();
    }, 1000);
    return () => clearInterval(tick);
  }, [open, load]);

  const close = () => { setOpen(false); router.refresh(); };

  return (
    <>
      <button type="button" className={buttonClass("default", "sm")} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <QrCode className="i i-sm" />Projeter le QR code
      </button>
      <Modal open={open} onClose={close} width={720} title="QR code d'émargement" description={`${title} · ${subtitle}`}>
        <div ref={box} className="col g16" style={{ alignItems: "center", background: "var(--bg)", padding: 8 }}>
          {error ? <p className="small c-rouge" role="alert">{error}</p> : null}
          {qr ? (
            <>
              {qr.window !== "ouvert" ? (
                <div className="alert alert-roi small" style={{ width: "100%" }}>
                  {qr.window === "avant" ? "L'émargement ouvrira 15 minutes avant le début du cours : les apprenants qui scannent maintenant verront un message d'attente." : qr.window === "apres" ? "Le cours est terminé : les scans sont refusés. Utilisez la saisie manuelle." : "Ce cours est annulé."}
                </div>
              ) : null}
              <div aria-label="QR code à scanner avec le téléphone" role="img" style={{ width: "min(420px, 70vw)", aspectRatio: "1", padding: 12, borderRadius: 16, border: "1px solid var(--line)", background: "#fff" }} dangerouslySetInnerHTML={{ __html: qr.svg }} />
              <div className="row g16 wrap small" style={{ justifyContent: "center" }}>
                <span className="row g6"><RefreshCw className="i i-sm" />Nouveau code dans <span className="strong num">{left} s</span></span>
                <span><span className="strong num">{qr.signed}</span> <span className="muted">/ {expected} présents émargés</span></span>
              </div>
              <p className="xs faint" style={{ textAlign: "center", maxWidth: 460 }}>
                Scannez avec l&apos;appareil photo de votre téléphone puis connectez-vous à votre espace trame. Le code change toutes les 30 secondes : une photo transmise à une personne absente ne fonctionne pas.
              </p>
            </>
          ) : !error ? <div className="row g8 small muted"><Spinner />Génération du QR code…</div> : null}
        </div>
        <div className="row g8" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={() => void load()}><RefreshCw className="i i-sm" />Régénérer</button>
          <button type="button" className="btn btn-primary" onClick={() => box.current?.requestFullscreen?.()}><Expand className="i i-sm" />Plein écran</button>
        </div>
      </Modal>
    </>
  );
}

/** Message à l'employeur pour des absences non justifiées (avec brouillon Boost). */
export function EmployerNotifyButton({ learnerId, learnerName, to, absences, subject, body, label = "Prévenir l'employeur", variant = "default" }: {
  learnerId: string;
  learnerName: string;
  to: string;
  absences: { id: string; label: string }[];
  subject: string;
  body: string;
  label?: string;
  variant?: "default" | "primary";
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(body);
  const [drafting, start] = useTransition();
  const push = useToast();
  const router = useRouter();
  const draft = () => start(async () => {
    const res = await draftEmployerMessage(learnerId, absences.map((a) => a.label));
    if (res?.ok && typeof res.data === "string" && res.data.trim()) { setText(res.data.trim()); push({ tone: "boost", title: res.message }); }
    else if (res) push({ tone: "error", title: res.message });
  });
  return (
    <>
      <button type="button" className={buttonClass(variant, "sm")} onClick={() => { setText(body); setOpen(true); }} aria-haspopup="dialog">
        <Mail className="i i-sm" />{label}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} width={620} title={`Prévenir l'employeur de ${learnerName}`} description="L'envoi est tracé : la date de notification est enregistrée sur chaque absence (preuve Qualiopi, indicateur 12).">
        <ActionForm action={notifyEmployer} onSuccess={() => { setOpen(false); router.refresh(); }}>
          <input type="hidden" name="learnerId" value={learnerId} />
          <Field label="Destinataire" htmlFor="emp-to" hint={to ? undefined : "Aucune adresse connue pour l'employeur : saisissez-la."}>
            <input id="emp-to" name="to" type="email" className="input" defaultValue={to} required />
          </Field>
          <fieldset className="col g6" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="label" style={{ marginBottom: 6 }}>Absences concernées</legend>
            {absences.map((a) => (
              <label key={a.id} className="check small"><input type="checkbox" name="attendanceIds" value={a.id} defaultChecked /> {a.label}</label>
            ))}
          </fieldset>
          <Field label="Objet" htmlFor="emp-subject"><input id="emp-subject" name="subject" className="input" defaultValue={subject} required /></Field>
          <div className="field">
            <div className="row between">
              <label className="label" htmlFor="emp-body">Message</label>
              <button type="button" className="btn btn-sm btn-soft-mauve" onClick={draft} disabled={drafting}>
                {drafting ? <Spinner /> : <Zap className="i i-sm" />}Rédiger avec Boost
              </button>
            </div>
            <textarea id="emp-body" name="body" className="textarea" rows={9} value={text} onChange={(e) => setText(e.target.value)} required />
          </div>
          <ModalFooter onCancel={() => setOpen(false)} submitLabel="Envoyer l'e-mail" />
        </ActionForm>
      </Modal>
    </>
  );
}
