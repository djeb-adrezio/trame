"use client";
/** Briques interactives de la page Support : filtres, réponse, actions rapides. */
import { Button } from "@trame/ui";
import { Check, RotateCcw, Send, UserCheck, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { ActionButton, type Result } from "@/components/ui";
import { useToast } from "@/components/toast";

/** Liste déroulante qui soumet son formulaire GET à chaque changement. */
export function AutoSelect({ name, label, value, options, width = 170 }: { name: string; label: string; value: string; options: { value: string; label: string }[]; width?: number }) {
  return (
    <select name={name} aria-label={label} defaultValue={value} className="select" style={{ width, height: 32 }}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function QuickActions({ take, resolve, reopen }: { take?: () => Promise<Result>; resolve?: () => Promise<Result>; reopen?: () => Promise<Result> }) {
  return (
    <>
      {take ? <ActionButton action={take} icon={UserCheck}>Prendre en charge</ActionButton> : null}
      {resolve ? <ActionButton action={resolve} variant="emeraude" icon={Check}>Résoudre</ActionButton> : null}
      {reopen ? <ActionButton action={reopen} icon={RotateCcw}>Rouvrir</ActionButton> : null}
    </>
  );
}

/** Zone de réponse : message public (e-mail facultatif) ou note interne, brouillon Boost. */
export function ReplyBox({ reply, suggest, authorEmail, authorName }: {
  reply: (fd: FormData) => Promise<Result>;
  suggest: () => Promise<Result>;
  authorEmail: string | null;
  authorName: string;
}) {
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [notify, setNotify] = useState(!!authorEmail);
  const [pending, start] = useTransition();
  const [drafting, startDraft] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const id = useId();

  return (
    <form ref={formRef} className="col g12"
      action={(fd) => start(async () => {
        const r = await reply(fd);
        toast.result(r);
        if (r.ok) { setBody(""); setInternal(false); setNotify(!!authorEmail); router.refresh(); }
      })}>
      <div className="boost">
        <div className="row between g8 wrap">
          <div className="boost-h"><span className="boost-mark"><Zap className="i" /></span>Réponse proposée par Boost</div>
          <Button type="button" variant="mauve" size="sm" icon={Zap} loading={drafting}
            onClick={() => startDraft(async () => {
              const r = await suggest();
              toast.result(r);
              const text = r.ok && r.data && typeof r.data === "object" && "text" in r.data ? String((r.data as { text: string }).text) : "";
              if (text) { setBody(text); setInternal(false); }
            })}>
            {body ? "Proposer une autre réponse" : "Proposer une réponse"}
          </Button>
        </div>
        <p className="xs" style={{ color: "var(--text-3)" }}>Boost rédige un brouillon à partir des messages publics du fil (jamais des notes internes). Rien n’est envoyé sans votre relecture.</p>
      </div>

      <div className="field">
        <label className="label" htmlFor={`${id}-body`}>{internal ? "Note interne (invisible pour le client)" : "Votre réponse"}</label>
        <textarea id={`${id}-body`} name="body" className="textarea" rows={6} value={body} onChange={(e) => setBody(e.target.value)} required minLength={2} maxLength={5000}
          placeholder={internal ? "Contexte, diagnostic, piste de correction… visible uniquement par l’équipe trame." : `Écrire une réponse à ${authorName}…`}
          style={internal ? { borderStyle: "dashed", background: "var(--bg-2)" } : undefined} />
      </div>
      <div className="row between g12 wrap">
        <div className="row g16 wrap">
          <label className="check small"><input type="checkbox" name="internal" checked={internal} onChange={(e) => setInternal(e.target.checked)} />Note interne</label>
          <label className="check small" title={authorEmail ? undefined : "L’auteur n’a pas de compte relié avec une adresse e-mail."} style={{ opacity: internal || !authorEmail ? 0.55 : 1 }}>
            <input type="checkbox" name="notify" checked={notify && !internal && !!authorEmail} disabled={internal || !authorEmail} onChange={(e) => setNotify(e.target.checked)} />
            {authorEmail ? <>Prévenir par e-mail ({authorEmail})</> : <>E-mail indisponible (aucun compte relié)</>}
          </label>
        </div>
        <Button type="submit" variant={internal ? "default" : "primary"} size="sm" icon={Send} loading={pending} disabled={body.trim().length < 2}>
          {internal ? "Ajouter la note" : "Envoyer"}
        </Button>
      </div>
    </form>
  );
}
