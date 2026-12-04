import { homePathForRole, PLANS, ROLES, type Plan } from "@trame/core";
import { and, asc, db, eq, gt, invitation, member, organization, tenant, user } from "@trame/db";
import { Avatar, Logo } from "@trame/ui";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { centreKind } from "@/lib/public/catalog";
import { destinationForRole, safeRetour, withRetour } from "@/lib/public/redirect";
import { PREFERRED_SPACE_COOKIE } from "@/lib/public/spaces";
import { getSession } from "@/lib/session";
import { SignOutLink, SpacePicker, type SpaceItem, type PendingInvite } from "./space-picker";

export const metadata: Metadata = { title: "Choisir un espace", robots: { index: false } };

type Props = { searchParams: Promise<{ retour?: string; erreur?: string }> };

const roleLabel = (r: string) => r.split(",").map((x) => (ROLES as Record<string, { label: string }>)[x.trim()]?.label ?? x).join(" · ");

export default async function EspacesPage({ searchParams }: Props) {
  const sp = await searchParams;
  const retour = safeRetour(sp.retour);
  const s = await getSession();
  if (!s) redirect(withRetour("/connexion", "/espaces"));

  const [rows, invites, jar] = await Promise.all([
    db.select({ o: organization, t: tenant, role: member.role })
      .from(member)
      .innerJoin(organization, eq(organization.id, member.organizationId))
      .innerJoin(tenant, eq(tenant.id, organization.id))
      .where(eq(member.userId, s.user.id))
      .orderBy(asc(organization.name)),
    db.select({ id: invitation.id, role: invitation.role, expiresAt: invitation.expiresAt, orgName: organization.name, inviter: user.name })
      .from(invitation)
      .innerJoin(organization, eq(organization.id, invitation.organizationId))
      .innerJoin(user, eq(user.id, invitation.inviterId))
      .where(and(eq(invitation.email, s.user.email.toLowerCase()), eq(invitation.status, "pending"), gt(invitation.expiresAt, new Date()))),
    cookies(),
  ]);

  const activeId = (s.session as { activeOrganizationId?: string | null }).activeOrganizationId ?? null;
  const preferred = jar.get(PREFERRED_SPACE_COOKIE)?.value ?? null;
  const items: SpaceItem[] = rows.map(({ o, t, role }) => {
    const home = homePathForRole(role.split(",")[0]!.trim());
    const plan = PLANS[t.plan as Plan]?.label ?? t.plan;
    const badge = t.status === "suspendu" ? { label: "Suspendu", tone: "rouge" as const }
      : t.status === "impaye" ? { label: "Paiement en attente", tone: "roi" as const }
      : t.status === "essai" ? { label: "Essai", tone: "mauve" as const }
      : o.id === activeId ? { label: "Dernier utilisé", tone: "emeraude" as const }
      : null;
    return {
      orgId: o.id,
      name: o.name,
      meta: [centreKind(t.type), t.city, `offre ${plan}`].filter(Boolean).join(" · "),
      role: roleLabel(role),
      badge,
      href: t.status === "suspendu" ? "/espace-suspendu" : destinationForRole(home, retour),
    };
  });
  const pending: PendingInvite[] = invites.map((i) => ({ id: i.id, orgName: i.orgName, inviter: i.inviter, role: roleLabel(i.role ?? "") }));
  const firstName = (s.user.name || "").split(" ")[0] || "";

  return (
    <div className="t-root ios ios-bg auth-screen align-start" style={{ gap: 28 }}>
      <header className="row between wrap g12 anim-fade" style={{ width: "100%", maxWidth: 760 }}>
        <Link href="/" aria-label="trame, accueil" className="tap" style={{ color: "inherit", borderRadius: 10 }}><Logo /></Link>
        <div className="row g10" style={{ minWidth: 0 }}>
          <Avatar name={s.user.name || s.user.email} />
          <span className="small muted" style={{ overflowWrap: "anywhere" }}>{s.user.email}</span>
          <SignOutLink />
        </div>
      </header>

      <main className="anim-rise-lg" style={{ width: "100%", maxWidth: 760, display: "flex", flexDirection: "column", gap: 24 }}>
        {sp.erreur ? <div className="alert alert-rouge" role="alert">L'espace n'a pas pu être ouvert. Choisissez-le de nouveau ci-dessous.</div> : null}
        {items.length ? (
          <>
            <div className="col g6">
              <h1 className="h1">Bonjour{firstName ? ` ${firstName}` : ""}, où travaillez-vous aujourd'hui ?</h1>
              <p className="muted">{items.length > 1
                ? "Votre compte est rattaché à plusieurs centres. Chaque espace est totalement séparé : vous ne voyez que les données du centre choisi."
                : "Votre compte est rattaché à ce centre. Vous pourrez changer d'espace à tout moment depuis le menu."}</p>
            </div>
            <SpacePicker items={items} invites={pending} preferred={preferred} />
          </>
        ) : (
          <>
            <div className="col g6">
              <h1 className="h1">Votre compte n'est rattaché à aucun espace</h1>
              <p className="muted">Vous êtes bien connecté, mais aucun centre de formation ne vous a encore ouvert d'accès. Si vous attendez une invitation, vérifiez qu'elle a été envoyée à <span className="strong" style={{ color: "var(--text)" }}>{s.user.email}</span>.</p>
            </div>
            <SpacePicker items={[]} invites={pending} preferred={null} />
            <div className="card card-lg" style={{ gap: 14 }}>
              <div className="col g4"><h2 className="h3">Vous dirigez un centre de formation ?</h2><p className="small muted">Créez votre espace en quelques minutes et essayez trame gratuitement pendant 14 jours, sans carte bancaire.</p></div>
              <div className="row g8 wrap"><Link className="btn btn-primary" href="/essai">Créer un espace d'essai</Link><Link className="btn" href="/tarifs">Voir les tarifs</Link></div>
            </div>
            <p className="small muted">Vous êtes apprenant, tuteur ou candidat ? Contactez votre centre de formation : il vous enverra une invitation à cette adresse.</p>
          </>
        )}
      </main>
    </div>
  );
}
