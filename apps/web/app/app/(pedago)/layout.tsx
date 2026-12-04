import { requireOrg } from "@/lib/session";
import type { ReactNode } from "react";
import { ToastProvider } from "./_ui/toaster";

/** Pédagogie et qualité : réservé à l'équipe de l'espace. */
export default async function PedagoLayout({ children }: { children: ReactNode }) {
  await requireOrg("staff");
  return <ToastProvider>{children}</ToastProvider>;
}
