"use client";
import { usePathname } from "next/navigation";
import { ViewTransition, type ReactNode } from "react";

/**
 * Transition douce entre deux pages du back-office (View Transitions de React 19.3, sans réglage côté Next).
 * Clé = chemin : un changement de page fait sortir l'ancien contenu (fondu court, voir motion-app.css) ;
 * un rafraîchissement ou un changement de filtre (même chemin) n'anime rien. Le nouveau contenu arrive
 * avec la cascade `.content > *`. Sans prise en charge du navigateur, rien ne change.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <ViewTransition key={pathname} exit="app-page-out" enter="none" update="none" default="none">
      {children}
    </ViewTransition>
  );
}
