"use client";
import { Avatar, BoostMark, cn } from "@trame/ui";
import { ArrowRight, Check, Copy, MessageSquarePlus, RotateCcw, Send, Square, Trash2, Zap } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useToast } from "../../_components/toaster";

export type Suggestion = { title: string; detail: string; href: string; prompt: string };
type Msg = { role: "user" | "assistant"; content: string; fallback?: boolean };
type Conversation = { id: string; title: string; updatedAt: number; messages: Msg[] };

const MAX_CONV = 20;

function load(key: string): Conversation[] {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as Conversation[]) : []; } catch { return []; }
}
function dayLabel(ts: number) {
  const d = new Date(ts), now = new Date();
  const diff = Math.floor((new Date(now.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (diff <= 0) return "Aujourd'hui";
  if (diff === 1) return "Hier";
  return new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" }).format(d);
}

/** Rendu léger du texte de Boost : paragraphes, puces, **gras**. */
function RichText({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const inline = (s: string, k: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith("**") && p.endsWith("**") ? <strong key={`${k}-${i}`}>{p.slice(2, -2)}</strong> : <span key={`${k}-${i}`}>{p}</span>));
  const flush = (k: number) => { if (list.length) { blocks.push(<ul key={`ul-${k}`} style={{ margin: 0, paddingLeft: 20 }} className="col g4">{list.map((l, i) => <li key={i}>{inline(l, `li-${k}-${i}`)}</li>)}</ul>); list = []; } };
  text.split("\n").forEach((line, i) => {
    const m = line.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)$/);
    if (m) { list.push(m[1]!); return; }
    flush(i);
    if (line.trim()) blocks.push(<p key={`p-${i}`}>{inline(line.replace(/^#+\s*/, ""), `p-${i}`)}</p>);
  });
  flush(-1);
  return <div className="col g8 small" style={{ lineHeight: 1.6 }}>{blocks}</div>;
}

export function BoostChat({ storageKey, userName, orgName, chips, actions, initialQuestion }: {
  storageKey: string; userName: string; orgName: string; chips: string[]; actions: Suggestion[]; initialQuestion: string | null;
}) {
  const [convs, setConvs] = useState<Conversation[]>([]);
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const asked = useRef(false);
  const toast = useToast();
  const reduce = useReducedMotion();

  useEffect(() => { const c = load(storageKey); setConvs(c); }, [storageKey]);
  const save = useCallback((next: Conversation[]) => {
    const trimmed = next.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, MAX_CONV);
    setConvs(trimmed);
    try { localStorage.setItem(storageKey, JSON.stringify(trimmed)); } catch { /* stockage plein */ }
  }, [storageKey]);

  const current = convs.find((c) => c.id === currentId) ?? null;
  const messages = current?.messages ?? [];
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "end" }); }, [messages.length, messages[messages.length - 1]?.content, reduce]);

  const ask = useCallback(async (question: string, base?: Msg[]) => {
    const q = question.trim();
    if (!q || streaming) return;
    const id = currentId ?? crypto.randomUUID();
    const history: Msg[] = [...(base ?? messages), { role: "user", content: q }];
    let all = load(storageKey);
    const existing = all.find((c) => c.id === id);
    const conv: Conversation = existing ? { ...existing, messages: history, updatedAt: Date.now() } : { id, title: q.slice(0, 70), updatedAt: Date.now(), messages: history };
    all = [conv, ...all.filter((c) => c.id !== id)];
    save(all);
    setCurrentId(id);
    setInput("");
    setStreaming(true);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    let answer = "";
    let fallback = false;
    const write = (done = false) => {
      const list = load(storageKey);
      const c = list.find((x) => x.id === id) ?? conv;
      const msgs: Msg[] = [...history, { role: "assistant", content: answer || (done ? "Boost n'a pas pu répondre." : ""), fallback }];
      save([{ ...c, messages: msgs, updatedAt: Date.now() }, ...list.filter((x) => x.id !== id)]);
    };
    try {
      const res = await fetch("/app/boost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.slice(-12).map(({ role, content }) => ({ role, content: content.slice(0, 4000) })) }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: "Boost est indisponible." }));
        throw new Error((err as { error?: string }).error ?? "Boost est indisponible.");
      }
      fallback = res.headers.get("X-Boost-Fallback") === "1";
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        answer += dec.decode(value, { stream: true });
        write();
      }
      write(true);
    } catch (e) {
      if ((e as Error).name === "AbortError") { answer += answer ? "\n\n_(réponse interrompue)_" : "Réponse interrompue."; write(true); }
      else { toast({ tone: "erreur", title: "Boost n'a pas pu répondre", body: (e as Error).message }); answer = answer || "Désolé, je n'ai pas pu répondre. Réessayez dans un instant."; write(true); }
    } finally {
      setStreaming(false);
      abortRef.current = null;
      inputRef.current?.focus();
    }
  }, [currentId, messages, save, storageKey, streaming, toast]);

  useEffect(() => {
    if (initialQuestion && !asked.current) {
      asked.current = true;
      window.history.replaceState(null, "", "/app/boost"); // évite de reposer la question au rechargement
      void ask(initialQuestion, []);
    }
  }, [initialQuestion, ask]);

  const regenerate = () => {
    const lastUser = [...messages].reverse().findIndex((m) => m.role === "user");
    if (lastUser < 0) return;
    const idx = messages.length - 1 - lastUser;
    void ask(messages[idx]!.content, messages.slice(0, idx));
  };

  return (
    <div className="row g16" style={{ alignItems: "stretch", flexWrap: "wrap" }}>
      <aside className="card" aria-label="Conversations" style={{ flex: "1 1 240px", maxWidth: 300, padding: 14, gap: 10, alignSelf: "flex-start" }}>
        <button type="button" className="btn btn-mauve btn-block" onClick={() => { abortRef.current?.abort(); setCurrentId(null); setInput(""); inputRef.current?.focus(); }}>
          <MessageSquarePlus className="i i-sm" />Nouvelle demande
        </button>
        <span className="nav-sec" style={{ padding: "8px 4px 2px" }}>Récentes</span>
        {convs.length === 0 ? <p className="xs faint" style={{ padding: "0 4px" }}>Vos conversations restent sur cet appareil.</p> : null}
        <div className="col g2">
          {convs.map((c) => (
            <div key={c.id} className="row g4">
              <button type="button" className={cn("nav-item grow", c.id === currentId && "on")} onClick={() => setCurrentId(c.id)}
                style={{ flexDirection: "column", alignItems: "flex-start", gap: 0, padding: "8px 10px", minHeight: 0, border: 0, background: c.id === currentId ? "var(--bg-3)" : "none", cursor: "pointer", textAlign: "left", minWidth: 0 }}>
                <span className="small strong truncate" style={{ maxWidth: 200, color: "var(--text)" }}>{c.title}</span>
                <span className="xs faint">{dayLabel(c.updatedAt)}</span>
              </button>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Supprimer la conversation « ${c.title} »`} onClick={() => { save(convs.filter((x) => x.id !== c.id)); if (c.id === currentId) setCurrentId(null); }}>
                <Trash2 className="i i-sm" />
              </button>
            </div>
          ))}
        </div>
      </aside>

      <section className="card" style={{ flex: "999 1 520px", minWidth: 0, padding: 0, gap: 0, background: "var(--bg-2)", minHeight: "calc(100vh - 230px)" }} aria-label="Conversation avec Boost">
        <header className="row between g10" style={{ padding: "14px 20px", borderBottom: "1px solid var(--line)", background: "var(--bg)", borderRadius: "14px 14px 0 0" }}>
          <div className="row g10" style={{ minWidth: 0 }}>
            <span className="boost-mark" style={{ width: 28, height: 28, borderRadius: 9 }}><Zap className="i" /></span>
            <div className="col" style={{ minWidth: 0 }}>
              <span className="strong truncate">{current?.title ?? "Nouvelle demande"}</span>
              <span className="xs faint">Boost travaille uniquement sur les données de {orgName}</span>
            </div>
          </div>
        </header>

        <div className="col g16" style={{ flex: 1, padding: 24, overflowY: "auto", maxWidth: 880, width: "100%", margin: "0 auto" }} aria-live="polite">
          {messages.length === 0 ? (
            <div className="col g16">
              <div className="boost">
                <div className="boost-h"><BoostMark />Bonjour {userName.split(/\s+/)[0]}, que puis-je préparer pour vous ?</div>
                <p className="small" style={{ color: "var(--text-2)" }}>Je peux faire le point sur vos parcours, contrats, factures ou la préparation Qualiopi, et rédiger des messages que vous relirez avant envoi.</p>
              </div>
              {actions.length ? (
                <div className="col g8">
                  <span className="eyebrow">Suggestions à partir de vos données</span>
                  {actions.map((a) => (
                    <div key={a.title} className="card-sunk row g12 wrap" style={{ alignItems: "center", background: "var(--bg)" }}>
                      <span className="ic-box ic-soft-mauve" style={{ width: 30, height: 30, borderRadius: 8 }}><Zap className="i i-sm" /></span>
                      <div className="col grow" style={{ minWidth: 200 }}><span className="small strong">{a.title}</span><span className="xs muted">{a.detail}</span></div>
                      <button type="button" className="btn btn-sm btn-soft-mauve" onClick={() => void ask(a.prompt, [])}>Demander à Boost</button>
                      <Link className="btn btn-sm" href={a.href}>Ouvrir<ArrowRight className="i i-sm" /></Link>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {messages.map((m, i) => (
                <motion.div key={i} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.16 }}>
                  {m.role === "user" ? (
                    <div className="row g10" style={{ justifyContent: "flex-end", alignItems: "flex-start" }}>
                      <div className="card card-tight" style={{ maxWidth: 560, background: "var(--ink)", color: "var(--on-ink)", borderColor: "var(--ink)" }}><span className="small" style={{ whiteSpace: "pre-wrap" }}>{m.content}</span></div>
                      <Avatar name={userName} />
                    </div>
                  ) : (
                    <div className="row g10" style={{ alignItems: "flex-start" }}>
                      <span className="boost-mark" style={{ width: 30, height: 30, borderRadius: 9 }}><Zap className="i" /></span>
                      <div className="card grow" style={{ gap: 10, minWidth: 0 }}>
                        {m.content ? <RichText text={m.content} /> : <div className="col g8" aria-label="Boost rédige sa réponse">{[80, 64, 72].map((w, k) => <span key={k} className="skeleton" style={{ height: 12, width: `${w}%` }} />)}</div>}
                        {m.fallback ? <span className="badge badge-outline" style={{ alignSelf: "flex-start" }}>Réponse calculée sans IA</span> : null}
                        {m.content && !(streaming && i === messages.length - 1) ? (
                          <div className="row g4">
                            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Copier la réponse" onClick={async () => { await navigator.clipboard.writeText(m.content); setCopied(i); setTimeout(() => setCopied(null), 1500); }}>
                              {copied === i ? <Check className="i i-sm c-emeraude" /> : <Copy className="i i-sm" />}
                            </button>
                            {i === messages.length - 1 ? <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Régénérer la réponse" onClick={regenerate}><RotateCcw className="i i-sm" /></button> : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
          )}
          <div ref={endRef} />
        </div>

        <div className="col g10" style={{ padding: "0 24px 20px", maxWidth: 880, width: "100%", margin: "0 auto" }}>
          <div className="row g8 wrap">
            {chips.map((c) => <button key={c} type="button" className="boost-chip" disabled={streaming} onClick={() => void ask(c)}>{c}</button>)}
          </div>
          <form className="card" style={{ padding: 10, flexDirection: "row", alignItems: "flex-end", gap: 10, boxShadow: "var(--sh-2)" }} onSubmit={(e) => { e.preventDefault(); void ask(input); }}>
            <label htmlFor="boost-ask" className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Demander à Boost</label>
            <textarea id="boost-ask" ref={inputRef} className="textarea" rows={1} value={input} maxLength={4000}
              style={{ border: 0, minHeight: 44, maxHeight: 180, resize: "none", outline: "none" }}
              placeholder="Demandez à Boost : une synthèse, une relance, un point sur un dossier…"
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void ask(input); } }} />
            {streaming ? (
              <button type="button" className="btn btn-icon" aria-label="Arrêter la réponse" onClick={() => abortRef.current?.abort()}><Square className="i i-sm" /></button>
            ) : (
              <button type="submit" className="btn btn-mauve btn-icon" aria-label="Envoyer" disabled={!input.trim()}><Send className="i i-sm" /></button>
            )}
          </form>
          <span className="xs faint" style={{ textAlign: "center" }}>Boost peut se tromper : relisez avant d'envoyer ou de publier. Rien n'est envoyé sans votre validation.</span>
        </div>
      </section>
    </div>
  );
}
