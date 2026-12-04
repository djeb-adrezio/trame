import type { Viewport } from "next";
import type { ReactNode } from "react";

/** Plein écran sur iPhone : les écrans gèrent eux-mêmes les marges sûres (env(safe-area-inset-*)). */
export const viewport: Viewport = { viewportFit: "cover" };

export default function AuthLayout({ children }: { children: ReactNode }) {
  return children;
}
