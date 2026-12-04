import type { Viewport } from "next";
import type { ReactNode } from "react";

/** Plein écran sur iPhone : les pages gèrent elles-mêmes les marges sûres (env(safe-area-inset-*)). */
export const viewport: Viewport = { viewportFit: "cover" };

export default function PublicLayout({ children }: { children: ReactNode }) {
  return children;
}
