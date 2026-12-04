"use client";

import type { ReactNode } from "react";
import { useToast as useShellToast } from "../../_components/toaster";

export type ToastTone = "success" | "error" | "info" | "boost";

const TONE = { success: "succes", error: "erreur", info: "info", boost: "boost" } as const;

/**
 * Le module pédagogie utilise la pile de toasts unique du back-office
 * (`app/app/_components/toaster.tsx`, montée dans `app/app/layout.tsx`).
 * Ce fournisseur est conservé pour compatibilité et ne rend que ses enfants.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function useToast() {
  const push = useShellToast();
  return (t: { tone: ToastTone; title: string; body?: string }) =>
    push({ tone: TONE[t.tone], title: t.title, body: t.body });
}
