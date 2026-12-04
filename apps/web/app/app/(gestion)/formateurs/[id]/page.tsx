import { dateCourte, dateHeure, depuis, heure, nombre, roleLabel } from "@trame/core";
import { and, asc, course, db, desc, eq, formation, gte, lt, max, member, room, session, trainingSession, user } from "@trame/db";
import { Avatar, Card, CardHeader, Empty } from "@trame/ui";
import { CalendarDays, Clock, History, Info, Mail, School } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hasModule, staffPage } from "@/lib/app/ctx";
import { InfoRow } from "../../../_components/info-row";
import { PageHeader } from "../../../_components/page-header";
import { KpiValue } from "@trame/ui/app-motion";

type Params = Promise<{ id: string }>;

async function load(orgId: string, userId: string) {
  if (!/^[\w-]{6,64}$/.test(userId)) return null;
  const [row] = await db.select({ userId: user.id, name: user.name, email: user.email, role: member.role, since: member.createdAt })
    .from(member).innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, orgId), eq(member.userId, userId))).limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const ctx = await staffPage();
  const row = await load(ctx.org.id, (await params).id);
  return { title: row ? row.name : "Formateur introuvable" };
}

export default async function FormateurPage({ params }: { params: Params }) {
  const ctx = await staffPage();
  const { id } = await params;
  const org = ctx.org.id;
  const f = await load(org, id);
  if (!f) notFound();
  const now = new Date();
  const planning = hasModule(ctx, "planning");

  const cols = { c: course, sessionName: trainingSession.name, roomName: room.name };
  const mine = and(eq(course.organizationId, org), eq(course.trainerUserId, f.userId));
  const [upcoming, past, promos, [last]] = await Promise.all([
    db.select(cols).from(course).innerJoin(trainingSession, eq(trainingSession.id, course.sessionId)).leftJoin(room, eq(room.id, course.roomId))
      .where(and(mine, gte(course.endsAt, now))).orderBy(asc(course.startsAt)).limit(12),
    db.select(cols).from(course).innerJoin(trainingSession, eq(trainingSession.id, course.sessionId)).leftJoin(room, eq(room.id, course.roomId))
      .where(and(mine, lt(course.endsAt, now))).orderBy(desc(course.startsAt)).limit(8),
    db.selectDistinct({ id: trainingSession.id, name: trainingSession.name, status: trainingSession.status, formationTitle: formation.title, endDate: trainingSession.endDate })
      .from(course).innerJoin(trainingSession, eq(trainingSession.id, course.sessionId)).innerJoin(formation, eq(formation.id, trainingSession.formationId))
      .where(mine).orderBy(desc(trainingSession.endDate)),
    db.select({ at: max(session.updatedAt) }).from(session).where(eq(session.userId, f.userId)),
  ]);
  const month = upcoming.filter((u) => u.c.startsAt.getTime() < now.getTime() + 30 * 86_400_000 && u.c.status !== "annulee");
  const hours = month.reduce((a, u) => a + (u.c.endsAt.getTime() - u.c.startsAt.getTime()) / 3_600_000, 0);

  const table = (rows: typeof upcoming) => (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Cours</th><th>Date</th><th>Promotion</th><th>Salle</th></tr></thead>
        <tbody>
          {rows.map(({ c, sessionName, roomName }) => (
            <tr key={c.id}>
              <td><span className="col" style={{ lineHeight: 1.3 }}><span className="strong">{c.title}</span><span className="xs faint">{[c.module, c.status === "annulee" ? "Annulé" : null].filter(Boolean).join(" · ") || " "}</span></span></td>
              <td className="muted num">{dateHeure(c.startsAt)} – {heure(c.endsAt)}</td>
              <td><Link href={`/app/promotions/${c.sessionId}`}>{sessionName}</Link></td>
              <td>{c.roomId && roomName ? (planning ? <Link href={`/app/salles/${c.roomId}`}>{roomName}</Link> : roomName) : <span className="muted">{c.mode === "distanciel" ? "Distanciel" : c.mode === "entreprise" ? "En entreprise" : "—"}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <PageHeader
        title={f.name}
        subtitle={roleLabel(f.role)}
        breadcrumb={[{ label: "Formateurs", href: "/app/formateurs" }, { label: f.name }]}
        actions={
          <>
            <a className="btn" href={`mailto:${f.email}`}><Mail className="i i-sm" />Écrire</a>
            {planning ? <Link href={`/app/planning?formateur=${f.userId}`} className="btn btn-primary"><CalendarDays className="i i-sm" />Son planning</Link> : null}
          </>
        }
      />

      <div className="grid cols-auto-s">
        <div className="card card-tight kpi"><span className="kpi-label"><CalendarDays className="i i-sm" />Cours sous 30 jours</span><span className="kpi-value"><KpiValue value={nombre(month.length)} /></span></div>
        <div className="card card-tight kpi"><span className="kpi-label"><Clock className="i i-sm" />Heures planifiées</span><span className="kpi-value"><KpiValue value={nombre(hours, hours % 1 ? 1 : 0)} /></span><span className="kpi-foot">sur 30 jours</span></div>
        <div className="card card-tight kpi"><span className="kpi-label"><School className="i i-sm" />Promotions</span><span className="kpi-value"><KpiValue value={nombre(promos.length)} /></span></div>
      </div>

      <div className="split-2-1">
        <div className="col g16">
          <section className="card card-flush">
            <div style={{ padding: "16px 20px 12px" }}><CardHeader title="Cours à venir" icon={CalendarDays} /></div>
            {upcoming.length === 0 ? <div style={{ padding: "0 20px 20px" }}><Empty icon={CalendarDays} title="Aucun cours à venir">Affectez ce formateur à des cours depuis le planning.</Empty></div> : table(upcoming)}
          </section>
          <section className="card card-flush">
            <div style={{ padding: "16px 20px 12px" }}><CardHeader title="Derniers cours" icon={History} /></div>
            {past.length === 0 ? <div style={{ padding: "0 20px 20px" }}><Empty icon={History} title="Aucun cours passé" /></div> : table(past)}
          </section>
        </div>
        <div className="col g16">
          <Card>
            <div className="row g10"><Avatar name={f.name} size="lg" ink /><div className="col" style={{ lineHeight: 1.3, minWidth: 0 }}><span className="strong truncate">{f.name}</span><a className="xs truncate" href={`mailto:${f.email}`}>{f.email}</a></div></div>
            <dl className="col g8 small" style={{ margin: 0 }}>
              <InfoRow k="Rôle">{roleLabel(f.role)}</InfoRow>
              <InfoRow k="Membre depuis">{dateCourte(f.since)}</InfoRow>
              <InfoRow k="Dernière connexion">{last?.at ? depuis(last.at) : "Jamais connecté·e"}</InfoRow>
            </dl>
          </Card>
          <Card>
            <CardHeader title="Promotions" icon={Info} />
            {promos.length === 0 ? <p className="small muted">Aucune promotion pour l'instant.</p> : (
              <div className="list">
                {promos.map((p) => (
                  <Link key={p.id} href={`/app/promotions/${p.id}`} className="list-item" style={{ padding: "8px 0", color: "var(--text)" }}>
                    <span className="col grow" style={{ lineHeight: 1.3, minWidth: 0 }}><span className="small strong truncate">{p.name}</span><span className="xs faint truncate">{p.formationTitle}</span></span>
                    {p.status === "terminee" ? <span className="badge">Terminée</span> : null}
                  </Link>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
