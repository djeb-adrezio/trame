import { dateHeure, nombre } from "@trame/core";
import { and, asc, count, course, db, eq, gte, ilike, isNull, lt, min, room, site } from "@trame/db";
import { Empty, Kpi } from "@trame/ui";
import { Building, CalendarDays, DoorOpen, Filter, Plus, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { SQL } from "drizzle-orm";
import { hasModule, modulePage } from "@/lib/app/ctx";
import { Dialog } from "../../_components/dialog";
import { PageHeader } from "../../_components/page-header";
import { SearchParamInput, SelectParam } from "../../_components/url-filters";
import { SalleForm, siteOptions } from "./_ui";

export const metadata: Metadata = { title: "Salles" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function SallesPage({ searchParams }: { searchParams: SP }) {
  const ctx = await modulePage("planning");
  const sp = await searchParams;
  const org = ctx.org.id;
  const q = one(sp.q).trim();
  const siteId = one(sp.site);
  const now = new Date();
  const week = new Date(now.getTime() + 7 * 86_400_000);

  const where: SQL[] = [eq(room.organizationId, org)];
  if (siteId === "aucun") where.push(isNull(room.siteId));
  else if (siteId) where.push(eq(room.siteId, siteId));
  if (q) where.push(ilike(room.name, `%${q.replace(/[%_]/g, "").slice(0, 80)}%`));

  const [sites, rows, usage, next] = await Promise.all([
    siteOptions(org),
    db.select({ r: room, siteName: site.name, siteCity: site.city }).from(room).leftJoin(site, eq(site.id, room.siteId))
      .where(and(...where)).orderBy(asc(site.name), asc(room.name)),
    db.select({ id: course.roomId, n: count() }).from(course)
      .where(and(eq(course.organizationId, org), gte(course.startsAt, now), lt(course.startsAt, week))).groupBy(course.roomId),
    db.select({ id: course.roomId, at: min(course.startsAt) }).from(course)
      .where(and(eq(course.organizationId, org), gte(course.startsAt, now))).groupBy(course.roomId),
  ]);
  const used = new Map(usage.map((u) => [u.id, u.n]));
  const nextAt = new Map(next.map((u) => [u.id, u.at]));
  const places = rows.reduce((a, x) => a + x.r.capacity, 0);
  const busy = rows.filter((x) => used.get(x.r.id)).length;
  const filtered = Boolean(q || siteId);

  return (
    <>
      <PageHeader
        title="Salles"
        subtitle="Les salles servent au planning (détection des conflits) et à l'émargement par QR code."
        breadcrumb={[{ label: "Salles" }]}
        actions={
          <>
            {hasModule(ctx, "catalogue") ? <Link href="/app/catalogue?onglet=sites" className="btn"><Building className="i i-sm" />Gérer les sites</Link> : null}
            <Dialog title="Nouvelle salle" triggerClassName="btn btn-primary" trigger={<><Plus className="i i-sm" />Nouvelle salle</>}>
              <SalleForm id={null} sites={sites} defaults={{ siteId: siteId && siteId !== "aucun" ? siteId : undefined }} />
            </Dialog>
          </>
        }
      />

      <div className="grid cols-auto-s">
        <Kpi label="Salles" value={nombre(rows.length)} icon={DoorOpen} foot={filtered ? "correspondant aux filtres" : `sur ${nombre(sites.length)} site${sites.length > 1 ? "s" : ""}`} />
        <Kpi label="Places" value={nombre(places)} icon={Users} />
        <Kpi label="Occupées sous 7 jours" value={nombre(busy)} icon={CalendarDays} foot="salles avec au moins un cours" />
      </div>

      <section className="card card-flush">
        <div className="row g8 wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
          <SearchParamInput placeholder="Nom de la salle" label="Rechercher une salle" />
          <SelectParam param="site" label="Site" allLabel="Tous les sites" options={[...sites.map((s) => ({ value: s.id, label: s.label })), { value: "aucun", label: "Sans site" }]} />
          {filtered ? <Link href="/app/salles" className="btn btn-ghost btn-sm"><Filter className="i i-sm" />Réinitialiser</Link> : null}
        </div>
        {rows.length === 0 ? (
          <div style={{ padding: 24 }}><Empty icon={DoorOpen} title="Aucune salle">{filtered ? "Aucune salle ne correspond à ces filtres." : "Ajoutez vos salles pour planifier les cours et éviter les conflits."}</Empty></div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Salle</th><th>Site</th><th className="r">Capacité</th><th className="r">Cours sous 7 jours</th><th>Prochain cours</th></tr></thead>
              <tbody>
                {rows.map(({ r, siteName, siteCity }) => (
                  <tr key={r.id}>
                    <td>
                      <Link href={`/app/salles/${r.id}`} className="row g10" style={{ color: "var(--text)" }}>
                        <span className="ic-box ic-soft" style={{ width: 30, height: 30, borderRadius: 8 }}><DoorOpen className="i i-sm" /></span>
                        <span className="strong">{r.name}</span>
                      </Link>
                    </td>
                    <td className="muted">{siteName ? `${siteName}${siteCity ? ` · ${siteCity}` : ""}` : "Sans site"}</td>
                    <td className="r num">{r.capacity}</td>
                    <td className="r num">{used.get(r.id) ? <Link href={`/app/planning?salle=${r.id}`}>{used.get(r.id)}</Link> : <span className="faint">0</span>}</td>
                    <td className="muted num">{nextAt.get(r.id) ? dateHeure(nextAt.get(r.id)!) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
