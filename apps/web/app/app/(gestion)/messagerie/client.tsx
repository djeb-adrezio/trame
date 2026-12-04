"use client";
import { BoostMark, Field, Spinner } from "@trame/ui";
import { Send, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import type { ActionResult } from "@/lib/app/result";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { useToast } from "../../_components/toaster";

type Draft = (hint: string) => Promise<ActionResult<{ text: string; fallback: boolean }>>;

/** Marque le fil comme lu à l'ouverture. */
export function MarkRead({ action }: { action: () => Promise<ActionResult<unknown>> }) {
  const done = useRef(false);
  const router = useRouter();
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    void action().then(() => router.refresh());
  }, [action, router]);
  return null;
}

/** Zone de réponse d'un fil : canal, objet (e-mail), texte, rédaction Boost. */
export function Composer({ send, draft, canEmail, email, defaultSubject }: {
  send: (prev: ActionResult<unknown> | null, fd: FormData) => Promise<ActionResult<unknown>>;
  draft: Draft;
  canEmail: boolean;
  email: string | null;
  defaultSubject: string;
}) {
  const [channel, setChannel] = useState<"app" | "email">("app");
  const [body, setBody] = useState("");
  const [hint, setHint] = useState("");
  const [boostNote, setBoostNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <ActionForm action={send} className="col g8" onDone={(r) => { if (r.ok) { setBody(""); setBoostNote(null); } }}>
      <input type="hidden" name="channel" value={channel} />
      <div className="row g8 wrap">
        <div className="seg" role="tablist" aria-label="Canal d'envoi">
          <button type="button" role="tab" aria-selected={channel === "app"} className={channel === "app" ? "on" : undefined} onClick={() => setChannel("app")}>Messagerie trame</button>
          <button type="button" role="tab" aria-selected={channel === "email"} className={channel === "email" ? "on" : undefined} disabled={!canEmail} title={canEmail ? undefined : "Aucune adresse e-mail connue"} onClick={() => setChannel("email")}>E-mail</button>
        </div>
        <span className="xs faint">{channel === "email" ? `Envoyé à ${email}` : "Visible dans l'espace du destinataire"}</span>
      </div>
      {channel === "email" ? <input name="subject" className="input" aria-label="Objet de l'e-mail" defaultValue={defaultSubject} placeholder="Objet" /> : null}
      <textarea name="body" className="textarea" aria-label="Votre message" style={{ minHeight: 96 }} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Écrivez votre message…" />
      {boostNote ? <span className="xs c-mauve row g4"><Zap className="i i-sm" />{boostNote}</span> : null}
      <div className="row between g8 wrap">
        <div className="row g6 grow" style={{ minWidth: 220 }}>
          <input className="input" style={{ height: 30, fontSize: 12.5, maxWidth: 280 }} aria-label="Consigne pour Boost (facultatif)" placeholder="Consigne pour Boost (facultatif)" value={hint} onChange={(e) => setHint(e.target.value)} />
          <button type="button" className="btn btn-sm btn-soft-mauve" disabled={pending} onClick={() => start(async () => {
            const r = await draft(hint);
            if (r.ok && r.data) {
              setBody(r.data.text);
              setBoostNote(r.data.fallback ? "Boost est indisponible : un modèle de message a été inséré." : "Proposition de Boost : relisez avant d'envoyer.");
            } else if (!r.ok) toast({ tone: "erreur", title: "Boost n'a pas pu rédiger", body: r.error });
          })}>
            {pending ? <Spinner /> : <Zap className="i i-sm" />}Rédiger avec Boost
          </button>
        </div>
        <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Envoi…"><Send className="i i-sm" />Envoyer</SubmitButton>
      </div>
    </ActionForm>
  );
}

/** Formulaire de nouvelle campagne avec rédaction Boost. */
export function CampaignForm({ save, draft, audiences, max }: {
  save: (prev: ActionResult<unknown> | null, fd: FormData) => Promise<ActionResult<unknown>>;
  draft: (name: string, audience: string, hint: string) => Promise<ActionResult<{ text: string; fallback: boolean }>>;
  audiences: { key: string; label: string; count: number }[];
  max: number;
}) {
  const [name, setName] = useState("");
  const [audience, setAudience] = useState(audiences[0]?.key ?? "");
  const [body, setBody] = useState("");
  const [hint, setHint] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const toast = useToast();
  const n = audiences.find((a) => a.key === audience)?.count ?? 0;
  return (
    <ActionForm action={save} className="col g12">
      <Field label="Nom de la campagne" htmlFor="c-name"><input id="c-name" name="name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Portes ouvertes de février" /></Field>
      <Field label="Audience" htmlFor="c-aud" hint={`${n} destinataire${n > 1 ? "s" : ""} avec une adresse e-mail${n > max ? ` — envoi limité aux ${max} premiers` : ""}.`}>
        <select id="c-aud" name="audience" className="select" value={audience} onChange={(e) => setAudience(e.target.value)}>
          {audiences.map((a) => <option key={a.key} value={a.key}>{a.label} ({a.count})</option>)}
        </select>
      </Field>
      <Field label="Objet de l'e-mail" htmlFor="c-subject"><input id="c-subject" name="subject" className="input" placeholder="Venez découvrir nos formations" /></Field>
      <div className="boost" style={{ padding: 12, gap: 8 }}>
        <div className="row g8"><BoostMark /><span className="small strong c-mauve grow">Rédiger avec Boost</span></div>
        <div className="row g8">
          <input className="input grow" style={{ height: 32 }} aria-label="Consignes pour Boost" placeholder="Ton, date, informations à mentionner…" value={hint} onChange={(e) => setHint(e.target.value)} />
          <button type="button" className="btn btn-sm btn-mauve" disabled={pending} onClick={() => start(async () => {
            const r = await draft(name, audience, hint);
            if (r.ok && r.data) {
              if (r.data.text) setBody(r.data.text);
              setNote(r.data.fallback ? "Boost est indisponible pour le moment : rédigez le message vous-même." : "Proposition de Boost insérée : relisez-la avant l'envoi.");
            } else if (!r.ok) toast({ tone: "erreur", title: "Boost n'a pas pu rédiger", body: r.error });
          })}>{pending ? <Spinner /> : <Zap className="i i-sm" />}Proposer un texte</button>
        </div>
        {note ? <span className="xs" style={{ color: "var(--mauve-2)" }}>{note}</span> : null}
      </div>
      <Field label="Message" htmlFor="c-body"><textarea id="c-body" name="body" className="textarea" style={{ minHeight: 140 }} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
      <Field label="Programmer l'envoi (facultatif)" htmlFor="c-when" hint="Heure de La Réunion. Utilisé par le bouton « Programmer ».">
        <input id="c-when" name="scheduledAt" type="datetime-local" className="input" />
      </Field>
      <div className="row g8 wrap" style={{ justifyContent: "flex-end" }}>
        <SubmitButton className="btn" name="intent" value="brouillon">Enregistrer le brouillon</SubmitButton>
        <SubmitButton className="btn btn-roi" name="intent" value="programmer">Programmer</SubmitButton>
        <SubmitButton className="btn btn-primary" name="intent" value="envoyer" pendingLabel="Envoi en cours…" disabled={n === 0}>Envoyer maintenant</SubmitButton>
      </div>
    </ActionForm>
  );
}
