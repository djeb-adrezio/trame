import { dateLongue, roleLabel } from "@trame/core";
import { and, dashboardLayout, db, eq } from "@trame/db";
import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { staffPage } from "@/lib/app/ctx";
import { availableWidgets, defaultLayout, sanitizeLayout, type WidgetSize, type WidgetType } from "@/lib/app/dashboard";
import { loadDashboardData } from "@/lib/app/dashboard-data";
import { BoostBriefing, BoostBriefingSkeleton } from "./_components/dashboard/briefing";
import { DashboardGrid } from "./_components/dashboard/grid";
import { renderWidget } from "./_components/dashboard/widgets";

export const metadata: Metadata = { title: "Tableau de bord" };

export default async function DashboardPage() {
  const ctx = await staffPage();
  const modules = ctx.tenant.modules ?? [];
  const [[saved], data] = await Promise.all([
    db.select().from(dashboardLayout)
      .where(and(eq(dashboardLayout.userId, ctx.user.id), eq(dashboardLayout.organizationId, ctx.org.id), eq(dashboardLayout.app, "web"))).limit(1),
    loadDashboardData(ctx),
  ]);
  const isDefault = !saved;
  const widgets = saved ? sanitizeLayout(saved.widgets, modules) : defaultLayout(ctx.role, modules);
  const library = availableWidgets(modules);

  // Rendu serveur de chaque widget disponible, dans chacune de ses tailles :
  // l'ajout ou le redimensionnement en mode personnalisation est immédiat.
  const nodes: Partial<Record<WidgetType, Partial<Record<WidgetSize, ReactNode>>>> = {};
  for (const def of library) {
    if (def.type === "boost_briefing") {
      if (!widgets.some((w) => w.type === "boost_briefing")) continue;
      const node = <Suspense fallback={<BoostBriefingSkeleton />}><BoostBriefing ctx={ctx} /></Suspense>;
      nodes.boost_briefing = { m: node, l: node };
      continue;
    }
    const t = def.type;
    nodes[t] = Object.fromEntries(def.sizes.map((s) => [s, renderWidget(t, s, data)]));
  }

  const firstName = ctx.user.name.split(/\s+/)[0] ?? "";
  const hour = Number(new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", hour: "2-digit", hour12: false }).format(new Date()));
  const greeting = hour >= 18 || hour < 4 ? "Bonsoir" : "Bonjour";

  return (
    <>
      <div className="page-h">
        <div className="col g4">
          <span className="eyebrow">{dateLongue(new Date())}</span>
          <h1 className="h1">{greeting} {firstName}</h1>
          <p className="muted small">{ctx.org.name} · {roleLabel(ctx.role)}</p>
        </div>
      </div>
      <DashboardGrid initial={widgets} nodes={nodes} library={library} isDefault={isDefault} />
    </>
  );
}
