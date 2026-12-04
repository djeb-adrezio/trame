import type { Metadata } from "next";
import type { ReactNode } from "react";
import { requireOrg } from "@/lib/session";
import { unreadCount } from "@/lib/public/messages";
import { PortalShell } from "@/lib/public/portal-shell";
import { loadTutorSpace, pendingLivrets } from "./_lib/data";

export const metadata: Metadata = { title: { default: "Portail entreprise", template: "%s · Portail entreprise · trame" } };

export default async function EntrepriseLayout({ children }: { children: ReactNode }) {
  const ctx = await requireOrg(["tuteur"]);
  const { tutors, learnerIds } = await loadTutorSpace(ctx);
  const [pending, unread] = await Promise.all([
    pendingLivrets(ctx.org.id, learnerIds),
    Promise.all(tutors.map((t) => unreadCount(ctx.org.id, `tutor:${t.t.id}`, ctx.user.id))),
  ]);
  const t = tutors[0];
  const subtitle = t ? `${t.t.jobTitle ?? "Maître d'apprentissage"} · ${t.c.name}` : "Maître d'apprentissage";
  return (
    <PortalShell portal="entreprise" ctx={ctx} subtitle={subtitle} counts={{ livret: pending.length, messages: unread.reduce((a, b) => a + b, 0) }}>
      {children}
    </PortalShell>
  );
}
