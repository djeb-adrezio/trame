import { dateHeure, nombre } from "@trame/core";
import { and, asc, count, course, db, desc, eq, gte, ilike, invitation, isNull, isNotNull, lt, member, min, or, user } from "@trame/db";
import { Avatar, Empty, Field, Kpi } from "@trame/ui";
import { CalendarDays, Clock, Mail, Plus, Presentation, UserRound } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { SQL } from "drizzle-orm";
import { hasModule, staffPage } from "@/lib/app/ctx";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { Dialog } from "../../_components/dialog";
import { PageHeader } from "../../_components/page-header";
import { SearchParamInput } from "../../_components/url-filters";
import { inviteFormateur } from "./actions";

export const metadata: Metadata = { title: "Formateurs" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function FormateursPage({ searchParams }: { searchParams: SP }) {
  const ctx = await staffPage();
  const sp = await searchParams;
  const org = ctx.org.id;
  const q = one(sp.q).trim();
  const canAdmin = ctx.role === "owner" || ctx.role === "direction";
  const planning = hasModule(ctx, "planning");
  const now = new Date();
  const in30 = new Date(now.getTime() + 30 * 86_400_000);

  const where: SQL[] = [eq(member.organizationId, org), eq(member.role, "formateur")];
  if (q) {
    const like = `%${q.replace(/[%_]/g, "").slice(0, 80)}%`;
    where.push(or(ilike(user.name, like), ilike(user.email, like))!);
  }

  const [rows, invites, upcoming, nextAt, sessions, externals] = await Promise.all([
    db.select({ userId: user.id, name: user.name, email: user.email, since: member.createdAt }).from(member).innerJoin(user, eq(user.id, member.userId))
      .where(and(...where)).orderBy(asc(user.name)),
    db.select({ id: invitation.id, email: invitation.email, expiresAt: invitation.expiresAt }).from(invitation)
      .where(and(eq(invitation.organizationId, org), eq(invitation.status, "pending"), eq(invitation.role, "formateur"))).orderBy(desc(invitation.createdAt)),
    db.select({ id: course.trainerUserId, starts: course.startsAt, ends: course.endsAt }).from(course)
      .where(and(eq(course.organizationId, org), isNotNull(course.trainerUserId), gte(course.startsAt, now), lt(course.startsAt, in30), eq(course.status, "prevue"))),
    db.select({ id: course.trainerUserId, at: min(course.startsAt) }).from(course)
      .where(and(eq(course.organizationId, org), isNotNull(course.trainerUserId), gte(course.startsAt, now), eq(course.status, "prevue"))).groupBy(course.trainerUserId),
    db.selectDistinct({ id: course.trainerUserId, sessionId: course.sessionId }).from(course)
      .where(and(eq(course.organizationId, org), isNotNull(course.trainerUserId), gte(course.endsAt, new Date(now.getTime() - 180 * 86_400_000)))),
    db.select({ name: course.trainerName, n: count() }).from(course)
      .where(and(eq(course.organizationId, org), isNull(course.trainerUserId), isNotNull(course.trainerName), gte(course.startsAt, now)))
      .groupBy(course.trainerName).orderBy(asc(course.trainerName)),
  ]);

  // Cours et heures sur 30 jours, prochain cours, promotions suivies (6 derniers mois).
  const load = new Map<string, { n: number; minutes: number }>();
  for (const u of upcoming) {
    if (!u.id) continue;
    const v = load.get(u.id) ?? { n: 0, minutes: 0 };
    v.n += 1;
    v.minutes += Math.max(0, (u.ends.getTime() - u.starts.getTime()) / 60_000);
    load.set(u.id, v);
  }
  const next = new Map(nextAt.map((x) => [x.id, x.at]));
  const promos = new Map<string, number>();
  for (const s of sessions) if (s.id) promos.set(s.id, (promos.get(s.id) ?? 0) + 1);
  const totalHours = [...load.values()].reduce((a, v) => a + v.minutes, 0) / 60;
  const active = rows.filter((r) => load.get(r.userId)?.n).length;

  return (
    <>
      <PageHeader
        title="Formateurs"
        subtitle="Les formateurs accèdent à leur portail (planning, émargement, notes). Leurs cours se planifient depuis le planning."
        breadcrumb={[{ label: "Formateurs" }]}
        actions={
          <>
            {planning ? <Link href="/app/planning" className="btn"><CalendarDays className="i i-sm" />Planning</Link> : null}
            {canAdmin ? (
              <Dialog title="Inviter un formateur" description="La personne reçoit un e-mail d'invitation valable 7 jours et accède au portail formateur." triggerClassName="btn btn-primary" trigger={<><Plus className="i i-sm" />Inviter un formateur</>}>
                <ActionForm action={inviteFormateur} className="col g12">
                  <Field label="Adresse e-mail" htmlFor="fo-email"><input id="fo-email" name="email" type="email" className="input" required placeholder="prenom.nom@exemple.re" /></Field>
                  <div className="row" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Envoi…"><Mail className="i i-sm" />Envoyer l'invitation</SubmitButton></div>
                </ActionForm>
              </Dialog>
            ) : null}
          </>
        }
      />

      <div className="grid cols-auto-s">
        <Kpi label="Formateurs" value={nombre(rows.length)} icon={Presentation} foot={invites.length ? `${invites.length} invitation${invites.length > 1 ? "s" : ""} en attente` : "dans l'équipe"} />
        <Kpi label="Actifs sous 30 jours" value={nombre(active)} icon={UserRound} foot="avec au moins un cours prévu" />
        <Kpi label="Heures planifiées" value={nombre(totalHours, totalHours % 1 ? 1 : 0)} icon={Clock} foot="sur les 30 prochains jours" />
      </div>

      <section className="card card-flush">
        <div className="row g8 wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
          <SearchParamInput placeholder="Nom ou e-mail" label="Rechercher un formateur" />
          {canAdmin ? <Link href="/app/equipe" className="btn btn-ghost btn-sm" style={{ marginLeft: "auto" }}>Rôles et accès de l'équipe</Link> : null}
        </div>
        {rows.length === 0 ? (
          <div style={{ padding: 24 }}><Empty icon={Presentation} title="Aucun formateur">{q ? "Aucun formateur ne correspond à cette recherche." : "Invitez vos formateurs : ils retrouveront leur planning et leurs feuilles d'émargement sur leur portail."}</Empty></div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Formateur</th><th className="r">Cours sous 30 jours</th><th className="r">Heures</th><th className="r">Promotions</th><th>Prochain cours</th></tr></thead>
              <tbody>
                {rows.map((r) => {
                  const l = load.get(r.userId);
                  return (
                    <tr key={r.userId}>
                      <td>
                        <Link href={`/app/formateurs/${r.userId}`} className="row g10" style={{ color: "var(--text)" }}>
                          <Avatar name={r.name} />
                          <span className="col" style={{ lineHeight: 1.3 }}><span className="strong">{r.name}</span><span className="xs faint">{r.email}</span></span>
                        </Link>
                      </td>
                      <td className="r num">{l?.n ? (planning ? <Link href={`/app/planning?formateur=${r.userId}`}>{l.n}</Link> : l.n) : <span className="faint">0</span>}</td>
                      <td className="r num">{l ? nombre(l.minutes / 60, (l.minutes / 60) % 1 ? 1 : 0) : <span className="faint">0</span>}</td>
                      <td className="r num">{promos.get(r.userId) ?? <span className="faint">0</span>}</td>
                      <td className="muted num">{next.get(r.userId) ? dateHeure(next.get(r.userId)!) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {invites.length ? (
        <section className="card card-flush">
          <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}><span className="h3">Invitations en attente</span></div>
          <div className="list list-pad">
            {invites.map((i) => (
              <div key={i.id} className="list-item" style={{ padding: "10px 16px" }}>
                <Mail className="i i-sm faint" />
                <span className="small grow">{i.email}</span>
                {i.expiresAt.getTime() < now.getTime() ? <span className="badge badge-rouge">Expirée</span> : <span className="xs muted">expire le {dateHeure(i.expiresAt)}</span>}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {externals.length ? (
        <section className="card card-flush">
          <div className="col g2" style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
            <span className="h3">Intervenants sans compte</span>
            <span className="xs muted">Noms saisis directement dans le planning. Invitez-les pour qu'ils accèdent au portail formateur.</span>
          </div>
          <div className="list list-pad">
            {externals.map((x) => (
              <div key={x.name} className="list-item" style={{ padding: "10px 16px" }}>
                <Avatar name={x.name ?? "?"} />
                <span className="small strong grow">{x.name}</span>
                {planning ? <Link className="xs" href={`/app/planning?formateur=${encodeURIComponent(`nom:${x.name}`)}`}>{x.n} cours à venir</Link> : <span className="xs muted">{x.n} cours à venir</span>}
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}

