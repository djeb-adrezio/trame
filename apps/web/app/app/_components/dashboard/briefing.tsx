import { dailyBriefing } from "@trame/ai";
import { roleLabel } from "@trame/core";
import { BoostMark } from "@trame/ui";
import { Zap } from "lucide-react";
import Link from "next/link";
import { boostFacts, loadDashboardData, localBriefing } from "@/lib/app/dashboard-data";
import type { OrgContext } from "@/lib/app/ctx";

/** Briefing Boost du jour (rendu en streaming, entouré d'un Suspense). */
export async function BoostBriefing({ ctx }: { ctx: OrgContext }) {
  const d = await loadDashboardData(ctx);
  const facts = boostFacts(d, ctx.tenant.modules ?? []);
  const r = await dailyBriefing({ organizationId: ctx.org.id, userId: ctx.user.id, feature: "dashboard.briefing" }, roleLabel(ctx.role), facts);
  const modules = ctx.tenant.modules ?? [];
  const aiLines = r.fallback
    ? []
    : r.data.split("\n").map((l) => l.replace(/^\s*(?:[•*-]|\d+[.)])\s*/, "").replace(/\*\*/g, "").trim()).filter(Boolean).slice(0, 5);
  const lines: { text: string; href?: string }[] = aiLines.length ? aiLines.map((text) => ({ text })) : localBriefing(d, modules);
  return (
    <section className="boost" style={{ height: "100%" }} aria-label="Briefing Boost du jour">
      <div className="row between g8">
        <div className="boost-h"><BoostMark />Briefing du jour</div>
        {!aiLines.length ? <span className="badge badge-outline" title="Boost est momentanément indisponible : ces priorités sont calculées directement à partir de vos données.">Calculé sans IA</span> : null}
      </div>
      <ul className="col g8" style={{ margin: 0, padding: 0, listStyle: "none" }}>
        {lines.map((l, i) => (
          <li key={i} className="row g8 small" style={{ alignItems: "flex-start", color: "var(--text-2)" }}>
            <Zap className="i i-sm c-mauve" style={{ marginTop: 2 }} aria-hidden="true" />
            {l.href ? <Link href={l.href} style={{ color: "var(--text-2)" }}>{l.text}</Link> : <span>{l.text}</span>}
          </li>
        ))}
      </ul>
      <div className="row g8 wrap">
        <Link className="btn btn-sm btn-mauve" href="/app/boost">Approfondir avec Boost</Link>
        <Link className="boost-chip" href={`/app/boost?q=${encodeURIComponent("Quelles sont mes trois priorités aujourd'hui ?")}`}>Mes 3 priorités</Link>
      </div>
    </section>
  );
}

export function BoostBriefingSkeleton() {
  return (
    <section className="boost" style={{ height: "100%" }} aria-busy="true" aria-label="Briefing Boost en cours de rédaction">
      <div className="boost-h"><BoostMark />Boost prépare votre briefing…</div>
      <div className="col g8">
        {[88, 72, 80, 60].map((w, i) => <span key={i} className="skeleton" style={{ height: 14, width: `${w}%` }} />)}
      </div>
    </section>
  );
}
