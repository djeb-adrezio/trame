"use client";
import { depuis, roleLabel } from "@trame/core";
import { Avatar, cn, Spinner } from "@trame/ui";
import {
  AlertTriangle, ArrowRight, Bell, BookOpen, Briefcase, Building2, Check, CheckCheck, CornerDownLeft, GraduationCap, Info, LogOut, Megaphone, School, Search, Settings2, Zap,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { authClient } from "@/lib/auth-client";
import type { NavSection } from "@/lib/app/nav";
import { markNotificationsRead, searchAll, type SearchHit } from "../actions";
import { Popover } from "./popover";
import { QuickNewButton } from "./quick-new";

export type NotificationItem = { id: string; kind: string; title: string; body: string | null; href: string | null; readAt: string | null; createdAt: string };

export function Topbar({ user, role, notifications, nav }: {
  user: { name: string; email: string };
  role: string;
  notifications: NotificationItem[];
  nav: NavSection[];
}) {
  return (
    <header className="topbar">
      <CommandPalette nav={nav} />
      <div className="row g8 ml-auto">
        <QuickNewButton />
        <Link href="/app/boost" className="btn btn-soft-mauve btn-sm h-9">
          <Zap className="i i-sm" />Demander à Boost
        </Link>
        <Notifications items={notifications} />
        <UserMenu user={user} role={role} />
      </div>
    </header>
  );
}

/* ---------- Recherche globale (⌘K) ---------- */
const KIND_ICON = { apprenant: GraduationCap, entreprise: Building2, contrat: Briefcase, formation: BookOpen, session: School, offre: Megaphone } as const;
const KIND_LABEL = { apprenant: "Apprenants", entreprise: "Entreprises", contrat: "Contrats", formation: "Formations", session: "Promotions et sessions", offre: "Offres d'alternance" } as const;
const PLACEHOLDER = "Rechercher un apprenant, une entreprise, un contrat, une promotion, une page…";
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function CommandPalette({ nav }: { nav: NavSection[] }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [active, setActive] = useState(0);
  const [pending, start] = useTransition();
  const [mounted, setMounted] = useState(false);
  const [mac, setMac] = useState(false);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const reduce = useReducedMotion();
  useEffect(() => { setMounted(true); setMac(/Mac|iPhone|iPad/.test(navigator.platform)); }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((v) => !v); }
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (open) { setTimeout(() => inputRef.current?.focus(), 20); } else { setQ(""); setHits([]); setActive(0); }
  }, [open]);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setHits([]); return; }
    const t = setTimeout(() => start(async () => { setHits(await searchAll(term)); setActive(0); }), 180);
    return () => clearTimeout(t);
  }, [q]);

  const pages = useMemo(() => {
    const term = fold(q.trim());
    const all = nav.flatMap((s) => s.items.map((i) => ({ ...i, section: s.title })));
    return term ? all.filter((i) => fold(i.label).includes(term) || fold(i.section).includes(term)).slice(0, 8) : all;
  }, [nav, q]);
  const results = useMemo(() => [
    ...hits.map((h) => ({ key: `${h.kind}-${h.id}`, group: KIND_LABEL[h.kind], title: h.title, sub: h.sub, href: h.href, icon: KIND_ICON[h.kind] })),
    ...pages.map((p) => ({ key: `page-${p.key}`, group: "Aller à", title: p.label, sub: p.section, href: p.href, icon: ArrowRight })),
  ], [hits, pages]);

  const activeKey = results[active]?.key;
  useEffect(() => {
    if (activeKey) document.getElementById(`cmdk-${activeKey}`)?.scrollIntoView({ block: "nearest" });
  }, [activeKey]);

  const go = useCallback((href: string) => { setOpen(false); router.push(href); }, [router]);

  let lastGroup = "";
  return (
    <>
      <button type="button" className="input-wrap" onClick={() => setOpen(true)} aria-label="Ouvrir la recherche globale"
        style={{ flex: "1 1 280px", maxWidth: 460, border: 0, background: "none", padding: 0, cursor: "text" }}>
        <Search className="i" aria-hidden="true" />
        <span className="input row" style={{ paddingLeft: 36, color: "var(--text-4)", justifyContent: "space-between" }}>
          <span className="truncate">{PLACEHOLDER}</span>
          <span className="kbd">{mac ? "⌘" : "Ctrl"} K</span>
        </span>
      </button>
      {mounted ? createPortal(
        <AnimatePresence>
          {open ? (
            <motion.div className="modal-back t-root" style={{ alignItems: "flex-start", paddingTop: "12vh" }}
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
              onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
              <motion.div role="dialog" aria-modal="true" aria-label="Recherche globale" className="modal" style={{ width: "min(640px, 100%)", padding: 0, gap: 0 }}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}>
                <div className="input-wrap" style={{ borderBottom: "1px solid var(--line)" }}>
                  <Search className="i" aria-hidden="true" style={{ left: 18 }} />
                  <input
                    ref={inputRef}
                    autoFocus
                    className="input"
                    role="combobox"
                    aria-expanded="true"
                    aria-controls="cmdk-list"
                    aria-activedescendant={results[active] ? `cmdk-${results[active].key}` : undefined}
                    placeholder={PLACEHOLDER}
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(results.length - 1, a + 1)); }
                      if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
                      if (e.key === "Enter" && results[active]) { e.preventDefault(); go(results[active].href); }
                    }}
                    style={{ height: 54, border: 0, borderRadius: 0, paddingLeft: 46, fontSize: 15, outline: "none" }}
                  />
                  {pending ? <span style={{ position: "absolute", right: 16 }}><Spinner /></span> : null}
                </div>
                <div id="cmdk-list" role="listbox" className="max-h-[420px] overflow-y-auto p-2">
                  {q.trim().length >= 2 && hits.length === 0 && !pending ? (
                    <p className="small muted px-3 py-3.5">Aucun apprenant, entreprise, contrat, formation ou promotion ne correspond à « {q.trim()} ».</p>
                  ) : null}
                  {results.map((r, i) => {
                    const header = r.group !== lastGroup ? (lastGroup = r.group) : null;
                    const Icon = r.icon;
                    return (
                      <div key={r.key}>
                        {header ? <div className="eyebrow px-3 pt-2.5 pb-1.5">{header}</div> : null}
                        <button id={`cmdk-${r.key}`} type="button" role="option" aria-selected={i === active}
                          onMouseEnter={() => setActive(i)} onClick={() => go(r.href)}
                          className="cmdk-item">
                          <span className="ic-box ic-soft ic-box-sm"><Icon className="i i-sm" /></span>
                          <span className="col grow">
                            <span className="small strong truncate">{r.title}</span>
                            {r.sub ? <span className="xs faint truncate">{r.sub}</span> : null}
                          </span>
                          {i === active ? <CornerDownLeft className="i i-sm faint" /> : null}
                        </button>
                      </div>
                    );
                  })}
                </div>
                <div className="row g16 xs faint cmdk-foot">
                  <span className="row g4"><span className="kbd">↑</span><span className="kbd">↓</span> naviguer</span>
                  <span className="row g4"><span className="kbd">Entrée</span> ouvrir</span>
                  <span className="row g4"><span className="kbd">Échap</span> fermer</span>
                </div>
              </motion.div>
            </motion.div>
          ) : null}
        </AnimatePresence>,
        document.body,
      ) : null}
    </>
  );
}

