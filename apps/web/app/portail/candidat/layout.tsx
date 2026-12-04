import type { Metadata } from "next";
import type { ReactNode } from "react";
import { unreadCount } from "@/lib/public/messages";
import { getMyLearner } from "@/lib/public/portal-data";
import { PortalShell } from "@/lib/public/portal-shell";
import { requireOrg } from "@/lib/session";
import { myApplications } from "./_lib/data";

export const metadata: Metadata = { title: { default: "Mon espace candidat", template: "%s · Espace candidat · trame" } };

export default async function CandidatLayout({ children }: { children: ReactNode }) {
  const ctx = await requireOrg(["candidat"]);
  const me = await getMyLearner(ctx);
  const counts: Record<string, number> = {};
  let subtitle = "Candidat·e";
  if (me) {
    const [unread, apps] = await Promise.all([unreadCount(ctx.org.id, `learner:${me.learner.id}`, ctx.user.id), myApplications(ctx, me)]);
    counts.messages = unread;
    counts.pieces = apps.reduce((n, a) => n + (a.a.missingDocuments?.length ?? 0), 0);
    if (apps[0]) subtitle = apps[0].f.title;
  }
  return <PortalShell portal="candidat" ctx={ctx} subtitle={subtitle} counts={counts}>{children}</PortalShell>;
}
