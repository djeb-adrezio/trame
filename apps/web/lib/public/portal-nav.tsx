"use client";
import { cn } from "@trame/ui";
import {
  Award, BookOpen, Briefcase, Calendar, ClipboardCheck, Clock, FileText, LayoutGrid, LogOut, MessageSquare, PenLine, Upload, Users, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";

export type PortalKey = "apprenant" | "entreprise" | "formateur" | "candidat";
type Item = { key: string; label: string; href: string; icon: LucideIcon };

/** Menus des portails (maquette PortalSide). */
export const PORTAL_MENUS: Record<PortalKey, Item[]> = {
  apprenant: [
    { key: "accueil", label: "Mon parcours", href: "/portail/apprenant", icon: LayoutGrid },
    { key: "planning", label: "Planning", href: "/portail/apprenant/planning", icon: Calendar },
    { key: "notes", label: "Notes & résultats", href: "/portail/apprenant/notes", icon: Award },
    { key: "assiduite", label: "Assiduité", href: "/portail/apprenant/assiduite", icon: Clock },
    { key: "livret", label: "Livret d'apprentissage", href: "/portail/apprenant/livret", icon: BookOpen },
    { key: "documents", label: "Documents", href: "/portail/apprenant/documents", icon: FileText },
    { key: "messages", label: "Messages", href: "/portail/apprenant/messages", icon: MessageSquare },
  ],
  entreprise: [
    { key: "accueil", label: "Mes apprentis", href: "/portail/entreprise", icon: Users },
    { key: "assiduite", label: "Assiduité", href: "/portail/entreprise/assiduite", icon: Clock },
    { key: "livret", label: "Livrets à signer", href: "/portail/entreprise/livret", icon: PenLine },
    { key: "evaluations", label: "Évaluations", href: "/portail/entreprise/evaluations", icon: ClipboardCheck },
    { key: "contrats", label: "Contrats & factures", href: "/portail/entreprise/contrats", icon: FileText },
    { key: "messages", label: "Messages", href: "/portail/entreprise/messages", icon: MessageSquare },
  ],
  formateur: [
    { key: "accueil", label: "Mes cours", href: "/portail/formateur", icon: Calendar },
    { key: "emargement", label: "Émargement", href: "/portail/formateur/emargement", icon: ClipboardCheck },
    { key: "notes", label: "Saisie des notes", href: "/portail/formateur/notes", icon: Award },
    { key: "groupes", label: "Mes groupes", href: "/portail/formateur/groupes", icon: Users },
  ],
  candidat: [
    { key: "accueil", label: "Ma candidature", href: "/portail/candidat", icon: LayoutGrid },
    { key: "pieces", label: "Pièces à déposer", href: "/portail/candidat/pieces", icon: Upload },
    { key: "offres", label: "Offres d'alternance", href: "/portail/candidat/offres", icon: Briefcase },
    { key: "messages", label: "Messages", href: "/portail/candidat/messages", icon: MessageSquare },
  ],
};

export function PortalNav({ portal, counts = {}, variant = "side" }: { portal: PortalKey; counts?: Record<string, number>; variant?: "side" | "bar" }) {
  const pathname = usePathname();
  const items = PORTAL_MENUS[portal];
  const barRef = useRef<HTMLElement>(null);
  // Sur téléphone, la pastille de la page ouverte reste visible dans la barre défilante.
  useEffect(() => {
    if (variant !== "bar") return;
    barRef.current?.querySelector<HTMLElement>("[aria-current='page']")?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [variant, pathname]);
  if (variant === "bar") {
    return (
      <nav ref={barRef} className="portal-tabs" aria-label="Menu du portail">
        {items.map((it) => {
          const root = it.href === `/portail/${portal}`;
          const on = root ? pathname === it.href : pathname === it.href || pathname.startsWith(`${it.href}/`);
          const Icon = it.icon;
          const n = counts[it.key];
          return (
            <Link key={it.key} href={it.href} className={cn("portal-pill", on && "on")} aria-current={on ? "page" : undefined}>
              <Icon className="i" aria-hidden="true" />
              {it.label}
              {n ? <span className="count num" aria-label={`${n} élément${n > 1 ? "s" : ""}`}>{n}</span> : null}
            </Link>
          );
        })}
      </nav>
    );
  }
  return (
    <nav className="col g2" aria-label="Menu du portail">
      {items.map((it) => {
        const root = it.href === `/portail/${portal}`;
        const on = root ? pathname === it.href : pathname === it.href || pathname.startsWith(`${it.href}/`);
        const Icon = it.icon;
        const n = counts[it.key];
        return (
          <Link key={it.key} href={it.href} className={cn("nav-item", on && "on")} aria-current={on ? "page" : undefined}>
            <Icon className="i" aria-hidden="true" />
            {it.label}
            {n ? <span className="count num" aria-label={`${n} élément${n > 1 ? "s" : ""}`}>{n}</span> : null}
          </Link>
        );
      })}
    </nav>
  );
}

export function SignOutButton({ className = "btn btn-ghost btn-icon btn-sm", label }: { className?: string; label?: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button" className={className} aria-label="Se déconnecter" title="Se déconnecter" disabled={busy}
      onClick={async () => { setBusy(true); try { await authClient.signOut(); } finally { window.location.href = "/connexion"; } }}
    >
      <LogOut className="i i-sm" aria-hidden="true" />
      {label}
    </button>
  );
}
