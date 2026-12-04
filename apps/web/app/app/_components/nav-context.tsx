"use client";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, Suspense, useContext, useEffect, useState, type ComponentProps, type ReactNode } from "react";
import { activeNav, FIL_TOOLS, type NavSection } from "@/lib/app/nav";

const NavCtx = createContext<NavSection[]>([]);
const KEY = "trame:vue:";

/** Fournit le menu de l'espace aux composants clients (fil d'Ariane, recherche) et mémorise les filtres des listes. */
export function NavProvider({ nav, children }: { nav: NavSection[]; children: ReactNode }) {
  return (
    <NavCtx.Provider value={nav}>
      {children}
      <Suspense fallback={null}><ViewMemory /></Suspense>
    </NavCtx.Provider>
  );
}

export function useNav(): NavSection[] {
  return useContext(NavCtx);
}

/** Retient, pour chaque page, les paramètres d'URL (filtres, onglet, page) de la dernière visite. */
function ViewMemory() {
  const pathname = usePathname();
  const params = useSearchParams();
  useEffect(() => {
    try { sessionStorage.setItem(KEY + pathname, params.toString()); } catch { /* stockage indisponible */ }
  }, [pathname, params]);
  return null;
}

/** Lien vers une liste : la rouvre avec les filtres laissés lors de la dernière visite. */
export function ListLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href"> & { href: string }) {
  const [to, setTo] = useState(href);
  useEffect(() => {
    if (href.includes("?")) return;
    try {
      const q = sessionStorage.getItem(KEY + href);
      setTo(q ? `${href}?${q}` : href);
    } catch { /* stockage indisponible */ }
  }, [href]);
  return <Link href={to} {...rest} />;
}

/** Raccourcis du Fil : pour chaque étape du parcours, les écrans du menu accessibles à l'utilisateur. */
export function TrameSteps() {
  const nav = useNav();
  const items = new Map(nav.flatMap((s) => s.items).map((i) => [i.key, i]));
  const steps = FIL_TOOLS.map((s) => ({ ...s, links: s.keys.map((k) => items.get(k)).filter((i) => i !== undefined) })).filter((s) => s.links.length > 0);
  if (steps.length === 0) return null;
  return (
    <nav aria-label="Écrans par étape du parcours" className="card card-tight" style={{ padding: "10px 14px" }}>
      <div className="row g6 wrap" style={{ alignItems: "center" }}>
        <span className="xs faint" style={{ marginRight: 4 }}>Par étape :</span>
        {steps.map((s, i) => (
          <span key={s.step} className="row g4 wrap" style={{ alignItems: "center" }}>
            {i > 0 ? <ChevronRight className="i i-sm faint" aria-hidden="true" /> : null}
            <span className="xs strong muted">{s.label}</span>
            {s.links.map((l) => <Link key={l.key} href={l.href} className="chip">{l.label}</Link>)}
          </span>
        ))}
      </div>
    </nav>
  );
}

/**
 * Fil d'Ariane : la section du menu (étape de la trame) est ajoutée automatiquement,
 * et les liens vers une liste conservent ses filtres.
 */
export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  const nav = useNav();
  const pathname = usePathname();
  const hit = activeNav(nav, pathname);
  // Un premier élément sans lien suivi d'autres est un ancien intitulé de section : la section du menu le remplace.
  let rest = items;
  while (hit && rest.length > 1 && !rest[0]!.href) rest = rest.slice(1);
  if (hit && rest[0]?.label === hit.section.title) rest = rest.length > 1 ? rest.slice(1) : [{ label: hit.item.label }];
  const all = hit ? [{ label: hit.section.title } as { label: string; href?: string }, ...rest] : items;
  if (all.length === 0) return null;
  return (
    <nav aria-label="Fil d'Ariane" className="row g4 wrap small faint">
      {all.map((b, i) => (
        <span key={`${b.label}-${i}`} className="row g4">
          {i > 0 ? <ChevronRight className="i i-sm" aria-hidden="true" /> : null}
          {b.href ? (
            <ListLink href={b.href} className="faint hover:text-text">{b.label}</ListLink>
          ) : (
            <span aria-current={i === all.length - 1 ? "page" : undefined} className="muted">{b.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