/* ---------- Notifications ---------- */
const NOTIF_IC: Record<string, { cls: string; icon: typeof Bell }> = {
  alerte: { cls: "ic-soft-rouge", icon: AlertTriangle },
  boost: { cls: "ic-soft-mauve", icon: Zap },
  succes: { cls: "ic-soft-emeraude", icon: Check },
  info: { cls: "ic-soft-roi", icon: Info },
};

function Notifications({ items }: { items: NotificationItem[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const unread = items.filter((n) => !n.readAt).length;
  return (
    <Popover
      buttonClassName="btn btn-icon"
      buttonLabel={unread ? `Notifications, ${unread} non lue${unread > 1 ? "s" : ""}` : "Notifications"}
      button={<span className="relative inline-flex"><Bell className="i" />{unread ? <span aria-hidden="true" className="notif-badge">{unread}</span> : null}</span>}
      width={380}
    >
      {(close) => (
        <div className="col">
          <div className="pop-h">
            <span className="h3">Notifications</span>
            {unread ? (
              <button type="button" className="btn btn-ghost btn-sm" disabled={pending} onClick={() => start(async () => { await markNotificationsRead(); router.refresh(); })}>
                <CheckCheck className="i i-sm" />Tout marquer comme lu
              </button>
            ) : null}
          </div>
          {items.length === 0 ? (
            <div className="empty"><span className="ic-box ic-soft"><Bell className="i" /></span><span className="small">Aucune notification pour le moment.</span></div>
          ) : (
            <div className="col max-h-[420px] overflow-y-auto">
              {items.map((n) => {
                const ic = NOTIF_IC[n.kind] ?? NOTIF_IC.info!;
                const Icon = ic.icon;
                return (
                  <button key={n.id} type="button" className={cn("notif-row", !n.readAt && "unread")}
                    onClick={() => start(async () => {
                      if (!n.readAt) await markNotificationsRead(n.id);
                      close();
                      if (n.href && n.href.startsWith("/app")) router.push(n.href); else router.refresh();
                    })}>
                    <span className={cn("ic-box ic-box-md", ic.cls)}><Icon className="i i-sm" /></span>
                    <span className="col g2 grow">
                      <span className="small strong">{n.title}</span>
                      {n.body ? <span className="xs muted">{n.body}</span> : null}
                      <span className="xs faint">{depuis(n.createdAt)}</span>
                    </span>
                    {!n.readAt ? <span className="dot dot-roi mt-1.5" aria-label="Non lue" /> : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </Popover>
  );
}

/* ---------- Menu utilisateur ---------- */
function UserMenu({ user, role }: { user: { name: string; email: string }; role: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Popover buttonClassName="btn btn-ghost" buttonStyle={{ padding: "0 6px", height: 38 }} buttonLabel={`Menu de ${user.name}`} button={<Avatar name={user.name} ink />} width={260}>
      <div className="col">
        <div className="row g10 pop-h justify-start p-3.5">
          <Avatar name={user.name} ink />
          <span className="col min-w-0 leading-[1.3]">
            <span className="small strong truncate">{user.name}</span>
            <span className="xs faint truncate">{user.email}</span>
            <span className="xs muted">{roleLabel(role)}</span>
          </span>
        </div>
        <div className="col p-1.5">
          <Link href="/app/parametres" className="nav-item"><Settings2 className="i i-sm" />Paramètres de l'espace</Link>
          <button type="button" className="nav-item w-full border-0 bg-transparent cursor-pointer text-rouge-ink" disabled={busy}
            onClick={async () => { setBusy(true); await authClient.signOut(); router.push("/connexion"); router.refresh(); }}>
            {busy ? <Spinner /> : <LogOut className="i i-sm" />}Se déconnecter
          </button>
        </div>
      </div>
    </Popover>
  );
}
