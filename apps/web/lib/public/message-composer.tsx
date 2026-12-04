"use client";
import { Button } from "@trame/ui";
import { Send } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { sendPortalMessage, type SendMessageState } from "./message-actions";

export function MessageComposer({ threadKey, path, placeholder = "Écrire à l'équipe du centre…" }: { threadKey: string; path: string; placeholder?: string }) {
  const [state, action, pending] = useActionState<SendMessageState, FormData>(sendPortalMessage, { ok: false });
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="col g6">
      <input type="hidden" name="threadKey" value={threadKey} />
      <input type="hidden" name="path" value={path} />
      <div className="row g8" style={{ alignItems: "flex-end" }}>
        <label htmlFor={`msg-${threadKey}`} className="sr-only">Écrire un message</label>
        <textarea
          id={`msg-${threadKey}`} name="body" className="textarea" rows={2} required maxLength={4000}
          placeholder={placeholder} style={{ minHeight: 44 }}
          onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); ref.current?.requestSubmit(); } }}
        />
        <Button type="submit" variant="primary" icon={Send} iconOnly aria-label="Envoyer" loading={pending} />
      </div>
      {state.error ? <span className="hint c-rouge" role="alert">{state.error}</span> : <span className="hint">Ctrl + Entrée pour envoyer.</span>}
    </form>
  );
}
