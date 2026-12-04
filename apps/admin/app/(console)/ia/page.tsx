import { aiUsage, and, count, db, desc, eq, gte, isNull, lt, organization, sql, tenant } from "@trame/db";
import { configuredServices } from "@trame/env";
import { PLANS, nombre, pourcent } from "@trame/core";
import { BOOST_FAST_MODEL, BOOST_MODEL } from "@trame/ai";
import { Alert, Badge, Empty, Field } from "@trame/ui";
import { AlertTriangle, BarChart3, Check, ShieldCheck, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Donut, LineChart } from "@/components/charts";
import { Delta, KpiCard, SegLinks, str } from "@/components/page";
import { FormModal } from "@/components/ui";
import { FEATURE_LABEL, planLabel, statusLabel } from "@/lib/labels";
import { can, requireConsole } from "@/lib/session";
import { updateBoostQuota } from "./actions";

export const metadata: Metadata = { title: "Boost IA" };

const PERIODS = { "7j": 7, "30j": 30, "90j": 90 } as const;
type Periode = keyof typeof PERIODS;

const MODEL_INFO: Record<string, { label: string; sub: string }> = {
  [BOOST_FAST_MODEL]: { label: "Rapide", sub: "Briefing du tableau de bord, appréciations de bulletin" },
  [BOOST_MODEL]: { label: "Rédaction", sub: "Résumés, CERFA, messages, suggestions Qualiopi" },
};

/** Latence lisible : « 420 ms » ou « 1,8 s ». */
function latence(ms: number): string {
  if (!ms) return "—";
  return ms < 1000 ? `${nombre(ms)} ms` : `${nombre(ms / 1000, 1)} s`;
}

/** Jour calendaire à La Réunion (UTC+4, sans heure d'été). */
const reunionDay = (d: Date) => new Date(d.getTime() + 4 * 3_600_000).toISOString().slice(0, 10);

