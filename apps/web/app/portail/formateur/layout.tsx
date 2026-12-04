import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireOrg } from "@/lib/session";
import { PortalShell } from "@/lib/public/portal-shell";
import { coursesToSign, trainerEvaluations } from "./_lib/data";

export const metadata: Metadata = { title: { default: "Portail formateur", template: "%s · Portail formateur · trame" } };

export default async function FormateurLayout({ children }: { children: ReactNode }) {
  const ctx = await requireOrg(["formateur"]);
  const [toSign, evs] = await Promise.all([coursesToSign(ctx), trainerEvaluations(ctx)]);
  const now = Date.now();
  const emargement = toSign.filter((r) => r.size > 0 && r.signed < r.size).length;
  const notes = evs.filter((e) => e.size > 0 && e.graded < e.size && new Date(`${e.e.date}T00:00:00+04:00`).getTime() <= now).length;
  return (
    <PortalShell portal="formateur" ctx={ctx} subtitle={`Formateur · ${ctx.org.name}`} counts={{ emargement, notes }}>
      {children}
    </PortalShell>
  );
}
