import { CYCLONE_LEVELS, PLANS, type Plan } from "@trame/core";
import { and, application, count, cycloneAlert, db, desc, eq, inArray, isNull, learner, member, message, notification, or, organization, contract } from "@trame/db";
import { AlertTriangle, CloudLightning, CreditCard, Hourglass } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { staffPage } from "@/lib/app/ctx";
import { navFor, type NavIcon } from "@/lib/app/nav";
import { NavProvider } from "./_components/nav-context";
import { Sidebar, type SpaceOption } from "./_components/sidebar";
import { Toaster } from "./_components/toaster";
import { Topbar } from "./_components/topbar";

export const metadata: Metadata = { title: { default: "Tableau de bord", template: "%s · trame" } };

export default async function AppLayout({ children }: { children: ReactNode }) {
  const ctx = await staffPage();
  const org = ctx.org.id;
  const modules = ctx.tenant.modules ?? [];
  const nav = navFor({ modules, role: ctx.role, tenantType: ctx.tenant.type });

  const [spaces, notifs, [newApps], [filAlerts], [contractsTodo], [unread], [cyclone]] = await Promise.all([
    db.select({ id: organization.id, name: organization.name, logo: organization.logo, role: member.role }).from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .where(eq(member.userId, ctx.user.id)).orderBy(organization.name),
    db.select().from(notification)
      .where(and(eq(notification.userId, ctx.user.id), or(eq(notification.organizationId, org), isNull(notification.organizationId))))
      .orderBy(desc(notification.createdAt)).limit(12),
    db.select({ n: count() }).from(application).where(and(eq(application.organizationId, org), inArray(application.status, ["nouvelle", "a_completer"]))),
    db.select({ n: count() }).from(learner).where(and(eq(learner.organizationId, org), eq(learner.filAlert, true))),
    db.select({ n: count() }).from(contract).where(and(eq(contract.organizationId, org), inArray(contract.status, ["brouillon", "a_signer", "signe"]))),
    db.select({ n: count() }).from(message).where(and(eq(message.organizationId, org), eq(message.toUserId, ctx.user.id), isNull(message.readAt))),
    db.select().from(cycloneAlert).where(eq(cycloneAlert.active, true)).orderBy(desc(cycloneAlert.startsAt)).limit(1),
  ]);

  const counts: Partial<Record<NavIcon, { n: number; alert?: boolean }>> = {
    fil: { n: filAlerts?.n ?? 0, alert: true },
    recrutement: { n: newApps?.n ?? 0 },
    contrats: { n: contractsTodo?.n ?? 0 },
    messagerie: { n: unread?.n ?? 0 },
  };
  const spaceOptions: SpaceOption[] = spaces.map((s) => ({ id: s.id, name: s.name, role: s.role, current: s.id === org, logo: s.logo ?? null }));

  const t = ctx.tenant;
  const trialDays = t.status === "essai" && t.trialEndsAt ? Math.ceil((new Date(t.trialEndsAt).getTime() - Date.now()) / 86_400_000) : null;
  const planLabel = PLANS[(t.plan as Plan) ?? "essai"]?.label ?? t.plan;

  return (
    <Toaster>
      <NavProvider nav={nav}>
      <div className="shell">
        <Sidebar nav={nav} counts={counts} spaces={spaceOptions} orgName={ctx.org.name} orgLogo={ctx.org.logo} tenantType={t.type} />
        <div className="main">
          {cyclone ? (
            <div className="alert alert-rouge" role="alert" style={{ borderRadius: 0, border: 0, borderBottom: "1px solid var(--rouge-line)", padding: "10px 28px", alignItems: "center" }}>
              <CloudLightning className="i" />
              <span className="grow small">
                <span className="strong">{CYCLONE_LEVELS[cyclone.level as keyof typeof CYCLONE_LEVELS]?.label ?? "Alerte cyclonique"}{cyclone.name ? ` — ${cyclone.name}` : ""} : </span>
                {cyclone.message}
              </span>
              {modules.includes("planning") ? <Link href="/app/planning" className="btn btn-sm btn-danger">Voir le planning</Link> : null}
            </div>
          ) : null}
          {t.status === "essai" ? (
            <div className="alert alert-roi" role="status" style={{ borderRadius: 0, border: 0, borderBottom: "1px solid var(--roi-line)", padding: "10px 28px", alignItems: "center" }}>
              <Hourglass className="i" />
              <span className="grow small">
                <span className="strong">Période d'essai : </span>
                {trialDays === null ? "votre espace est en période d'essai." : trialDays > 0 ? `il vous reste ${trialDays} jour${trialDays > 1 ? "s" : ""} pour découvrir trame.` : "votre période d'essai est terminée."}
              </span>
              <Link href="/app/parametres?onglet=abonnement" className="btn btn-sm btn-roi">Choisir une offre</Link>
            </div>
          ) : null}
          {t.status === "impaye" ? (
            <div className="alert alert-rouge" role="alert" style={{ borderRadius: 0, border: 0, borderBottom: "1px solid var(--rouge-line)", padding: "10px 28px", alignItems: "center" }}>
              <CreditCard className="i" />
              <span className="grow small"><span className="strong">Paiement en attente : </span>la dernière facture de votre abonnement {planLabel} n'a pas été réglée. Régularisez-la pour éviter la suspension de l'espace.</span>
              <Link href="/app/parametres?onglet=abonnement" className="btn btn-sm btn-danger">Régulariser</Link>
            </div>
          ) : null}
          {t.status === "lecture_seule" ? (
            <div className="alert alert-mauve" role="status" style={{ borderRadius: 0, border: 0, borderBottom: "1px solid var(--mauve-line)", padding: "10px 28px", alignItems: "center" }}>
              <AlertTriangle className="i" />
              <span className="grow small"><span className="strong">Lecture seule : </span>votre espace est consultable mais les modifications sont désactivées.</span>
            </div>
          ) : null}
          <Topbar
            user={{ name: ctx.user.name, email: ctx.user.email }}
            role={ctx.role}
            nav={nav}
            notifications={notifs.map((n) => ({ id: n.id, kind: n.kind, title: n.title, body: n.body, href: n.href, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() }))}
          />
          <main className="content" id="contenu">{children}</main>
        </div>
      </div>
      </NavProvider>
    </Toaster>
  );
}
