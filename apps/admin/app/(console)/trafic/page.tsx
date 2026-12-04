import { and, db, eq, gte, inArray, learner, organization, pageView, session, sql } from "@trame/db";
import { nombre, pourcent } from "@trame/core";
import { Alert, Badge, Empty } from "@trame/ui";
import { Info, LineChart as LineIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BarChart, Heatmap, HBars, Legend, LineChart, StackBar } from "@/components/charts";
import { Delta, KpiCard, PageHeader, SegLinks, str } from "@/components/page";
import { DEVICE_LABEL, REGION_CITIES, SOURCE_LABEL } from "@/lib/labels";
import { safeDelta } from "@/lib/metrics";
import { requireConsole } from "@/lib/session";

export const metadata: Metadata = { title: "Trafic & activité" };

const PERIODS = { "7j": { days: 7, label: "7 jours" }, "30j": { days: 30, label: "30 jours" }, "90j": { days: 90, label: "90 jours" } } as const;
type P = keyof typeof PERIODS;
const PRE_SOURCES = ["catalogue", "mobile"];
const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const reunionDay = (d: Date) => new Date(d.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);
const shortDay = (ymd: string) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${ymd}T00:00:00Z`));

export default async function TraficPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireConsole();
  const params = await searchParams;
  const periode: P = (str(params.periode) in PERIODS ? str(params.periode) : "30j") as P;
  const days = PERIODS[periode].days;
  const espace = str(params.espace);
  const now = new Date();
  const since = new Date(now.getTime() - (days - 1) * 86_400_000);
  const prevSince = new Date(since.getTime() - days * 86_400_000);
  const sinceDay = reunionDay(since);
  const prevDay = reunionDay(prevSince);

  const orgPV = espace ? eq(pageView.organizationId, espace) : undefined;
  const orgL = espace ? eq(learner.organizationId, espace) : undefined;
  const inPeriod = and(gte(pageView.day, sinceDay), orgPV);
  const preWhere = and(inArray(learner.source, PRE_SOURCES), gte(learner.createdAt, since), orgL);

  const [orgs, [tot], daily, preDaily, [prePrev], sources, devices, regions, top, [sess], heat, [online]] = await Promise.all([
    db.select({ id: organization.id, name: organization.name }).from(organization).orderBy(organization.name),
    db.select({
      cur: sql<number>`coalesce(sum(${pageView.count}) filter (where ${pageView.day} >= ${sinceDay}::date), 0)`.mapWith(Number),
      prev: sql<number>`coalesce(sum(${pageView.count}) filter (where ${pageView.day} < ${sinceDay}::date), 0)`.mapWith(Number),
    }).from(pageView).where(and(gte(pageView.day, prevDay), orgPV)),
    db.select({ d: sql<string>`to_char(${pageView.day}, 'YYYY-MM-DD')`, n: sql<number>`sum(${pageView.count})`.mapWith(Number) }).from(pageView).where(inPeriod).groupBy(sql`1`).orderBy(sql`1`),
    db.select({ d: sql<string>`to_char(${learner.createdAt} at time zone 'Indian/Reunion', 'YYYY-MM-DD')`, n: sql<number>`count(*)`.mapWith(Number) }).from(learner).where(preWhere).groupBy(sql`1`),
    db.select({ n: sql<number>`count(*)`.mapWith(Number) }).from(learner).where(and(inArray(learner.source, PRE_SOURCES), gte(learner.createdAt, prevSince), sql`${learner.createdAt} < ${since}`, orgL)),
    db.select({ k: pageView.source, n: sql<number>`sum(${pageView.count})`.mapWith(Number) }).from(pageView).where(inPeriod).groupBy(pageView.source).orderBy(sql`2 desc`),
    db.select({ k: pageView.device, n: sql<number>`sum(${pageView.count})`.mapWith(Number) }).from(pageView).where(inPeriod).groupBy(pageView.device).orderBy(sql`2 desc`),
    db.select({ k: pageView.region, n: sql<number>`sum(${pageView.count})`.mapWith(Number) }).from(pageView).where(inPeriod).groupBy(pageView.region).orderBy(sql`2 desc`),
    db.select({
      id: organization.id, name: organization.name,
      visits: sql<number>`coalesce(sum(${pageView.count}), 0)`.mapWith(Number),
      pre: sql<number>`(select count(*) from learner l where l.organization_id = ${organization.id} and l.source in ('catalogue','mobile') and l.created_at >= ${since})`.mapWith(Number),
    }).from(pageView).innerJoin(organization, eq(organization.id, pageView.organizationId)).where(gte(pageView.day, sinceDay)).groupBy(organization.id, organization.name).orderBy(sql`3 desc`).limit(8),
    db.select({
      n: sql<number>`count(*)`.mapWith(Number),
      users: sql<number>`count(distinct ${session.userId})`.mapWith(Number),
      avgMin: sql<number>`coalesce(avg(extract(epoch from (least(${session.updatedAt}, ${session.expiresAt}) - ${session.createdAt})) / 60), 0)`.mapWith(Number),
    }).from(session).where(and(gte(session.createdAt, since), espace ? sql`exists (select 1 from member m where m.user_id = ${session.userId} and m.organization_id = ${espace})` : undefined)),
    db.select({
      dow: sql<number>`extract(isodow from ${session.createdAt} at time zone 'Indian/Reunion')::int`.mapWith(Number),
      h: sql<number>`extract(hour from ${session.createdAt} at time zone 'Indian/Reunion')::int`.mapWith(Number),
      n: sql<number>`count(*)`.mapWith(Number),
    }).from(session).where(and(gte(session.createdAt, new Date(now.getTime() - 90 * 86_400_000)), espace ? sql`exists (select 1 from member m where m.user_id = ${session.userId} and m.organization_id = ${espace})` : undefined)).groupBy(sql`1`, sql`2`),
    db.select({ n: sql<number>`count(distinct ${session.userId})`.mapWith(Number) }).from(session).where(and(gte(session.updatedAt, new Date(now.getTime() - 15 * 60_000)), sql`${session.expiresAt} > now()`)),
  ]);

  /* Séries quotidiennes complètes (jours sans visite = 0). */
  const dayKeys: string[] = [];
  for (let k = 0; k < days; k++) dayKeys.push(reunionDay(new Date(since.getTime() + k * 86_400_000)));
  const vMap = new Map(daily.map((d) => [d.d, d.n]));
  const pMap = new Map(preDaily.map((d) => [d.d, d.n]));
  const visits = dayKeys.map((d) => vMap.get(d) ?? 0);
  const pres = dayKeys.map((d) => pMap.get(d) ?? 0);
  const preTotal = pres.reduce((a, b) => a + b, 0);
  const conv = tot!.cur ? preTotal / tot!.cur : 0;
  const deviceTotal = devices.reduce((a, d) => a + d.n, 0);
  const mobileShare = deviceTotal ? (devices.find((d) => d.k === "mobile")?.n ?? 0) / deviceTotal : 0;
  const regionTotal = regions.reduce((a, r) => a + r.n, 0);
  const grid = DAYS.map((_, i) => Array.from({ length: 24 }, (_, h) => heat.find((x) => x.dow === i + 1 && x.h === h)?.n ?? 0));
  const peak = heat.reduce((a, b) => (b.n > a.n ? b : a), { dow: 0, h: 0, n: 0 });
  const espaceName = orgs.find((o) => o.id === espace)?.name;

  return (
    <>
      <PageHeader
        eyebrow={`Catalogues publics · applications${espaceName ? ` · ${espaceName}` : ""}`}
        title="Trafic & activité"
        actions={<>
          <Badge tone="roi" dot>{nombre(online!.n)} personne{online!.n > 1 ? "s" : ""} connectée{online!.n > 1 ? "s" : ""}</Badge>
          <SegLinks base="/trafic" params={params} name="periode" value={periode} label="Période" options={Object.entries(PERIODS).map(([value, v]) => ({ value, label: v.label }))} />
          <form action="/trafic" className="row g6">
            {periode !== "30j" ? <input type="hidden" name="periode" value={periode} /> : null}
            <select name="espace" className="select" defaultValue={espace} aria-label="Espace" style={{ width: 220, height: 32 }}>
              <option value="">Tous les espaces</option>
              {orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <button className="btn btn-sm" type="submit">Filtrer</button>
          </form>
        </>}
      />

      <div className="grid cols-auto-s">
        <KpiCard label="Visites des catalogues" value={nombre(tot!.cur)} foot={safeDelta(tot!.cur, tot!.prev) !== null ? <><Delta value={safeDelta(tot!.cur, tot!.prev)!} suffix=" %" />vs {PERIODS[periode].label} précédents</> : "Pas d’historique comparable"} />
        <KpiCard label="Pré-inscriptions" value={nombre(preTotal)} foot={safeDelta(preTotal, prePrev!.n, 5) !== null ? <><Delta value={safeDelta(preTotal, prePrev!.n, 5)!} suffix=" %" />vs période précédente</> : "Depuis le catalogue et l’app mobile"} />
        <KpiCard label="Visite → pré-inscription" value={pourcent(conv, 1)} foot="Taux de conversion des catalogues" />
        <KpiCard label="Connexions aux apps" value={nombre(sess!.n)} foot={`${nombre(sess!.users)} personnes · durée moyenne ${nombre(sess!.avgMin)} min`} />
      </div>

      <div className="card">
        <div className="card-h">
          <div className="col g2"><h2 className="h3">Visites et pré-inscriptions par jour</h2><span className="small muted">{shortDay(dayKeys[0]!)} → {shortDay(dayKeys[dayKeys.length - 1]!)}</span></div>
          <Legend items={[{ label: "Visites", color: "ink" }, { label: "Pré-inscriptions", color: "mauve" }]} />
        </div>
        {tot!.cur ? (
          <>
            <LineChart ariaLabel="Courbe des visites des catalogues par jour" height={190} labels={dayKeys.map(shortDay)} series={[{ name: "Visites", color: "ink", values: visits }]} />
            <div className="col g4">
              <span className="xs faint">Pré-inscriptions par jour ({nombre(preTotal)} au total)</span>
              <BarChart ariaLabel="Pré-inscriptions par jour" height={70} series={[{ name: "Pré-inscriptions", color: "mauve" }]} axisEvery={Math.ceil(days / 6)}
                data={dayKeys.map((d, i) => ({ label: shortDay(d), values: [pres[i]!] }))} />
            </div>
          </>
        ) : <Empty icon={LineIcon} title="Aucune visite sur la période">Les visites des catalogues publics apparaîtront ici.</Empty>}
      </div>

      <div className="grid cols-auto-l">
        <div className="card">
          <div className="card-h"><h2 className="h3">Sources de trafic</h2></div>
          {sources.length ? <HBars format="pourcent" items={sources.map((s) => ({ label: SOURCE_LABEL[s.k ?? ""] ?? s.k ?? "Inconnue", value: s.n }))} /> : <p className="small muted">Aucune donnée.</p>}
        </div>
        <div className="card">
          <div className="card-h"><h2 className="h3">Origine des visiteurs</h2><span className="small muted">Micro-régions</span></div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            {["Nord", "Sud", "Ouest", "Est"].map((r) => {
              const n = regions.find((x) => x.k === r)?.n ?? 0;
              return (
                <div key={r} className="card-sunk col g4">
                  <span className="eyebrow">{r}</span>
                  <span className="display num" style={{ fontSize: 24, fontWeight: 600 }}>{regionTotal ? pourcent(n / regionTotal) : "—"}</span>
                  <span className="xs muted">{REGION_CITIES[r]} · {nombre(n)} visites</span>
                </div>
              );
            })}
          </div>
          {regions.some((r) => r.k && !(r.k in REGION_CITIES)) ? <p className="xs faint">Hors île : {pourcent(regions.filter((r) => r.k && !(r.k in REGION_CITIES)).reduce((a, r) => a + r.n, 0) / (regionTotal || 1))} des visites.</p> : <p className="xs faint">Région déduite de l’adresse IP, sans cookie.</p>}
        </div>
        <div className="card">
          <div className="card-h"><h2 className="h3">Appareils</h2></div>
          <StackBar ariaLabel="Répartition des visites par appareil" parts={devices.map((d, i) => ({ label: DEVICE_LABEL[d.k ?? ""] ?? d.k ?? "Autre", value: d.n, color: ["ink", "roi", "doux"][i] ?? "gris" }))} />
          <Legend items={devices.map((d, i) => ({ label: `${DEVICE_LABEL[d.k ?? ""] ?? d.k ?? "Autre"} ${deviceTotal ? pourcent(d.n / deviceTotal) : ""}`, color: ["ink", "roi", "doux"][i] ?? "gris" }))} />
          {mobileShare >= 0.5 ? <Alert tone="roi" icon={Info}>{nombre(Math.round(mobileShare * 10))} visites sur 10 viennent d’un téléphone : le formulaire mobile de pré-inscription est prioritaire.</Alert> : null}
        </div>
      </div>

      <div className="split">
        <div className="card card-flush">
          <div className="card-h" style={{ padding: "16px 20px" }}><h2 className="h3">Catalogues les plus performants</h2><Link className="small" href="/espaces">Tous les espaces</Link></div>
          {top.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Espace</th><th className="r">Visites</th><th className="r">Pré-inscr.</th><th className="r">Conversion</th></tr></thead>
                <tbody>
                  {top.map((t) => {
                    const c = t.visits ? t.pre / t.visits : 0;
                    return (
                      <tr key={t.id}>
                        <td><Link className="row-link" href={`/trafic?espace=${t.id}${periode !== "30j" ? `&periode=${periode}` : ""}`}><span className="strong">{t.name}</span></Link></td>
                        <td className="r num">{nombre(t.visits)}</td>
                        <td className="r num">{nombre(t.pre)}</td>
                        <td className={`r num ${c < conv / 2 ? "c-rouge" : "strong"}`}>{pourcent(c, 1)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <div style={{ padding: 20 }}><Empty title="Aucun catalogue visité" /></div>}
        </div>
        <div className="card">
          <div className="card-h"><h2 className="h3">Heures de pointe</h2><span className="small muted">Connexions aux apps, 90 jours, heure de La Réunion</span></div>
          <Heatmap ariaLabel="Connexions par jour de la semaine et par heure" rows={DAYS} cols={Array.from({ length: 24 }, (_, h) => `${h} h`)} values={grid} />
          {peak.n ? <p className="xs faint">Pic : {DAYS[peak.dow - 1]} vers {peak.h} h ({nombre(peak.n)} connexions).</p> : <p className="xs faint">Pas encore assez de connexions.</p>}
        </div>
      </div>
    </>
  );
}
