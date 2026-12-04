import { and, count, cycloneAlert, db, eq, gte, inArray, licence, lt, lte, platformInvoice, supportTicket, tenant, desc, isNotNull } from "@trame/db";
import { env } from "@trame/env";
import { CloudLightning } from "lucide-react";
import Link from "next/link";
import { Shell, type Alert } from "@/components/shell";
import { requireConsole } from "@/lib/session";
import { CYCLONE_LEVEL } from "@/lib/labels";

export const dynamic = "force-dynamic";

export default async function ConsoleLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireConsole();
  const in7 = new Date(Date.now() + 7 * 86_400_000);
  const [[espaces], [licences], [support], [unpaid], [trials], [lowHealth], [urgentTickets], cyclone] = await Promise.all([
    db.select({ n: count() }).from(tenant),
    db.select({ n: count() }).from(licence),
    db.select({ n: count() }).from(supportTicket).where(inArray(supportTicket.status, ["ouvert", "en_cours"])),
    db.select({ n: count() }).from(platformInvoice).where(eq(platformInvoice.status, "impayee")),
    db.select({ n: count() }).from(tenant).where(and(eq(tenant.status, "essai"), isNotNull(tenant.trialEndsAt), lte(tenant.trialEndsAt, in7))),
    db.select({ n: count() }).from(tenant).where(and(lt(tenant.healthScore, 50), inArray(tenant.status, ["actif", "essai", "impaye"]))),
    db.select({ n: count() }).from(supportTicket).where(and(eq(supportTicket.priority, "haute"), inArray(supportTicket.status, ["ouvert", "en_cours"]))),
    db.select().from(cycloneAlert).where(and(eq(cycloneAlert.active, true), gte(cycloneAlert.startsAt, new Date(0)))).orderBy(desc(cycloneAlert.startsAt)).limit(1),
  ]);

  const alerts: Alert[] = [];
  if (unpaid!.n) alerts.push({ label: `${unpaid!.n} facture${unpaid!.n > 1 ? "s" : ""} impayée${unpaid!.n > 1 ? "s" : ""}`, href: "/revenus?onglet=impayees", tone: "rouge" });
  if (trials!.n) alerts.push({ label: `${trials!.n} essai${trials!.n > 1 ? "s" : ""} se termine${trials!.n > 1 ? "nt" : ""} sous 7 jours`, href: "/espaces?statut=essai", tone: "roi" });
  if (lowHealth!.n) alerts.push({ label: `${lowHealth!.n} espace${lowHealth!.n > 1 ? "s" : ""} en santé faible`, href: "/espaces?tri=sante", tone: "rouge" });
  if (urgentTickets!.n) alerts.push({ label: `${urgentTickets!.n} ticket${urgentTickets!.n > 1 ? "s" : ""} en priorité haute`, href: "/support", tone: "mauve" });

  const c = cyclone[0];
  const banner = c ? (
    <div className="alert alert-rouge" role="alert" style={{ borderRadius: 0, borderLeft: 0, borderRight: 0, alignItems: "center", padding: "10px 28px" }}>
      <CloudLightning className="i" />
      <span className="small grow"><span className="strong">{CYCLONE_LEVEL[c.level] ?? c.level}{c.name ? ` · ${c.name}` : ""}</span> — {c.message} Le bandeau est affiché dans tous les espaces.</span>
      <Link className="btn btn-sm" href="/securite#cyclone">Gérer l’alerte</Link>
    </div>
  ) : null;

  return (
    <Shell
      me={{ name: ctx.user.name, email: ctx.user.email, role: ctx.role }}
      counts={{ espaces: espaces!.n, licences: licences!.n, support: support!.n }}
      alerts={alerts}
      env={env.isProduction ? "Production" : "Développement"}
      banner={banner}
    >
      {children}
    </Shell>
  );
}
