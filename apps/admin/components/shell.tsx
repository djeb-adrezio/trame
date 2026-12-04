"use client";
import { Avatar, Badge, LogoMark, buttonClass, cn } from "@trame/ui";
import { Bell, ChevronRight, LogOut, Plus, Search } from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { authClient } from "@/lib/auth-client";
import { CommandPalette } from "./command-palette";
import { PageTransition } from "./page-transition";
import { NAV, type NavCounts } from "@/lib/nav";

const CRUMBS: Record<string, string> = {
  "": "Vue d’ensemble", revenus: "Revenus & facturation", trafic: "Trafic & activité", espaces: "Espaces", licences: "Licences",
  automatisations: "Automatisations", ia: "Boost IA", sante: "Santé & infrastructure", support: "Support", securite: "Sécurité & RGPD",
  offres: "Offres & modules", communication: "Communication", nouveau: "Créer un espace",
};

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}

const NAV_SPRING = { type: "spring", stiffness: 520, damping: 40, mass: 0.8 } as const;

export type Me = { name: string; email: string; role: "superadmin" | "support" };
export type Alert = { label: string; href: string; tone: "rouge" | "roi" | "mauve" | "neutral" };

export function Shell({ me, counts, alerts, env, children, banner }: { me: Me; counts: NavCounts; alerts: Alert[]; env: string; children: ReactNode; banner?: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen(true); }
    };
    const onClick = (e: MouseEvent) => { if (bellRef.current && !bellRef.current.contains(e.target as Node)) setBellOpen(false); };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onClick);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onClick); };
  }, []);

  const segs = pathname.split("/").filter(Boolean);
  const crumbs: string[] = [segs.length ? CRUMBS[segs[0]!] ?? segs[0]! : CRUMBS[""]!];
  if (segs[0] === "espaces" && segs[1]) crumbs.push(segs[1] === "nouveau" ? CRUMBS.nouveau! : "Fiche espace");
  const urgent = alerts.filter((a) => a.tone === "rouge").length;

  async function logout() {
    await authClient.signOut();
    router.push("/connexion");
    router.refresh();
  }

  return (
    <MotionConfig reducedMotion="user">
    <div className="shell app-shell">
      <a href="#contenu" className="sr-only focus:not-sr-only absolute left-3 top-3 z-[200]">Aller au contenu</a>
      <aside className="side">
        <Link href="/" className="row g10 link-quiet px-2 pt-1 pb-3.5" aria-label="trame Console, accueil">
          <LogoMark size={28} inverse />
          <span className="logo-word">trame</span><span className="logo-tag">Console</span>
        </Link>
        <nav className="col g2" aria-label="Navigation console">
          {NAV.map((sec) => (
            <div key={sec.section} className="col g2">
              <div className="nav-sec">{sec.section}</div>
              {sec.items.map((it) => {
                const on = isActive(pathname, it.href);
                const n = it.count ? counts[it.count] : undefined;
                return (
                  <Link key={it.href} href={it.href} className={cn("nav-item", on && "on")} aria-current={on ? "page" : undefined} aria-label={n ? `${it.label} (${n})` : it.label}>
                    {on ? <motion.span layoutId="console-nav-pill" className="nav-pill" aria-hidden="true" transition={NAV_SPRING} /> : null}
                    <it.icon aria-hidden="true" className={cn("i", it.boost && "c-mauve")} />
                    <span>{it.label}</span>
                    {n !== undefined && n > 0 ? <span className="count num">{n}</span> : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        <div className="grow min-h-4" />
        <div className="card card-tight gap-2.5">
          <div className="row between"><span className="small strong">Environnement</span><Badge tone="outline" dot>{env}</Badge></div>
          <div className="row g10">
            <Avatar name={me.name} ink />
            <div className="col grow">
              <span className="small strong truncate">{me.name}</span>
              <span className="xs faint truncate">{me.role === "superadmin" ? "Super admin" : "Support · lecture seule"} · {me.email}</span>
            </div>
            <button className="btn btn-icon btn-sm btn-ghost" aria-label="Se déconnecter" title="Se déconnecter" onClick={logout}><LogOut className="i i-sm" /></button>
          </div>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <nav aria-label="Fil d’Ariane" className="row g6 small">
            <span className="faint">Console</span>
            {crumbs.map((c, i) => (
              <span key={i} className="row g6"><ChevronRight className="i i-sm faint" /><span className={i === crumbs.length - 1 ? "strong" : "faint"}>{c}</span></span>
            ))}
          </nav>
          <div className="grow" />
          <button type="button" className="input-wrap w-80 max-w-full border-0 p-0 bg-transparent cursor-text" onClick={() => setPaletteOpen(true)} aria-label="Recherche globale (Ctrl K)">
            <Search className="i i-sm" />
            <span className="input row text-text-4 text-left">Espace, licence, utilisateur, facture…</span>
            <span className="kbd absolute right-2">Ctrl K</span>
          </button>
          <div ref={bellRef} className="relative">
            <button className="btn btn-icon btn-ghost relative" aria-label={`Alertes (${alerts.length})`} aria-expanded={bellOpen} onClick={() => setBellOpen((v) => !v)}>
              <Bell className="i" />
              {alerts.length ? <span className={cn("absolute rounded-full top-[7px] right-2 size-2 border-2 border-bg", urgent ? "bg-rouge" : "bg-roi")} /> : null}
            </button>
            <AnimatePresence>
              {bellOpen ? (
                <motion.div className="app-pop col g2 p-2 right-0 top-11 w-[340px]" role="menu"
                  initial={{ opacity: 0, scale: 0.96, y: -6 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.1 } }}
                  transition={{ type: "spring", stiffness: 520, damping: 34 }} style={{ transformOrigin: "top right" }}>
                  <div className="small strong px-2 py-1.5">À traiter</div>
                  {alerts.length === 0 ? <p className="small muted px-2 py-1.5">Rien d’urgent pour le moment.</p> : alerts.map((a, i) => (
                    <Link key={i} href={a.href} role="menuitem" className="nav-item min-h-[38px]" onClick={() => setBellOpen(false)}>
                      <span className={`dot dot-${a.tone === "neutral" ? "mute" : a.tone}`} />
                      <span className="small text-text-2">{a.label}</span>
                    </Link>
                  ))}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>
          {me.role === "superadmin" ? <Link className={buttonClass("primary", "sm")} href="/espaces/nouveau"><Plus className="i i-sm" />Nouvel espace</Link> : null}
        </header>
        {banner}
        <main id="contenu" className="content" tabIndex={-1}><PageTransition>{children}</PageTransition></main>
      </div>
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
    </MotionConfig>
  );
}