export default async function IaPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireConsole();
  const params = await searchParams;
  const periode: Periode = (str(params.periode) in PERIODS ? str(params.periode) : "30j") as Periode;
  const days = PERIODS[periode];
  const canWrite = can(ctx.role, "write");

  const now = new Date();
  const since = new Date(now.getTime() - days * 86_400_000);
  const prevSince = new Date(now.getTime() - 2 * days * 86_400_000);
  const monthStart = sql`(date_trunc('month', now() at time zone 'Indian/Reunion') at time zone 'Indian/Reunion')`;
  const inPeriod = gte(aiUsage.createdAt, since);

  const [[totals], [prev], [month], daily, byFeature, byModel, ranking, [orphans], [journal]] = await Promise.all([
    db.select({
      calls: count(),
      tokensIn: sql<number>`coalesce(sum(${aiUsage.tokensIn}), 0)`.mapWith(Number),
      tokensOut: sql<number>`coalesce(sum(${aiUsage.tokensOut}), 0)`.mapWith(Number),
      avgLatency: sql<number>`coalesce(avg(${aiUsage.latencyMs}), 0)`.mapWith(Number),
      p95: sql<number>`coalesce(percentile_cont(0.95) within group (order by ${aiUsage.latencyMs}), 0)`.mapWith(Number),
      accepted: sql<number>`count(*) filter (where ${aiUsage.accepted} = true)`.mapWith(Number),
      rated: sql<number>`count(${aiUsage.accepted})`.mapWith(Number),
      orgs: sql<number>`count(distinct ${aiUsage.organizationId})`.mapWith(Number),
    }).from(aiUsage).where(inPeriod),
    db.select({ calls: count() }).from(aiUsage).where(and(gte(aiUsage.createdAt, prevSince), lt(aiUsage.createdAt, since))),
    db.select({ calls: count() }).from(aiUsage).where(sql`${aiUsage.createdAt} >= ${monthStart}`),
    db.select({
      day: sql<string>`to_char(${aiUsage.createdAt} at time zone 'Indian/Reunion', 'YYYY-MM-DD')`,
      calls: count(),
      tokens: sql<number>`coalesce(sum(${aiUsage.tokensIn} + ${aiUsage.tokensOut}), 0)`.mapWith(Number),
    }).from(aiUsage).where(inPeriod).groupBy(sql`1`),
    db.select({
      feature: aiUsage.feature,
      calls: count(),
      accepted: sql<number>`count(*) filter (where ${aiUsage.accepted} = true)`.mapWith(Number),
      rated: sql<number>`count(${aiUsage.accepted})`.mapWith(Number),
      avgLatency: sql<number>`coalesce(avg(${aiUsage.latencyMs}), 0)`.mapWith(Number),
      avgTokens: sql<number>`coalesce(avg(${aiUsage.tokensIn} + ${aiUsage.tokensOut}), 0)`.mapWith(Number),
    }).from(aiUsage).where(inPeriod).groupBy(aiUsage.feature).orderBy(desc(count())),
    db.select({
      model: aiUsage.model,
      calls: count(),
      tokens: sql<number>`coalesce(sum(${aiUsage.tokensIn} + ${aiUsage.tokensOut}), 0)`.mapWith(Number),
      avgLatency: sql<number>`coalesce(avg(${aiUsage.latencyMs}), 0)`.mapWith(Number),
    }).from(aiUsage).where(inPeriod).groupBy(aiUsage.model).orderBy(desc(count())),
    db.select({
      id: tenant.id,
      name: organization.name,
      plan: tenant.plan,
      status: tenant.status,
      quota: tenant.boostQuota,
      period: sql<number>`count(${aiUsage.id}) filter (where ${aiUsage.createdAt} >= ${since})`.mapWith(Number),
      tokens: sql<number>`coalesce(sum(${aiUsage.tokensIn} + ${aiUsage.tokensOut}) filter (where ${aiUsage.createdAt} >= ${since}), 0)`.mapWith(Number),
      month: sql<number>`count(${aiUsage.id}) filter (where ${aiUsage.createdAt} >= ${monthStart})`.mapWith(Number),
    })
      .from(tenant)
      .innerJoin(organization, eq(organization.id, tenant.id))
      .leftJoin(aiUsage, and(eq(aiUsage.organizationId, tenant.id), sql`${aiUsage.createdAt} >= least(${since}::timestamptz, ${monthStart})`))
      .groupBy(tenant.id, organization.name, tenant.plan, tenant.status, tenant.boostQuota),
    db.select({ calls: count() }).from(aiUsage).where(and(inPeriod, isNull(aiUsage.organizationId))),
    db.select({ calls: count() }).from(aiUsage),
  ]);

  const groq = configuredServices().groq;
  const t = totals!;
  const delta = prev!.calls > 0 ? ((t.calls - prev!.calls) / prev!.calls) * 100 : null;
  const acceptance = t.rated > 0 ? t.accepted / t.rated : null;

  /* Courbe par jour (jours sans appel inclus) */
  const byDay = new Map(daily.map((d) => [d.day, d]));
  const dayKeys = Array.from({ length: days }, (_, i) => reunionDay(new Date(now.getTime() - (days - 1 - i) * 86_400_000)));
  const labels = dayKeys.map((k) => `${k.slice(8, 10)}/${k.slice(5, 7)}`);
  const callsSeries = dayKeys.map((k) => byDay.get(k)?.calls ?? 0);
  const peak = Math.max(0, ...callsSeries);
  const peakDay = peak > 0 ? labels[callsSeries.indexOf(peak)] : null;

  /* Classement par espace */
  const rows = ranking
    .map((r) => ({ ...r, ratio: r.quota > 0 ? r.month / r.quota : r.month > 0 ? Infinity : 0 }))
    .sort((a, b) => b.period - a.period || b.month - a.month || a.name.localeCompare(b.name, "fr"));
  const overQuota = rows.filter((r) => r.ratio > 0.9);
  const maxFeature = Math.max(1, ...byFeature.map((f) => f.calls));
  const periodLabel = `${days} jours`;

  return (
    <div className="col g24">
      <div className="page-h">
        <div className="row g12" style={{ alignItems: "center", minWidth: 0 }}>
          <span className="boost-mark" style={{ width: 40, height: 40, borderRadius: 12 }} aria-hidden="true"><Zap className="i" style={{ width: 20, height: 20 }} /></span>
          <div className="col g4"><span className="eyebrow">Plateforme · fournisseur Groq</span><h1 className="h1">Boost IA</h1></div>
        </div>
        <div className="row g10 wrap" style={{ alignItems: "center" }}>
          {groq ? <Badge tone="emeraude" dot>Groq configuré</Badge> : <Badge tone="rouge" dot>Groq non configuré · mode repli</Badge>}
          <SegLinks base="/ia" params={params} name="periode" label="Période" value={periode} options={[{ value: "7j", label: "7 jours" }, { value: "30j", label: "30 jours" }, { value: "90j", label: "90 jours" }]} />
        </div>
      </div>

      {!groq ? (
        <Alert tone="rouge" icon={AlertTriangle} title="Boost fonctionne en mode repli">
          Aucune clé Groq n’est configurée : chaque fonction renvoie une réponse de secours déterministe et aucun nouvel appel n’est journalisé. Les chiffres ci-dessous proviennent des appels déjà enregistrés.
        </Alert>
      ) : null}

      <div className="grid cols-auto-s">
        <KpiCard label="Requêtes" value={nombre(t.calls)} foot={delta === null ? <>Aucun appel sur les {periodLabel} précédents</> : <><Delta value={delta} suffix=" %" />vs {periodLabel} précédents</>} />
        <KpiCard label="Jetons traités" value={nombre(t.tokensIn + t.tokensOut)} foot={<>{nombre(t.tokensIn)} en entrée · {nombre(t.tokensOut)} en sortie</>} />
        <KpiCard label="Latence moyenne" value={latence(Math.round(t.avgLatency))} foot={<>p95 : {latence(Math.round(t.p95))}</>} />
        <KpiCard label="Suggestions acceptées" value={acceptance === null ? "—" : pourcent(acceptance)} tone="mauve" foot={t.rated ? <>{nombre(t.accepted)} sur {nombre(t.rated)} évaluées</> : <>Aucune suggestion évaluée</>} />
        <KpiCard label="Espaces utilisateurs" value={nombre(t.orgs)} foot={<>sur {nombre(rows.length)} espaces · {nombre(month!.calls)} requêtes ce mois</>} />
      </div>

      <div className="card">
        <div className="card-h">
          <div className="col g2"><h2 className="h3">Requêtes par jour</h2><span className="small muted">{periodLabel} · heure de La Réunion{peakDay ? ` · pic le ${peakDay} (${nombre(peak)})` : ""}</span></div>
        </div>
        {t.calls > 0 ? (
          <LineChart ariaLabel={`Requêtes Boost par jour sur ${periodLabel}`} labels={labels} height={200} axisTicks={days > 30 ? 7 : 6}
            series={[{ name: "Requêtes", color: "mauve", values: callsSeries }]} />
        ) : (
          <Empty icon={BarChart3} title="Aucune requête sur la période">Boost n’a pas été sollicité sur les {periodLabel}. Essayez une période plus longue.</Empty>
        )}
      </div>

      <div className="split">
        <div className="card">
          <div className="card-h"><h2 className="h3">Usage par fonctionnalité</h2><span className="small muted">Requêtes, {periodLabel}</span></div>
          {byFeature.length ? (
            <div className="col g12">
              {byFeature.map((f) => (
                <div key={f.feature} className="col g6">
                  <div className="row between small g8"><span className="truncate">{FEATURE_LABEL[f.feature] ?? f.feature}</span><span className="num strong">{nombre(f.calls)}</span></div>
                  <div className="progress mauve" role="progressbar" aria-label={FEATURE_LABEL[f.feature] ?? f.feature} aria-valuenow={Math.round((f.calls / maxFeature) * 100)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${(f.calls / maxFeature) * 100}%` }} /></div>
                </div>
              ))}
            </div>
          ) : <Empty icon={Zap} title="Aucune fonctionnalité utilisée">Rien n’a été demandé à Boost sur la période.</Empty>}
        </div>

        <div className="col g16">
          <div className="card">
            <div className="card-h"><h2 className="h3">Modèles</h2><span className="small muted">Routage par tâche · {periodLabel}</span></div>
            {byModel.length ? (
              <Donut ariaLabel="Répartition des requêtes par modèle" size={132} thickness={14} sub="requêtes"
                segments={byModel.map((m, i) => ({ label: m.model ? `${MODEL_INFO[m.model]?.label ?? "Autre"} · ${m.model}` : "Modèle non renseigné", value: m.calls, color: i === 0 ? "mauve" : i === 1 ? "roi" : "gris" }))} />
            ) : null}
            <div className="list">
              {byModel.map((m) => (
                <div key={m.model ?? "?"} className="list-item">
                  <div className="grow col g2" style={{ minWidth: 0 }}>
                    <p className="small strong">{m.model ? MODEL_INFO[m.model]?.label ?? "Autre modèle" : "Non renseigné"} <span className="mono xs faint">{m.model ?? ""}</span></p>
                    <p className="xs muted">{m.model ? MODEL_INFO[m.model]?.sub ?? "Appel direct" : "Appels sans modèle enregistré"}</p>
                  </div>
                  <div className="col" style={{ alignItems: "flex-end" }}>
                    <span className="small num strong">{latence(Math.round(m.avgLatency))}</span>
                    <span className="xs faint num">{nombre(m.tokens)} jetons</span>
                  </div>
                </div>
              ))}
              <div className="list-item">
                <div className="grow"><p className="small strong">Service Groq</p><p className="xs muted">Sans clé ou en cas d’indisponibilité : réponse de secours, sans erreur visible</p></div>
                {groq ? <Badge tone="emeraude" dot>Configuré</Badge> : <Badge tone="rouge" dot>Non configuré</Badge>}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-h"><h2 className="h3">Quotas mensuels par plan</h2><Link className="btn btn-sm" href="/offres">Offres & modules</Link></div>
            <div className="grid" style={{ gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 8 }}>
              {(Object.keys(PLANS) as (keyof typeof PLANS)[]).map((p) => (
                <div key={p} className="card-sunk col g2" style={{ padding: 12 }}>
                  <span className="xs muted">{PLANS[p].label}</span>
                  <span className="strong num">{PLANS[p].boost ? nombre(PLANS[p].boost) : "Sur mesure"}</span>
                </div>
              ))}
            </div>
            <p className="xs faint">Valeur par défaut à la création d’un espace. Le quota de chaque espace se règle dans le classement ci-dessous.</p>
          </div>
        </div>
      </div>

      <div className="split">
        <div className="card">
          <div className="card-h"><h2 className="h3">Garde-fous</h2><Badge tone="ink">Mesuré</Badge></div>
          <div className="list">
            <div className="list-item">
              <div className="grow"><p className="small strong">Repli automatique sans IA</p><p className="xs muted">Chaque fonction de Boost a une réponse de secours si Groq ne répond pas</p></div>
              <Badge tone="emeraude"><Check className="i i-sm" />Actif</Badge>
            </div>
            <div className="list-item">
              <div className="grow"><p className="small strong">Journal de chaque appel</p><p className="xs muted">Espace, fonctionnalité, modèle, jetons et latence enregistrés</p></div>
              <span className="small num strong">{nombre(journal!.calls)} appels</span>
            </div>
            <div className="list-item">
              <div className="grow"><p className="small strong">Quota mensuel par espace</p><p className="xs muted">Consommation comptée depuis le 1er du mois (heure de La Réunion)</p></div>
              {overQuota.length ? <Badge tone="rouge" dot>{overQuota.length} au-delà de 90 %</Badge> : <Badge tone="emeraude" dot>Aucun dépassement</Badge>}
            </div>
            <div className="list-item">
              <div className="grow"><p className="small strong">Appels hors espace</p><p className="xs muted">Console et tests, non décomptés des quotas</p></div>
              <span className="small num strong">{nombre(orphans!.calls)}</span>
            </div>
          </div>
        </div>

        <div className="card card-flush">
          <div className="card-h" style={{ padding: "16px 20px" }}><h2 className="h3">Acceptation par fonctionnalité</h2><span className="small muted">{periodLabel}</span></div>
          {byFeature.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Fonctionnalité</th><th className="r">Requêtes</th><th className="r">Acceptation</th><th className="r">Latence moy.</th><th className="r">Jetons moy.</th></tr></thead>
                <tbody>
                  {byFeature.map((f) => (
                    <tr key={f.feature}>
                      <td className="strong">{FEATURE_LABEL[f.feature] ?? <span className="mono">{f.feature}</span>}</td>
                      <td className="r num">{nombre(f.calls)}</td>
                      <td className="r num">{f.rated ? pourcent(f.accepted / f.rated) : "—"}</td>
                      <td className="r num">{latence(Math.round(f.avgLatency))}</td>
                      <td className="r num">{nombre(Math.round(f.avgTokens))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div style={{ padding: 20 }}><Empty icon={BarChart3} title="Pas encore de données">Les taux d’acceptation apparaîtront dès les premiers appels.</Empty></div>}
        </div>
      </div>

      <div className="card card-flush" id="quotas">
        <div className="card-h" style={{ padding: "16px 20px" }}>
          <div className="col g2"><h2 className="h3">Classement par espace</h2><span className="small muted">Requêtes sur {periodLabel} et consommation du mois en cours par rapport au quota</span></div>
          {overQuota.length ? <Badge tone="rouge" dot>{overQuota.length} espace{overQuota.length > 1 ? "s" : ""} au-delà de 90 %</Badge> : null}
        </div>
        {rows.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Espace</th><th className="r">Requêtes</th><th className="r">Jetons</th><th style={{ minWidth: 240 }}>Ce mois / quota</th>{canWrite ? <th className="r"><span className="sr-only">Actions</span></th> : null}</tr></thead>
              <tbody>
                {rows.map((r) => {
                  const pct = Number.isFinite(r.ratio) ? r.ratio : 1;
                  const danger = r.ratio > 0.9;
                  return (
                    <tr key={r.id}>
                      <td>
                        <div className="col g2">
                          <Link href={`/espaces/${r.id}`} className="strong link">{r.name}</Link>
                          <span className="xs faint">{planLabel(r.plan)} · {statusLabel(r.status)}</span>
                        </div>
                      </td>
                      <td className="r num">{nombre(r.period)}</td>
                      <td className="r num">{nombre(r.tokens)}</td>
                      <td>
                        <div className="col g6">
                          <div className="row between xs g8">
                            <span className="num"><span className="strong">{nombre(r.month)}</span> / {r.quota > 0 ? nombre(r.quota) : "aucun quota"}</span>
                            <span className={danger ? "num strong c-rouge" : "num muted"}>{r.quota > 0 ? pourcent(r.ratio) : r.month > 0 ? "Dépassé" : "—"}</span>
                          </div>
                          <div className={`progress ${danger ? "rouge" : "mauve"}`} role="progressbar" aria-label={`Consommation de ${r.name}`} aria-valuenow={Math.round(Math.min(1, pct) * 100)} aria-valuemin={0} aria-valuemax={100}>
                            <span style={{ width: `${Math.min(100, pct * 100)}%` }} />
                          </div>
                        </div>
                      </td>
                      {canWrite ? (
                        <td className="r">
                          <FormModal trigger="Modifier le quota" title="Modifier le quota Boost" description={<>Espace <span className="strong">{r.name}</span> · consommation du mois : {nombre(r.month)} requêtes.</>}
                            action={updateBoostQuota.bind(null, r.id)} submitLabel="Enregistrer le quota">
                            <Field label="Requêtes Boost par mois" htmlFor={`quota-${r.id}`} hint={`Défaut du plan ${planLabel(r.plan)} : ${PLANS[r.plan as keyof typeof PLANS]?.boost ? nombre(PLANS[r.plan as keyof typeof PLANS].boost) : "sur mesure"}. 0 désactive Boost pour cet espace.`}>
                              <input id={`quota-${r.id}`} name="quota" type="number" className="input num" min={0} max={1_000_000} step={1} defaultValue={r.quota} required inputMode="numeric" />
                            </Field>
                          </FormModal>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div style={{ padding: 20 }}><Empty icon={ShieldCheck} title="Aucun espace">Créez un espace pour suivre sa consommation de Boost.</Empty></div>}
      </div>

      {overQuota.length ? (
        <Alert tone="rouge" icon={AlertTriangle} title={`${overQuota.length} espace${overQuota.length > 1 ? "s" : ""} au-delà de 90 % du quota mensuel`}>
          {overQuota.map((r) => r.name).join(", ")}. Augmentez le quota ou proposez l’option Boost+ avant la fin du mois.
        </Alert>
      ) : null}
    </div>
  );
}
