"use client";
import { initiales } from "@trame/core";
import { BoostMark, Button, Spinner } from "@trame/ui";
import { Copy, Send, Zap } from "lucide-react";
import { useEffect, useRef, useState, useTransition } from "react";
import { askBoost, type BoostTurn } from "./actions";

const SUGGESTIONS = [
  "Quel est mon prochain cours ?",
  "Où en est ma moyenne ?",
  "Ai-je des absences à justifier ?",
  "Que dois-je faire pour mon livret ?",
];

export function BoostChat({ userName, firstName }: { userName: string; firstName: string }) {
  const [turns, setTurns] = useState<BoostTurn[]>([]);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [turns, pending]);

  const ask = (q: string) => {
    const question = q.trim();
    if (!question || pending) return;
    const history = turns;
    setTurns((t) => [...t, { role: "user", text: question }]);
    setText("");
    start(async () => {
      try {
        const answer = await askBoost(history, question);
        setTurns((t) => [...t, answer]);
      } catch {
        setTurns((t) => [...t, { role: "boost", text: "Boost est momentanément indisponible. Réessayez dans un instant.", fallback: true }]);
      }
    });
  };

  return (
    <div className="col g16" style={{ maxWidth: 880, width: "100%" }}>
      <div className="col g16" aria-live="polite" aria-label="Conversation avec Boost">
        {!turns.length ? (
          <div className="boost">
            <div className="boost-h"><BoostMark />Bonjour {firstName}, je suis Boost.</div>
            <p className="small" style={{ color: "var(--text-2)" }}>Je connais votre planning, vos notes, votre assiduité et votre livret. Posez-moi une question sur votre parcours : je ne vois que vos propres données.</p>
          </div>
        ) : null}
        {turns.map((t, i) => t.role === "user" ? (
          <div key={i} className="row g10" style={{ justifyContent: "flex-end", alignItems: "flex-end" }}>
            <div className="card card-tight" style={{ maxWidth: 560, background: "var(--ink)", color: "var(--on-ink)", borderColor: "var(--ink)" }}><span className="small" style={{ whiteSpace: "pre-wrap" }}>{t.text}</span></div>
            <span className="avatar" aria-hidden="true">{initiales(userName)}</span>
          </div>
        ) : (
          <div key={i} className="row g10" style={{ alignItems: "flex-start" }}>
            <span className="boost-mark" style={{ width: 30, height: 30, borderRadius: 9 }} aria-hidden="true"><Zap className="i" /></span>
            <div className="card grow" style={{ gap: 10 }}>
              <p className="small" style={{ whiteSpace: "pre-wrap" }}>{t.text}</p>
              <div className="row between g8 wrap">
                <span className="xs faint">{t.fallback ? "Réponse générée sans IA à partir de vos données." : "Réponse de Boost à partir de vos données trame."}</span>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Copier la réponse" onClick={() => navigator.clipboard?.writeText(t.text)}><Copy className="i i-sm" aria-hidden="true" /></button>
              </div>
            </div>
          </div>
        ))}
        {pending ? (
          <div className="row g10" style={{ alignItems: "center" }}>
            <span className="boost-mark" style={{ width: 30, height: 30, borderRadius: 9 }} aria-hidden="true"><Zap className="i" /></span>
            <span className="small c-mauve row g8"><Spinner />Boost consulte votre parcours…</span>
          </div>
        ) : null}
        <div ref={end} />
      </div>

      <div className="col g10">
        <div className="row g8 wrap">
          {SUGGESTIONS.map((s) => <button key={s} type="button" className="boost-chip" onClick={() => ask(s)} disabled={pending}>{s}</button>)}
        </div>
        <form className="card" style={{ padding: 10, flexDirection: "row", alignItems: "flex-end", gap: 10, boxShadow: "var(--sh-2)" }}
          onSubmit={(e) => { e.preventDefault(); ask(text); }}>
          <label htmlFor="ask" className="sr-only">Demander à Boost</label>
          <textarea id="ask" className="textarea" style={{ border: 0, minHeight: 44, resize: "none" }} maxLength={1000} value={text}
            onChange={(e) => setText(e.target.value)} placeholder="Demandez à Boost : mon planning, mes notes, mes absences…"
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); ask(text); } }} />
          <Button type="submit" variant="mauve" icon={Send} iconOnly aria-label="Envoyer la question" loading={pending} disabled={!text.trim()} />
        </form>
        <span className="xs faint" style={{ textAlign: "center" }}>Boost peut se tromper : en cas de doute, vérifiez auprès de la scolarité.</span>
      </div>
    </div>
  );
}
