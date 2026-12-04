import { dateCourte, dateHeure, heure, nombre } from "@trame/core";
import { and, asc, count, course, db, desc, eq, gte, lt, room, site, trainingSession, user } from "@trame/db";
import { Card, CardHeader, Empty } from "@trame/ui";
import { CalendarDays, DoorOpen, History, Info, Pencil, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hasModule, modulePage } from "@/lib/app/ctx";
import { ActionButton } from "../../../_components/action-button";
import { Dialog } from "../../../_components/dialog";
import { InfoRow } from "../../../_components/info-row";
import { PageHeader } from "../../../_components/page-header";
import { removeSalle } from "../actions";
import { SalleForm, siteOptions } from "../_ui";

type Params = Promise<{ id: string }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function load(orgId: string, id: string) {
  if (!UUID.test(id)) return null;
  const [row] = await db.select({ r: room, siteName: site.name, siteCity: site.city }).from(room).leftJoin(site, eq(site.id, room.siteId))
    .where(and(eq(room.id, id), eq(room.organizationId, orgId))).limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const ctx = await modulePage("planning");
  const row = await load(ctx.org.id, (await params).id);
  return { title: row ? `Salle ${row.r.name}` : "Salle introuvable" };
}

const MODE: Record<string, string> = { presentiel: "Présentiel", distanciel: "Distanciel", entreprise: "En entreprise" };

export default async function SallePage({ params }: { params: Params }) {
  const ctx = await modulePage("planning");
  const { id } = await params;
  const org = ctx.org.id;
  const row = await load(org, id);
  if (!row) notFound();
  const { r } = row;
  const now = new Date();

  const cols = { c: course, sessionName: trainingSession.name, trainer: user.name };
  const [sites, upcoming, past, [{ n: total } = { n: 0 }], [{ n: week } = { n: 0 }]] = await Promise.all([
    siteOptions(org),
    db.select(cols).from(course).innerJoin(trainingSession, eq(trainingSession.id, course.sessionId)).leftJoin(user, eq(user.id, course.trainerUserId))
      .where(and(eq(course.organizationId, org), eq(course.roomId, r.id), gte(course.endsAt, now))).orderBy(asc(course.startsAt)).limit(15),
    db.select(cols).from(course).innerJoin(trainingSession, eq(trainingSession.id, course.sessionId)).leftJoin(user, eq(user.id, course.trainerUserId))
      .where(and(eq(course.organizationId, org), eq(course.roomId, r.id), lt(course.endsAt, now))).orderBy(desc(course.startsAt)).limit(8),
    db.select({ n: count() }).from(course).where(and(eq(course.organizationId, org), eq(course.roomId, r.id))),
    db.select({ n: count() }).from(course).where(and(eq(course.organizationId, org), eq(course.roomId, r.id), gte(course.startsAt, now), lt(course.startsAt, new Date(now.getTime() + 7 * 86_400_000)))),
  ]);

  const table = (rows: typeof upcoming) => (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Cours</th><th>Date</th><th>Promotion</th><th>Formateur</th></tr></thead>
        <tbody>
          {rows.map(({ c, sessionName, trainer }) => (
            <tr key={c.id}>
              <td><span className="col" style={{ lineHeight: 1.3 }}><span className="strong">{c.title}</span><span className="xs faint">{[c.module, MODE[c.mode] ?? c.mode, c.status === "annulee" ? "Annulé" : null].filter(Boolean).join(" · ")}</span></span></td>
              <td className="muted num">{dateHeure(c.startsAt)} – {heure(c.endsAt)}</td>
              <td><Link href={`/app/promotions/${c.sessionId}`}>{sessionName}</Link></td>
              <td>{c.trainerUserId ? <Link href={`/app/formateurs/${c.trainerUserId}`}>{trainer ?? c.trainerName}</Link> : <span className="muted">{c.trainerName ?? "—"}</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <PageHeader
        title={r.name}
        subtitle={row.siteName ? `${row.siteName}${row.siteCity ? ` · ${row.siteCity}` : ""} — ${r.capacity} places` : `${r.capacity} places`}
        breadcrumb={[{ label: "Salles", href: "/app/salles" }, { label: r.name }]}
        actions={
          <>
            <Dialog title="Modifier la salle" triggerClassName="btn" trigger={<><Pencil className="i i-sm" />Modifier</>}>
              <SalleForm id={r.id} sites={sites} defaults={{ name: r.name, capacity: r.capacity, siteId: r.siteId }} />
            </Dialog>
            {total === 0 ? (
              <ActionButton action={removeSalle.bind(null, r.id)} className="btn btn-danger-ghost" confirm={`Retirer la salle « ${r.name} » ? Aucun cours n'y a jamais été planifié.`}><Trash2 className="i i-sm" />Retirer</ActionButton>
            ) : null}
            <Link href={`/app/planning?salle=${r.id}`} className="btn btn-primary"><CalendarDays className="i i-sm" />Planning de la salle</Link>
          </>
        }
      />

      <div className="split-2-1">
        <div className="col g16">
          <section className="card card-flush">
            <div style={{ padding: "16px 20px 12px" }}><CardHeader title="Cours à venir" icon={CalendarDays} subtitle={`${nombre(week)} sur les 7 prochains jours`} /></div>
            {upcoming.length === 0 ? <div style={{ padding: "0 20px 20px" }}><Empty icon={CalendarDays} title="Aucun cours à venir">La salle est libre : planifiez un cours depuis le planning.</Empty></div> : table(upcoming)}
          </section>
          <section className="card card-flush">
            <div style={{ padding: "16px 20px 12px" }}><CardHeader title="Derniers cours" icon={History} /></div>
            {past.length === 0 ? <div style={{ padding: "0 20px 20px" }}><Empty icon={History} title="Aucun cours passé" /></div> : table(past)}
          </section>
        </div>
        <div className="col g16">
          <Card>
            <CardHeader title="Informations" icon={Info} />
            <dl className="col g8 small" style={{ margin: 0 }}>
              <InfoRow k="Site">{row.siteName ? <Link href={`/app/salles?site=${r.siteId}`}>{row.siteName}</Link> : "Sans site"}</InfoRow>
              <InfoRow k="Commune">{row.siteCity}</InfoRow>
              <InfoRow k="Capacité">{`${r.capacity} places`}</InfoRow>
              <InfoRow k="Cours accueillis">{nombre(total)}</InfoRow>
              <InfoRow k="Prochain cours">{upcoming[0] ? dateCourte(upcoming[0].c.startsAt) : null}</InfoRow>
            </dl>
          </Card>
          {hasModule(ctx, "emargement") ? <Link href="/app/emargement" className="card card-tight row g10" style={{ color: "var(--text)" }}>
            <span className="ic-box ic-soft"><DoorOpen className="i" /></span>
            <span className="col grow" style={{ lineHeight: 1.3 }}><span className="small strong">Émargement par QR code</span><span className="xs faint">Le QR code de chaque cours s'affiche depuis l'émargement du jour.</span></span>
          </Link> : null}
        </div>
      </div>
    </>
  );
}
