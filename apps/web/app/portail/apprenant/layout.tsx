import type { Metadata } from "next";
import type { ReactNode } from "react";
import { unreadCount } from "@/lib/public/messages";
import { getMyLearner } from "@/lib/public/portal-data";
import { PortalShell } from "@/lib/public/portal-shell";
import { requireOrg } from "@/lib/session";
import { attendanceStats, myAttendance } from "./_lib/data";

export const metadata: Metadata = { title: { default: "Mon espace apprenant", template: "%s · Espace apprenant · trame" } };

export default async function ApprenantLayout({ children }: { children: ReactNode }) {
  const ctx = await requireOrg(["apprenant"]);
  const me = await getMyLearner(ctx);
  const counts: Record<string, number> = {};
  if (me) {
    const [unread, att] = await Promise.all([
      unreadCount(ctx.org.id, `learner:${me.learner.id}`, ctx.user.id),
      myAttendance(ctx, me),
    ]);
    counts.messages = unread;
    counts.assiduite = attendanceStats(att).aJustifier;
  }
  return (
    <PortalShell portal="apprenant" ctx={ctx} subtitle={me?.formation?.title ?? "Apprenant"} counts={counts} boostHref="/portail/apprenant/boost">
      {children}
    </PortalShell>
  );
}
