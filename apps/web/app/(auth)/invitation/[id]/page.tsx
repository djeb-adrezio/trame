import { dateLongue, initiales, ROLES } from "@trame/core";
import { db, eq, invitation, organization, user } from "@trame/db";
import type { Metadata } from "next";
import Link from "next/link";
import { AuthScreen } from "@/lib/public/auth-ui";
import { getSession } from "@/lib/session";
import { AcceptInvitation, SwitchAccount } from "./accept";

export const metadata: Metadata = { title: "Invitation", robots: { index: false } };

const roleLabel = (r: string | null) => (r ?? "").split(",").map((x) => (ROLES as Record<string, { label: string }>)[x.trim()]?.label ?? x).filter(Boolean).join(" · ");

export default async function InvitationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [inv] = /^[\w-]{8,80}$/.test(id)
    ? await db.select({ i: invitation, orgName: organization.name, slug: organization.slug, inviter: user.name })
      .from(invitation)
      .innerJoin(organization, eq(organization.id, invitation.organizationId))
      .innerJoin(user, eq(user.id, invitation.inviterId))
      .where(eq(invitation.id, id)).limit(1)
    : [];

  if (!inv) {
    return (
      <AuthScreen>
        <div className="col g6"><h1 className="h1">Invitation introuvable</h1><p className="muted">Ce lien d'invitation n'existe pas ou a été supprimé. Demandez au centre de vous envoyer une nouvelle invitation.</p></div>
        <Link className="btn btn-lg btn-block" href="/connexion">Aller à la connexion</Link>
      </AuthScreen>
    );
  }

  const { i, orgName, slug, inviter } = inv;
  const role = roleLabel(i.role);
  const session = await getSession();
  const self = `/invitation/${i.id}`;
  const expired = i.expiresAt.getTime() < Date.now();

  const head = (
    <div className="row g12">
      <span className="avatar avatar-sq avatar-lg avatar-ink" aria-hidden="true">{initiales(orgName)}</span>
      <div className="col"><span className="strong">{orgName}</span><span className="small muted">Invitation de {inviter}</span></div>
    </div>
  );

  if (i.status === "accepted") {
    return (
      <AuthScreen>
        {head}
        <div className="col g6"><h1 className="h1">Invitation déjà acceptée</h1><p className="muted">Vous avez déjà rejoint l'espace {orgName}. Connectez-vous pour y accéder.</p></div>
        <a className="btn btn-primary btn-lg btn-block" href={`/connexion/suite?espace=${encodeURIComponent(slug)}`}>Ouvrir l'espace</a>
      </AuthScreen>
    );
  }
  if (i.status === "rejected" || i.status === "canceled") {
    return (
      <AuthScreen>
        {head}
        <div className="col g6"><h1 className="h1">Invitation {i.status === "rejected" ? "refusée" : "annulée"}</h1><p className="muted">{i.status === "rejected" ? "Vous avez refusé cette invitation." : `${orgName} a annulé cette invitation.`} Si c'est une erreur, demandez à {inviter} de vous en renvoyer une.</p></div>
        <Link className="btn btn-lg btn-block" href="/connexion">Aller à la connexion</Link>
      </AuthScreen>
    );
  }
  if (expired) {
    return (
      <AuthScreen>
        {head}
        <div className="col g6"><h1 className="h1">Invitation expirée</h1><p className="muted">Cette invitation n'est plus valable depuis le {dateLongue(i.expiresAt)}. Demandez à {inviter} de vous en renvoyer une depuis les paramètres de l'espace {orgName}.</p></div>
        <Link className="btn btn-lg btn-block" href="/connexion">Aller à la connexion</Link>
      </AuthScreen>
    );
  }

  const intro = (
    <div className="col g6">
      <h1 className="h1">Rejoindre {orgName}</h1>
      <p className="muted">{inviter} vous invite à rejoindre l'espace de {orgName} sur trame{role ? <>, en tant que <span className="strong" style={{ color: "var(--text)" }}>{role.toLowerCase()}</span></> : null}. Invitation valable jusqu'au {dateLongue(i.expiresAt)}.</p>
    </div>
  );

  if (!session) {
    const q = new URLSearchParams({ email: i.email, retour: self, espace: slug });
    return (
      <AuthScreen>
        {head}
        {intro}
        <div className="card-sunk col g4"><span className="xs faint">Invitation envoyée à</span><span className="strong" style={{ overflowWrap: "anywhere" }}>{i.email}</span></div>
        <Link className="btn btn-primary btn-lg btn-block" href={`/connexion?${q}`}>Me connecter pour accepter</Link>
        <p className="xs faint">Pas encore de compte ? Il sera créé automatiquement à la première connexion avec cette adresse : vous recevrez un code à 6 chiffres par e-mail.</p>
      </AuthScreen>
    );
  }

  if (session.user.email.toLowerCase() !== i.email.toLowerCase()) {
    return (
      <AuthScreen>
        {head}
        <div className="col g6"><h1 className="h1">Cette invitation n'est pas pour ce compte</h1><p className="muted">Elle a été envoyée à <span className="strong" style={{ color: "var(--text)" }}>{i.email}</span>, mais vous êtes connecté avec {session.user.email}. Connectez-vous avec la bonne adresse pour l'accepter.</p></div>
        <SwitchAccount href={`/connexion?${new URLSearchParams({ email: i.email, retour: self })}`} />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen>
      {head}
      {intro}
      <AcceptInvitation invitationId={i.id} orgName={orgName} slug={slug} />
    </AuthScreen>
  );
}
