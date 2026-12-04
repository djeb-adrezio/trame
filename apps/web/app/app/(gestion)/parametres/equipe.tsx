import { STAFF_ROLES, dateHeure, depuis, nombre, roleLabel } from "@trame/core";
import { account, and, count, db, desc, eq, inArray, invitation, max, member, session, user } from "@trame/db";
import { Avatar, Empty, Field } from "@trame/ui";
import { Mail, Plus, Users, X } from "lucide-react";
import type { OrgContext } from "@/lib/app/ctx";
import { ActionButton } from "../../_components/action-button";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { Dialog } from "../../_components/dialog";
import { cancelInvite, changeMemberRole, inviteMember } from "./actions";
import { RoleSelect } from "./role-select";

const TEAM_ROLES = [...STAFF_ROLES, "formateur"] as string[];
const ASSIGNABLE = TEAM_ROLES.filter((r) => r !== "owner");
const PROVIDER_LABEL: Record<string, string> = { credential: "Mot de passe", google: "Google", microsoft: "Microsoft", "email-otp": "Code e-mail" };

export async function Equipe({ ctx, canAdmin }: { ctx: OrgContext; canAdmin: boolean }) {
  const org = ctx.org.id;
  const [rows, invites, roleCounts] = await Promise.all([
    db.select({ id: member.id, role: member.role, userId: user.id, name: user.name, email: user.email })
      .from(member).innerJoin(user, eq(user.id, member.userId))
      .where(and(eq(member.organizationId, org), inArray(member.role, TEAM_ROLES))).orderBy(user.name),
    db.select({ i: invitation, inviter: user.name }).from(invitation).innerJoin(user, eq(user.id, invitation.inviterId))
      .where(and(eq(invitation.organizationId, org), eq(invitation.status, "pending"))).orderBy(desc(invitation.createdAt)),
    db.select({ role: member.role, n: count() }).from(member).where(eq(member.organizationId, org)).groupBy(member.role),
  ]);
  const ids = rows.map((r) => r.userId);
  const [providers, activity] = ids.length
    ? await Promise.all([
        db.select({ userId: account.userId, providerId: account.providerId }).from(account).where(inArray(account.userId, ids)),
        db.select({ userId: session.userId, last: max(session.updatedAt) }).from(session).where(inArray(session.userId, ids)).groupBy(session.userId),
      ])
    : [[], []];
  const prov = new Map<string, string[]>();
  for (const p of providers) prov.set(p.userId, [...(prov.get(p.userId) ?? []), PROVIDER_LABEL[p.providerId] ?? p.providerId]);
  const act = new Map(activity.map((a) => [a.userId, a.last]));
  const portal = roleCounts.filter((r) => !TEAM_ROLES.includes(r.role));
  const roleOptions = ASSIGNABLE.map((r) => ({ value: r, label: roleLabel(r) }));
  const now = Date.now();

  return (
    <>
      <section className="card card-flush">
        <div className="row between wrap g10" style={{ padding: 16, borderBottom: "1px solid var(--line)" }}>
          <div className="col g2">
            <span className="h3">Équipe & rôles</span>
            <span className="xs faint">{rows.length} membre{rows.length > 1 ? "s" : ""} sur {nombre(ctx.tenant.quotaSeats)} sièges · connexion par code e-mail, lien magique ou mot de passe</span>
          </div>
          {canAdmin ? (
            <Dialog trigger={<><Plus className="i i-sm" />Inviter</>} triggerClassName="btn btn-sm btn-primary" title="Inviter dans l'équipe" description="La personne reçoit un e-mail d'invitation valable 7 jours.">
              <ActionForm action={inviteMember} className="col g12">
                <Field label="Adresse e-mail" htmlFor="inv-email"><input id="inv-email" name="email" type="email" className="input" required placeholder="prenom.nom@exemple.re" /></Field>
                <Field label="Rôle" htmlFor="inv-role">
                  <select id="inv-role" name="role" className="select" defaultValue="pedagogie">
                    {roleOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </Field>
                <div className="row" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Envoi…"><Mail className="i i-sm" />Envoyer l'invitation</SubmitButton></div>
              </ActionForm>
            </Dialog>
          ) : null}
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Membre</th><th>Rôle</th><th>Connexion</th><th>Dernière activité</th></tr></thead>
            <tbody>
              {rows.map((m) => {
                const self = m.userId === ctx.user.id;
                const locked = !canAdmin || self || m.role === "owner";
                const last = act.get(m.userId);
                return (
                  <tr key={m.id}>
                    <td>
                      <div className="row g10">
                        <Avatar name={m.name} />
                        <div className="col" style={{ lineHeight: 1.3 }}>
                          <span className="strong">{m.name}{self ? <span className="xs faint"> (vous)</span> : null}</span>
                          <span className="xs faint">{m.email}</span>
                        </div>
                      </div>
                    </td>
                    <td>
                      {locked ? (
                        <span className={m.role === "owner" ? "badge badge-ink" : "badge badge-outline"}>{roleLabel(m.role)}</span>
                      ) : (
                        <RoleSelect action={changeMemberRole.bind(null, m.id)} value={m.role} options={roleOptions} label={`Rôle de ${m.name}`} />
                      )}
                    </td>
                    <td><div className="row g4 wrap">{(prov.get(m.userId) ?? ["Code e-mail"]).map((p) => <span key={p} className="badge badge-outline">{p}</span>)}</div></td>
                    <td className="muted">{last ? depuis(last) : "Jamais connecté·e"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card card-flush">
        <div className="row between" style={{ padding: 16, borderBottom: "1px solid var(--line)" }}>
          <div className="col g2"><span className="h3">Invitations en attente</span><span className="xs faint">Les invitations expirent au bout de 7 jours.</span></div>
          <span className="badge">{invites.length}</span>
        </div>
        {invites.length === 0 ? (
          <Empty icon={Mail} title="Aucune invitation en attente" />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Adresse</th><th>Rôle</th><th>Invitée par</th><th>Expiration</th><th className="r">Action</th></tr></thead>
              <tbody>
                {invites.map(({ i, inviter }) => (
                  <tr key={i.id}>
                    <td className="strong">{i.email}</td>
                    <td><span className="badge badge-outline">{roleLabel(i.role)}</span></td>
                    <td className="muted">{inviter}</td>
                    <td>{i.expiresAt.getTime() < now ? <span className="badge badge-rouge">Expirée</span> : <span className="muted">{dateHeure(i.expiresAt)}</span>}</td>
                    <td className="r">
                      {canAdmin ? (
                        <ActionButton action={cancelInvite.bind(null, i.id)} className="btn btn-sm btn-danger-ghost" confirm={`Annuler l'invitation de ${i.email} ?`}>
                          <X className="i i-sm" />Annuler
                        </ActionButton>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-h"><h2 className="h3">Comptes des portails</h2><Users className="i faint" /></div>
        <p className="small muted">Ces comptes accèdent uniquement à leur portail (apprenant, entreprise, candidat). Ils ne consomment pas de siège de l'équipe.</p>
        <div className="row g8 wrap">
          {portal.length === 0 ? <span className="small muted">Aucun compte de portail.</span> : null}
          {portal.map((p) => <span key={p.role} className="badge badge-outline">{roleLabel(p.role)} · {nombre(p.n)}</span>)}
        </div>
      </section>
    </>
  );
}
