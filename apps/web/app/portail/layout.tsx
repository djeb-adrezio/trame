import type { Viewport } from "next";
import type { ReactNode } from "react";

/** Plein écran sur iPhone : la coquille des portails gère elle-même les marges sûres (env(safe-area-inset-*)). */
export const viewport: Viewport = { viewportFit: "cover" };

export default function PortailLayout({ children }: { children: ReactNode }) {
  return children;
}
