import type { Viewport } from "next";
import type { ReactNode } from "react";

/** Plein écran sur iPhone : l'écran d'émargement gère lui-même les marges sûres (env(safe-area-inset-*)). */
export const viewport: Viewport = { viewportFit: "cover" };

export default function EmargementLayout({ children }: { children: ReactNode }) {
  return children;
}
