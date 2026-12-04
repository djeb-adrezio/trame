"use client";
import { Avatar, BoostMark, cn, Spinner } from "@trame/ui";
import { ArrowRight, Check, CircleCheck, Copy, ExternalLink, MessageSquarePlus, PencilLine, RotateCcw, Send, Square, Trash2, X, Zap } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { BoostActionResult, BoostField, BoostLink, BoostProposal, BoostStreamEvent } from "@/lib/api/types";
import { useToast } from "../../_components/toaster";

export type Suggestion = { title: string; detail: string; href: string; prompt: string };
type CardStatus = "pending" | "done" | "cancelled";
type Card = BoostProposal & { status: CardStatus; result?: BoostActionResult };
type Msg = { role: "user" | "assistant"; content: string; fallback?: boolean; steps?: string[]; cards?: Card[]; links?: BoostLink[] };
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

/** Texte transmis au modèle pour un message de Boost : réponse + état des cartes d'action. */
function forModel(m: Msg): string {
  const notes = (m.cards ?? []).map((c) => {
    const state = c.status === "done" ? (c.result?.ok ? `confirmée et exécutée (${c.result.message})` : "confirmée mais en échec") : c.status === "cancelled" ? "annulée par l'utilisateur" : "en attente de confirmation";
    return `[Carte « ${c.title} » : ${c.summary} — ${state}]`;
  });
  return [m.content, ...notes].filter(Boolean).join("\n\n").slice(0, 6000) || "(carte d'action)";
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

/** Valeur lisible d'un champ dans le résumé de la carte. */
function shown(f: BoostField, value: string) {
  if (!value) return "";
  if (f.options) return f.options.find((o) => o.value === value)?.label ?? f.display ?? value;
  return f.display && f.value === value ? f.display : value;
}

/**
 * Carte d'action proposée par Boost. Rien n'est exécuté avant « Confirmer ».
 * « Modifier » ouvre le formulaire prérempli dans la carte ; « Annuler » l'écarte.
 */
function ActionCard({ card, disabled, onChange }: { card: Card; disabled: boolean; onChange: (patch: Partial<Card>) => void }) {
  const [editing, setEditing] = useState(card.status === "pending" && card.missing.length > 0);
  const [values, setValues] = useState<Record<string, string>>(() => Object.fromEntries(card.fields.map((f) => [f.key, card.args[f.key] ?? f.value ?? ""])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; fields?: Record<string, string>; conflict?: boolean } | null>(null);
  const toast = useToast();
  const uid = useId();

  const missing = card.fields.filter((f) => f.required && !values[f.key]?.trim()).map((f) => f.label);

  const confirm = async (force = false) => {
    if (missing.length) { setEditing(true); setError({ message: `À compléter : ${missing.join(", ")}.` }); return; }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/app/boost/api/action", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: card.tool, args: { ...values, ...(force ? { forcer: "true" } : {}) } }),
      });
      const r = (await res.json().catch(() => ({ ok: false, message: "Réponse illisible du serveur." }))) as BoostActionResult;
      if (r.ok) {
        toast({ tone: "succes", title: r.message });
        onChange({ status: "done", result: r, args: values });
        setEditing(false);
      } else {
        setError({ message: r.message, fields: r.fieldErrors, conflict: r.conflict });
        if (r.fieldErrors && Object.keys(r.fieldErrors).length) setEditing(true);
      }
    } catch {
      setError({ message: "Connexion impossible. Réessayez dans un instant." });
    } finally {
      setBusy(false);
    }
  };

  const filled = card.fields.filter((f) => values[f.key]);
  const done = card.status === "done";
  const cancelled = card.status === "cancelled";

  return (
    <div className={cn("card-sunk col g10 anim-pop")} style={{ background: "var(--bg)", border: `1px solid ${done ? "var(--emeraude-line)" : "var(--line)"}`, opacity: cancelled ? 0.6 : 1 }} aria-label={`Action proposée : ${card.title}`}>
      <div className="row between g10" style={{ alignItems: "flex-start" }}>
        <div className="row g10" style={{ minWidth: 0, alignItems: "flex-start" }}>
          <span className={cn("ic-box", done ? "ic-soft-emeraude" : "ic-soft-mauve")} style={{ width: 30, height: 30, borderRadius: 8, flex: "none" }}>
            {done ? <CircleCheck className="i i-sm" /> : <Zap className="i i-sm" />}
          </span>
          <div className="col" style={{ minWidth: 0 }}>
            <span className="small strong">{card.title}</span>
            <span className="xs muted">{card.summary}</span>
          </div>
        </div>
        {done ? <span className="badge badge-emeraude">Fait</span> : cancelled ? <span className="badge badge-outline">Annulée</span> : <span className="badge badge-mauve">À confirmer</span>}
      </div>
      {card.warning && card.status === "pending" ? <p className="xs" role="note" style={{ margin: 0, color: "var(--rouge-ink)" }}>{card.warning}</p> : null}

      {editing && card.status === "pending" ? (
        <form className="col g10 anim-rise" onSubmit={(e) => { e.preventDefault(); void confirm(); }}>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 10 }}>
            {card.fields.map((f) => {
              const id = `${uid}-${f.key}`;
              const err = error?.fields?.[f.key];
              const common = { id, name: f.key, value: values[f.key] ?? "", disabled: busy || f.readOnly, required: f.required, onChange: (e: { target: { value: string } }) => setValues((v) => ({ ...v, [f.key]: e.target.value })) };
              return (
                <div key={f.key} className="field" style={f.type === "textarea" ? { gridColumn: "1 / -1" } : undefined}>
                  <label className="label" htmlFor={id}>{f.label}{f.required ? " *" : ""}</label>
                  {f.readOnly ? (
                    <input className="input" id={id} value={f.display ?? values[f.key] ?? ""} disabled readOnly />
                  ) : f.type === "select" && f.options ? (
                    <select className="select" {...common}>
                      <option value="">{f.required ? "Choisir…" : "Non renseigné"}</option>
                      {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  ) : f.type === "textarea" ? (
                    <textarea className="textarea" rows={6} {...common} />
                  ) : (
                    <input className="input" type={f.type === "number" ? "number" : f.type} {...common} />
                  )}
                  {err ? <span className="hint c-rouge">{err}</span> : null}
                </div>
              );
            })}
          </div>
        </form>
      ) : filled.length ? (
        <dl className="grid xs" style={{ gridTemplateColumns: "minmax(110px, auto) 1fr", gap: "4px 12px", margin: 0 }}>
          {filled.map((f) => (
            <div key={f.key} style={{ display: "contents" }}>
              <dt className="muted">{f.label}</dt>
              <dd style={{ margin: 0, whiteSpace: f.type === "textarea" ? "pre-wrap" : undefined, maxHeight: f.type === "textarea" ? 160 : undefined, overflow: "auto" }}>{shown(f, values[f.key]!)}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      {error ? <p className="small c-rouge" role="alert">{error.message}</p> : null}
      {done && card.result ? (
        <div className="row g8 wrap anim-rise" style={{ alignItems: "center" }}>
          <span className="small c-emeraude row g6" style={{ alignItems: "center" }}><Check className="i i-sm" />{card.result.message}</span>
          {card.result.href ? <Link className="btn btn-sm" href={card.result.href}>Ouvrir<ArrowRight className="i i-sm" /></Link> : null}
        </div>
      ) : null}

      {card.status === "pending" ? (
        <div className="row g8 wrap">
          <button type="button" className="btn btn-sm btn-primary" disabled={busy || disabled} aria-busy={busy} onClick={() => void confirm()}>
            {busy ? <Spinner /> : <Check className="i i-sm" />}{busy ? "Exécution…" : `Confirmer${card.confirmLabel ? ` : ${card.confirmLabel.toLowerCase()}` : ""}`}
          </button>
          {error?.conflict ? <button type="button" className="btn btn-sm" disabled={busy} onClick={() => void confirm(true)}>Planifier malgré le conflit</button> : null}
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
            <PencilLine className="i i-sm" />{editing ? "Fermer le formulaire" : "Modifier"}
          </button>
          <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => onChange({ status: "cancelled" })}><X className="i i-sm" />Annuler</button>
          {card.formHref ? <Link className="btn btn-sm btn-ghost" href={card.formHref} style={{ marginLeft: "auto" }}>Formulaire complet<ExternalLink className="i i-sm" /></Link> : null}
        </div>
      ) : null}
    </div>
  );
}

export function BoostChat({ storageKey, userName, orgName, chips, actions, initialQuestion, canAct }: {
  storageKey: string; userName: string; orgName: string; chips: string[]; actions: Suggestion[]; initialQuestion: string | null; canAct: boolean;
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
  const last = messages[messages.length - 1];
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "end" }); }, [messages.length, last?.content, last?.cards?.length, last?.steps?.length, reduce]);

  /** Met à jour une carte d'action (statut, résultat) dans la conversation enregistrée. */
  const patchCard = useCallback((convId: string, msgIndex: number, cardId: string, patch: Partial<Card>) => {
    const list = load(storageKey);
    const c = list.find((x) => x.id === convId);
    if (!c) return;
    const msgs = c.messages.map((m, i) => (i === msgIndex ? { ...m, cards: (m.cards ?? []).map((k) => (k.id === cardId ? { ...k, ...patch } : k)) } : m));
    save([{ ...c, messages: msgs, updatedAt: Date.now() }, ...list.filter((x) => x.id !== convId)]);
  }, [save, storageKey]);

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
    const steps: string[] = [];
    const cards: Card[] = [];
    const links: BoostLink[] = [];
    const write = (done = false) => {
      const list = load(storageKey);
      const c = list.find((x) => x.id === id) ?? conv;
      const empty = done && !answer && !cards.length && !links.length;
      const msgs: Msg[] = [...history, { role: "assistant", content: empty ? "Boost n'a pas pu répondre." : answer, fallback, steps: [...steps], cards: [...cards], links: [...links] }];
      save([{ ...c, messages: msgs, updatedAt: Date.now() }, ...list.filter((x) => x.id !== id)]);
    };
    const onEvent = (ev: BoostStreamEvent) => {
      if (ev.t === "text") answer += ev.d;
      else if (ev.t === "step") steps.push(ev.label);
      else if (ev.t === "proposal") cards.push({ ...ev.p, status: "pending" });
      else if (ev.t === "link") { if (!links.some((l) => l.href === ev.l.href)) links.push(ev.l); }
      else if (ev.t === "done") fallback = fallback || !!ev.fallback;
      else if (ev.t === "error") answer += `${answer ? "\n\n" : ""}_${ev.message}_`;
    };
    try {
      const res = await fetch("/app/boost/api", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history.slice(-12).map((m) => ({ role: m.role, content: m.role === "assistant" ? forModel(m) : m.content.slice(0, 4000) })) }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: "Boost est indisponible." }));
        throw new Error((err as { error?: string }).error ?? "Boost est indisponible.");
      }
      fallback = res.headers.get("X-Boost-Fallback") === "1";
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const l of lines) {
          if (!l.trim()) continue;
          try { onEvent(JSON.parse(l) as BoostStreamEvent); } catch { /* ligne incomplète ignorée */ }
        }
        write();
      }
      if (buf.trim()) { try { onEvent(JSON.parse(buf) as BoostStreamEvent); } catch { /* ignorée */ } }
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
        <header className="row between g10" style={{ padding: "14px 20px", borderBottom: "1px solid var(--line)", background: "var(--glass, var(--bg))", backdropFilter: "saturate(180%) blur(16px)", borderRadius: "14px 14px 0 0" }}>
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
              <div className="boost anim-rise">
                <div className="boost-h"><BoostMark />Bonjour {userName.split(/\s+/)[0]}, que puis-je faire pour vous ?</div>
                <p className="small" style={{ color: "var(--text-2)" }}>
                  Je connais la réglementation de la formation professionnelle (apprentissage, Qualiopi, CPF, OPCO) et les données de votre espace.
                  {canAct ? " Je peux aussi agir pour vous : créer une entreprise, une formation, une candidature, planifier un cours, préparer un message… Je vous montre toujours l'action avant de l'exécuter : rien n'est fait sans votre confirmation." : " Je peux rechercher un dossier, lister les alertes et vous orienter vers le bon écran."}
                </p>
              </div>
              {actions.length ? (
                <div className="col g8">
                  <span className="eyebrow">Suggestions à partir de vos données</span>
                  {actions.map((a) => (
                    <div key={a.title} className="card-sunk row g12 wrap anim-rise" style={{ alignItems: "center", background: "var(--bg)" }}>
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
                        {m.steps?.length ? (
                          <div className="row g6 wrap" aria-label="Étapes de Boost">
                            {m.steps.map((s, k) => {
                              const running = streaming && i === messages.length - 1 && k === m.steps!.length - 1 && !m.content;
                              return <span key={k} className="badge badge-outline anim-rise row g4" style={{ alignItems: "center" }}>{running ? <Spinner /> : <Check className="i i-sm c-emeraude" />}{s}</span>;
                            })}
                          </div>
                        ) : null}
                        {m.content ? <RichText text={m.content} /> : !m.cards?.length ? <div className="col g8" aria-label="Boost rédige sa réponse">{[80, 64, 72].map((w, k) => <span key={k} className="skeleton" style={{ height: 12, width: `${w}%` }} />)}</div> : null}
                        {m.cards?.length ? (
                          <div className="col g10">
                            {m.cards.map((c) => <ActionCard key={c.id} card={c} disabled={streaming && i === messages.length - 1} onChange={(patch) => currentId && patchCard(currentId, i, c.id, patch)} />)}
                          </div>
                        ) : null}
                        {m.links?.length ? (
                          <div className="row g8 wrap">
                            {m.links.map((l) => <Link key={l.href} className="btn btn-sm btn-soft-mauve anim-pop" href={l.href}>{l.label}<ArrowRight className="i i-sm" /></Link>)}
                          </div>
                        ) : null}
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
            {chips.map((c) => (
              <button key={c} type="button" className="boost-chip" disabled={streaming}
                onClick={() => { if (c.endsWith("…")) { setInput(c.slice(0, -1)); inputRef.current?.focus(); } else void ask(c); }}>
                {c}
              </button>
            ))}
          </div>
          <form className="card" style={{ padding: 10, flexDirection: "row", alignItems: "flex-end", gap: 10, boxShadow: "var(--sh-2)" }} onSubmit={(e) => { e.preventDefault(); void ask(input); }}>
            <label htmlFor="boost-ask" className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Demander à Boost</label>
            <textarea id="boost-ask" ref={inputRef} className="textarea" rows={1} value={input} maxLength={4000}
              style={{ border: 0, minHeight: 44, maxHeight: 180, resize: "none", outline: "none" }}
              placeholder={canAct ? "Demandez à Boost : « Crée l'entreprise… », « Quels contrats ne sont pas déposés ? »…" : "Demandez à Boost : une synthèse, un point sur un dossier, une règle…"}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void ask(input); } }} />
            {streaming ? (
              <button type="button" className="btn btn-icon" aria-label="Arrêter la réponse" onClick={() => abortRef.current?.abort()}><Square className="i i-sm" /></button>
            ) : (
              <button type="submit" className="btn btn-mauve btn-icon" aria-label="Envoyer" disabled={!input.trim()}><Send className="i i-sm" /></button>
            )}
          </form>
          <span className="xs faint" style={{ textAlign: "center" }}>Boost peut se tromper : relisez avant de confirmer. Aucune action n'est exécutée ni aucun message envoyé sans votre validation.</span>
        </div>
      </section>
    </div>
  );
}
