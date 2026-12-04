import { STAFF_ROLES, TIMEZONE, dateCourte, euros, heure, roleLabel } from "@trame/core";
import { and, db, eq, inArray, member, user } from "@trame/db";
import { Field } from "@trame/ui";
import type { OrgContext } from "@/lib/app/ctx";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { updateProfile, updateReferents } from "./actions";

export async function Referents({ ctx, canAdmin }: { ctx: OrgContext; canAdmin: boolean }) {
  const r = ctx.tenant.referents ?? {};
  const team = await db.select({ name: user.name, role: member.role }).from(member).innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, ctx.org.id), inArray(member.role, STAFF_ROLES as string[]))).orderBy(user.name);
  const items = [
    { key: "handicap", label: "Référent·e handicap", hint: "Obligatoire (Qualiopi, indicateur 26). Affiché sur le catalogue public et dans les convocations.", v: r.handicap },
    { key: "qualite", label: "Référent·e qualité", hint: "Interlocuteur de l'auditeur Qualiopi.", v: r.qualite },
    { key: "mobilite", label: "Référent·e mobilité", hint: "Mobilité nationale et internationale des apprentis (obligatoire en CFA).", v: r.mobilite },
  ];
  return (
    <section className="card">
      <div className="card-h">
        <div className="col g2"><h2 className="h3">Référents</h2><span className="xs faint">Choisissez un membre de l'équipe ou saisissez un nom.</span></div>
      </div>
      <ActionForm action={updateReferents} closeOnSuccess={false} className="col g12">
        <datalist id="team-names">{team.map((m) => <option key={`${m.name}-${m.role}`} value={m.name}>{roleLabel(m.role)}</option>)}</datalist>
        <fieldset disabled={!canAdmin} className="col g12" style={{ border: 0, padding: 0, margin: 0 }}>
          {items.map((i) => (
            <Field key={i.key} label={i.label} htmlFor={`ref-${i.key}`} hint={i.hint}>
              <input id={`ref-${i.key}`} name={i.key} list="team-names" className="input" defaultValue={i.v ?? ""} placeholder="Nom et prénom" />
            </Field>
          ))}
        </fieldset>
        {canAdmin ? <div className="row" style={{ justifyContent: "flex-end" }}><SubmitButton>Enregistrer les référents</SubmitButton></div> : null}
      </ActionForm>
    </section>
  );
}

export async function Preferences({ ctx }: { ctx: OrgContext }) {
  const [me] = await db.select({ phone: user.phone, locale: user.locale }).from(user).where(eq(user.id, ctx.user.id)).limit(1);
  const now = new Date();
  return (
    <>
      <section className="card">
        <div className="card-h">
          <div className="col g2"><h2 className="h3">Mon profil</h2><span className="xs faint">{ctx.user.email} · {roleLabel(ctx.role)}</span></div>
        </div>
        <ActionForm action={updateProfile} closeOnSuccess={false} className="col g12">
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 12 }}>
            <Field label="Nom affiché" htmlFor="pr-name"><input id="pr-name" name="name" className="input" defaultValue={ctx.user.name} required /></Field>
            <Field label="Téléphone" htmlFor="pr-phone" hint="Utilisé pour les rappels et les alertes cycloniques.">
              <input id="pr-phone" name="phone" type="tel" className="input" defaultValue={me?.phone ?? ""} placeholder="0692 00 00 00" />
            </Field>
          </div>
          <div className="row" style={{ justifyContent: "flex-end" }}><SubmitButton>Enregistrer mon profil</SubmitButton></div>
        </ActionForm>
      </section>
      <section className="card">
        <div className="card-h"><h2 className="h3">Réglages régionaux</h2></div>
        <div className="col g6 small">
          <div className="row between"><span className="muted">Langue</span><span className="strong">Français</span></div>
          <div className="row between"><span className="muted">Fuseau horaire</span><span className="strong">La Réunion ({TIMEZONE}, UTC+4)</span></div>
          <div className="row between"><span className="muted">Format des dates et heures</span><span className="strong">{dateCourte(now)} · {heure(now)}</span></div>
          <div className="row between"><span className="muted">Devise</span><span className="strong">Euro ({euros(123456, { decimals: true })})</span></div>
        </div>
        <p className="xs faint">Ces réglages sont communs à tous les espaces trame de La Réunion et ne sont pas modifiables pour le moment.</p>
      </section>
      <section className="card">
        <div className="card-h"><h2 className="h3">Notifications</h2></div>
        <p className="small muted">
          Vous recevez dans la cloche de l'application les alertes du Fil, les suggestions de Boost et les confirmations (contrats, factures, messages).
          Le choix des notifications reçues par e-mail sera proposé dans une prochaine version.
        </p>
      </section>
    </>
  );
}
