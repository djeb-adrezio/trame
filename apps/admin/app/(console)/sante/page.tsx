import { aiUsage, and, auditLog, count, cycloneAlert, db, desc, eq, gt, gte, inArray, invitation, isNotNull, isNull, licenceActivation, lt, lte, platformInvoice, sql, supportTicket, tenant, announcement } from "@trame/db";
import { configuredServices, env } from "@trame/env";
import { LOCAL_MAILBOX } from "@trame/auth/email";
import { dateHeure, depuis, euros, heure, nombre } from "@trame/core";
import { Alert, Badge, Empty } from "@trame/ui";
import { Activity, AlertTriangle, Check, CloudLightning, Database, Globe, Monitor, Smartphone, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { existsSync } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { version as reactVersion } from "react";
import nextPkg from "next/package.json";
import adminPkg from "@/package.json";
import { HBars } from "@/components/charts";
import { CYCLONE_LEVEL } from "@/lib/labels";
import { requireConsole } from "@/lib/session";

export const metadata: Metadata = { title: "Santé & infrastructure" };

/* ---------------------------------------------------------------------
 * Mesures
 * ------------------------------------------------------------------- */
const SAMPLES = 5;

async function measureDb() {
  const ms: number[] = [];
  let error: string | null = null;
  for (let i = 0; i < SAMPLES; i++) {
    const t0 = performance.now();
    try {
      await db.execute(sql`select 1`);
      ms.push(performance.now() - t0);
    } catch (e) {
      error = e instanceof Error ? e.message : "Erreur inconnue";
      break;
    }
  }
  return { ms, error };
}

type Row = Record<string, unknown>;
async function rows(q: ReturnType<typeof sql>): Promise<Row[]> {
  try {
    return (await db.execute(q)).rows as Row[];
  } catch {
    return [];
  }
}

function octets(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "0 o";
  const u = ["o", "Ko", "Mo", "Go", "To"];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${nombre(n / 1024 ** i, i >= 2 ? 1 : 0)} ${u[i]}`;
}
const ms = (v: number) => `${nombre(v, v < 10 ? 1 : 0)} ms`;

function findRoot(): string | null {
  let dir = resolve(process.cwd());
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const p = dirname(dir);
    if (p === dir) break;
    dir = p;
  }
  return null;
}

async function appVersion(root: string | null, app: string): Promise<string | null> {
  if (!root) return null;
  try {
    return (JSON.parse(await readFile(join(root, "apps", app, "package.json"), "utf8")) as { version?: string }).version ?? null;
  } catch {
    return null;
  }
}

/** E-mails des dernières 24 h dans la boîte locale (développement). Les doublons immédiats sont ignorés. */
async function localMails() {
  if (env.isProduction) return null;
  const file = LOCAL_MAILBOX();
  try {
    const [raw, st] = await Promise.all([readFile(file, "utf8"), stat(file)]);
    const since = Date.now() - 86_400_000;
    const list: { to: string; subject: string; at: number; tag: string }[] = [];
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      try {
        const m = JSON.parse(line) as { to?: string; subject?: string; at?: string; tag?: string };
        const at = m.at ? Date.parse(m.at) : NaN;
        if (!Number.isFinite(at) || at < since) continue;
        const prev = list[list.length - 1];
        if (prev && prev.to === m.to && prev.subject === m.subject && Math.abs(at - prev.at) < 1500) continue;
        list.push({ to: m.to ?? "", subject: m.subject ?? "", at, tag: m.tag ?? "autre" });
      } catch { /* ligne illisible ignorée */ }
    }
    const byTag = new Map<string, number>();
    for (const m of list) byTag.set(m.tag, (byTag.get(m.tag) ?? 0) + 1);
    return { total: list.length, byTag: [...byTag.entries()].sort((a, b) => b[1] - a[1]), size: st.size, last: list.length ? new Date(list[list.length - 1]!.at) : null };
  } catch {
    return { total: 0, byTag: [] as [string, number][], size: 0, last: null };
  }
}

/** Région Neon déduite de l'hôte (sans jamais afficher l'URL de connexion). */
function neonInfo() {
  if (env.isLocalDb) return { label: "Base locale (PGlite)", pooled: false };
  try {
    const host = new URL(env.DATABASE_URL).hostname;
    const m = host.match(/\.([a-z]{2}-[a-z]+-\d)\.(aws|azure)\.neon\.tech$/);
    return { label: m ? `${m[2]!.toUpperCase()} · ${m[1]}` : "Région non déterminée", pooled: host.includes("-pooler") };
  } catch {
    return { label: "Région non déterminée", pooled: false };
  }
}

export default async function SantePage() {
  await requireConsole();
  const now = new Date();
  const services = configuredServices();
  const root = findRoot();
  const today = now.toISOString().slice(0, 10);

  const [
    dbm, versionRows, sizeRows, connRows, tableRows,
    [dedicated], [invPending], [invExpired], [annDue], [annLater], [nextAnn], [unpaid], [overdue], [ticketsOpen], [ticketsHigh],
    [lastAi], [ai24], desktopVersions, errors, cyclone, mails, webV, desktopV, mobileV,
  ] = await Promise.all([
    measureDb(),
    rows(sql`show server_version`),
    rows(sql`select pg_database_size(current_database())::bigint as bytes`),
    rows(sql`select count(*)::int as n from pg_stat_activity where datname = current_database()`),
    rows(sql`select relname as name, pg_total_relation_size(relid)::bigint as bytes, n_live_tup::bigint as rows from pg_stat_user_tables where schemaname = 'public' order by pg_total_relation_size(relid) desc limit 12`),
    db.select({ n: count(), withProject: sql<number>`count(${tenant.neonProjectId})`.mapWith(Number) }).from(tenant).where(eq(tenant.hosting, "dedie")),
    db.select({ n: count() }).from(invitation).where(and(eq(invitation.status, "pending"), gt(invitation.expiresAt, now))),
    db.select({ n: count() }).from(invitation).where(and(eq(invitation.status, "pending"), lte(invitation.expiresAt, now))),
    db.select({ n: count() }).from(announcement).where(and(isNotNull(announcement.scheduledAt), isNull(announcement.sentAt), lte(announcement.scheduledAt, now))),
    db.select({ n: count() }).from(announcement).where(and(isNotNull(announcement.scheduledAt), isNull(announcement.sentAt), gt(announcement.scheduledAt, now))),
    db.select({ at: announcement.scheduledAt, title: announcement.title }).from(announcement).where(and(isNull(announcement.sentAt), gt(announcement.scheduledAt, now))).orderBy(announcement.scheduledAt).limit(1),
    db.select({ n: count(), cents: sql<number>`coalesce(sum(${platformInvoice.amountCents}), 0)`.mapWith(Number) }).from(platformInvoice).where(eq(platformInvoice.status, "impayee")),
    db.select({ n: count() }).from(platformInvoice).where(and(eq(platformInvoice.status, "en_attente"), lt(platformInvoice.dueAt, today))),
    db.select({ n: count() }).from(supportTicket).where(inArray(supportTicket.status, ["ouvert", "en_cours"])),
    db.select({ n: count() }).from(supportTicket).where(and(inArray(supportTicket.status, ["ouvert", "en_cours"]), eq(supportTicket.priority, "haute"))),
    db.select({ at: sql<string | null>`max(${aiUsage.createdAt})` }).from(aiUsage),
    db.select({ n: count(), avg: sql<number>`coalesce(avg(${aiUsage.latencyMs}), 0)`.mapWith(Number) }).from(aiUsage).where(gte(aiUsage.createdAt, new Date(now.getTime() - 86_400_000))),
    db.select({ v: licenceActivation.appVersion, n: count() }).from(licenceActivation)
      .where(and(isNull(licenceActivation.revokedAt), gte(licenceActivation.lastSeenAt, new Date(now.getTime() - 30 * 86_400_000))))
      .groupBy(licenceActivation.appVersion).orderBy(desc(count())),
    db.select({
      action: auditLog.action, result: auditLog.result, n: count(),
      orgs: sql<number>`count(distinct ${auditLog.organizationId})`.mapWith(Number),
      last: sql<string>`max(${auditLog.createdAt})`,
    }).from(auditLog).where(and(inArray(auditLog.result, ["erreur", "bloque"]), gte(auditLog.createdAt, new Date(now.getTime() - 7 * 86_400_000))))
      .groupBy(auditLog.action, auditLog.result).orderBy(desc(count())).limit(10),
    db.select().from(cycloneAlert).where(eq(cycloneAlert.active, true)).orderBy(desc(cycloneAlert.startsAt)).limit(1),
    localMails(),
    appVersion(root, "web"), appVersion(root, "desktop"), appVersion(root, "mobile"),
  ]);

  const dbOk = !dbm.error && dbm.ms.length === SAMPLES;
  const lat = dbm.ms.length ? { min: Math.min(...dbm.ms), max: Math.max(...dbm.ms), avg: dbm.ms.reduce((a, b) => a + b, 0) / dbm.ms.length } : null;
  const pgVersion = String(versionRows[0]?.server_version ?? "—");
  const dbBytes = Number(sizeRows[0]?.bytes ?? 0);
  const connections = connRows.length ? Number(connRows[0]?.n ?? 0) : null;
  const tables = tableRows.map((r) => ({ name: String(r.name), bytes: Number(r.bytes ?? 0), rows: Number(r.rows ?? 0) }));
  const neon = neonInfo();
  const activeCyclone = cyclone[0] ?? null;
  const configured = Object.values(services).filter(Boolean).length;
  const totalServices = Object.keys(services).length;
  const desktopTotal = desktopVersions.reduce((a, v) => a + v.n, 0);

  const SERVICES: { name: string; sub: string; on: boolean; critical?: boolean; detail: React.ReactNode; offDetail: string }[] = [
    {
      name: "Base Neon", sub: "Postgres · données de tous les espaces", on: services.neon, critical: true,
      detail: dbOk && lat ? <>Répond en {ms(lat.avg)} · {neon.label}{neon.pooled ? " · connexion poolée" : ""}</> : <span className="c-rouge">Injoignable : {dbm.error ?? "délai dépassé"}</span>,
      offDetail: dbOk ? "Base locale de développement (PGlite)" : "Base locale injoignable",
    },
    { name: "API Neon", sub: "Création des bases dédiées", on: services.neonApi, detail: <>{nombre(dedicated!.n)} espace{dedicated!.n > 1 ? "s" : ""} en hébergement dédié · {nombre(dedicated!.withProject)} projet{dedicated!.withProject > 1 ? "s" : ""} relié{dedicated!.withProject > 1 ? "s" : ""}</>, offDetail: "Les bases dédiées doivent être créées à la main" },
    { name: "E-mails transactionnels", sub: "Resend", on: services.resend, detail: <>Envoi réel · adresses de démo copiées dans la boîte locale{env.isProduction ? "" : " (développement)"}</>, offDetail: "E-mails copiés dans .data/mails.jsonl (/dev/mails)" },
    {
      name: "Boost IA", sub: "Groq", on: services.groq,
      detail: lastAi!.at ? <>Dernier appel {depuis(lastAi!.at)} · {nombre(ai24!.n)} appel{ai24!.n > 1 ? "s" : ""} sur 24 h{ai24!.n ? ` · ${ms(ai24!.avg)} en moyenne` : ""}</> : "Aucun appel enregistré",
      offDetail: "Mode repli : réponses de secours sans IA",
    },
    { name: "Paiements", sub: "Stripe", on: services.stripe, detail: <>{env.stripeTestMode ? "Mode test (aucun paiement réel)" : "Mode production"} · webhook {env.STRIPE_WEBHOOK_SECRET ? "signé" : "non configuré"}</>, offDetail: "Paiement en ligne indisponible" },
    { name: "Stockage de fichiers", sub: "Vercel Blob · pièces, PDF, signatures", on: services.blob, detail: "Jeton configuré", offDetail: "Dépôt de fichiers indisponible" },
    { name: "Connexion Google", sub: "OAuth", on: services.google, detail: "Identifiants configurés", offDetail: "Bouton « Continuer avec Google » masqué" },
    { name: "Connexion Microsoft", sub: "OAuth · Entra ID", on: services.microsoft, detail: `Identifiants configurés · locataire ${env.MICROSOFT_TENANT_ID}`, offDetail: "Bouton « Continuer avec Microsoft » masqué" },
  ];
  const criticalDown = !dbOk;

  return (
    <div className="col g24">
      <div className="page-h">
        <div className="col g6"><span className="eyebrow">Plateforme</span><h1 className="h1">Santé & infrastructure</h1></div>
        <div className="row g10 wrap" style={{ alignItems: "center" }}>
          <span className="small muted">Mesuré à {heure(now)}</span>
          <Link className="btn btn-sm" href="/sante" prefetch={false}><Activity className="i i-sm" />Mesurer à nouveau</Link>
          <Link className="btn btn-sm" href="/communication">Programmer une maintenance</Link>
        </div>
      </div>

      {activeCyclone ? (
        <Alert tone="rouge" icon={CloudLightning} title={`${CYCLONE_LEVEL[activeCyclone.level] ?? activeCyclone.level}${activeCyclone.name ? ` · ${activeCyclone.name}` : ""} en cours`}
          action={<Link className="btn btn-sm" href="/securite#cyclone">Gérer l’alerte</Link>}>
          {activeCyclone.message} Déclenchée {depuis(activeCyclone.startsAt)}.
        </Alert>
      ) : null}

      <div className={criticalDown ? "card" : "card card-ink"} style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 16, ...(criticalDown ? { borderColor: "var(--rouge-line)", background: "var(--rouge-tint)" } : {}) }}>
        <span className={criticalDown ? "ic-box ic-rouge" : "ic-box"} style={criticalDown ? undefined : { background: "var(--on-ink)", color: "var(--ink)" }} aria-hidden="true">
          {criticalDown ? <AlertTriangle className="i" /> : <Check className="i" />}
        </span>
        <div className="grow">
          <p className="strong">{criticalDown ? "La base de données ne répond pas" : "La base de données et la console répondent"}</p>
          <p className="small" style={{ opacity: 0.75 }}>{configured} service{configured > 1 ? "s" : ""} configuré{configured > 1 ? "s" : ""} sur {totalServices} · la disponibilité historique n’est pas encore mesurée (aucune sonde externe)</p>
        </div>
        <div className="col" style={{ alignItems: "flex-end" }}>
          <span className="display num" style={{ fontSize: 26, fontWeight: 600 }}>{lat ? ms(lat.avg) : "—"}</span>
          <span className="xs" style={{ opacity: 0.75 }}>latence moyenne de la base ({dbm.ms.length} mesure{dbm.ms.length > 1 ? "s" : ""})</span>
        </div>
      </div>

      <section className="card card-flush" aria-labelledby="services-t">
        <div className="card-h" style={{ padding: "16px 20px" }}>
          <h2 id="services-t" className="h3">Services</h2>
          <div className="legend"><span><i className="sw" style={{ background: "var(--emeraude)" }} />Configuré</span><span><i className="sw" style={{ background: "var(--text-4)" }} />Non configuré</span><span><i className="sw" style={{ background: "var(--rouge)" }} />En panne</span></div>
        </div>
        <div className="list list-pad">
          <div className="list-item" style={{ flexWrap: "wrap" }}>
            <div className="col" style={{ width: 230 }}><span className="small strong">Console d’administration</span><span className="xs muted">Next.js {nextPkg.version} · cette page</span></div>
            <span className="small grow muted" style={{ minWidth: 220 }}>Rendue côté serveur à {heure(now)}</span>
            <Badge tone="emeraude" dot>En ligne</Badge>
          </div>
          {SERVICES.map((s) => {
            const down = s.critical && !dbOk;
            return (
              <div key={s.name} className="list-item" style={{ flexWrap: "wrap" }}>
                <div className="col" style={{ width: 230 }}><span className="small strong">{s.name}</span><span className="xs muted">{s.sub}</span></div>
                <span className="small grow muted" style={{ minWidth: 220 }}>{s.on ? s.detail : s.offDetail}</span>
                {down ? <Badge tone="rouge" dot><X className="i i-sm" />En panne</Badge> : s.on ? <Badge tone="emeraude" dot>Configuré</Badge> : <Badge tone="outline">Non configuré</Badge>}
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid cols-auto-l">
        <section className="card" aria-labelledby="db-t">
          <div className="card-h"><h2 id="db-t" className="h3">Base de données</h2><Badge tone="outline">{neon.label}</Badge></div>
          <div className="grid" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            <div className="card-sunk col g2"><span className="xs muted">Latence (min / moy. / max)</span><span className="strong num">{lat ? `${ms(lat.min)} / ${ms(lat.avg)} / ${ms(lat.max)}` : "—"}</span></div>
            <div className="card-sunk col g2"><span className="xs muted">Version de Postgres</span><span className="strong num">{pgVersion}</span></div>
            <div className="card-sunk col g2"><span className="xs muted">Taille de la base</span><span className="strong num">{dbBytes ? octets(dbBytes) : "—"}</span></div>
            <div className="card-sunk col g2"><span className="xs muted">Connexions ouvertes</span><span className="strong num">{connections === null ? "Non mesuré" : nombre(connections)}</span></div>
            <div className="card-sunk col g2"><span className="xs muted">Hébergements dédiés</span><span className="strong num">{nombre(dedicated!.n)}</span></div>
            <div className="card-sunk col g2"><span className="xs muted">Calcul (autoscaling)</span><span className="strong faint">Non mesuré</span></div>
          </div>
          <p className="xs faint">{SAMPLES} requêtes « select 1 » chronométrées depuis le serveur de la console, à chaque affichage.</p>
        </section>

        <section className="card" aria-labelledby="queue-t">
          <div className="card-h"><h2 id="queue-t" className="h3">Files d’attente</h2><span className="small muted">Éléments en attente de traitement</span></div>
          <div className="list">
            <div className="list-item"><span className="grow small">Invitations en attente{invExpired!.n ? <span className="xs faint"> · {invExpired!.n} expirée{invExpired!.n > 1 ? "s" : ""}</span> : null}</span><Badge tone={invPending!.n ? "roi" : "neutral"}>{nombre(invPending!.n)}</Badge></div>
            <div className="list-item">
              <span className="grow small">Annonces programmées{nextAnn ? <span className="xs faint"> · prochaine le {dateHeure(nextAnn.at)}</span> : null}{annDue!.n ? <span className="xs c-rouge"> · {annDue!.n} en retard</span> : null}</span>
              <Badge tone={annDue!.n ? "rouge" : annLater!.n ? "roi" : "neutral"}>{nombre(annDue!.n + annLater!.n)}</Badge>
            </div>
            <div className="list-item">
              <span className="grow small">Factures impayées à relancer{unpaid!.n ? <span className="xs faint"> · {euros(unpaid!.cents)}</span> : null}{overdue!.n ? <span className="xs faint"> · {overdue!.n} en attente échue{overdue!.n > 1 ? "s" : ""}</span> : null}</span>
              <Link href="/revenus?onglet=impayees" aria-label="Voir les factures impayées"><Badge tone={unpaid!.n ? "rouge" : "neutral"}>{nombre(unpaid!.n)}</Badge></Link>
            </div>
            <div className="list-item">
              <span className="grow small">Tickets de support ouverts{ticketsHigh!.n ? <span className="xs c-rouge"> · {ticketsHigh!.n} en priorité haute</span> : null}</span>
              <Link href="/support" aria-label="Voir les tickets"><Badge tone={ticketsOpen!.n ? "mauve" : "neutral"}>{nombre(ticketsOpen!.n)}</Badge></Link>
            </div>
            <div className="list-item">
              <span className="grow small">E-mails envoyés (24 h){mails?.byTag.length ? <span className="xs faint"> · {mails.byTag.slice(0, 3).map(([t, n]) => `${t} ${n}`).join(", ")}</span> : null}</span>
              {mails ? <Badge>{nombre(mails.total)}</Badge> : <Badge tone="outline">Non mesuré</Badge>}
            </div>
          </div>
          <p className="xs faint">{mails ? `Compté dans la boîte locale (${octets(mails.size)})${mails.last ? `, dernier ${depuis(mails.last)}` : ""} ; les envois Resend réels ne sont pas comptés ici.` : "En production, le volume d’e-mails se consulte dans Resend."}</p>
        </section>

        <section className="card" aria-labelledby="ver-t">
          <div className="card-h"><h2 id="ver-t" className="h3">Versions</h2><Badge tone={env.isProduction ? "emeraude" : "roi"} dot>{env.isProduction ? "Production" : "Développement"}</Badge></div>
          <div className="list">
            <div className="list-item"><Monitor className="i i-sm" aria-hidden="true" /><span className="grow small">Console</span><span className="mono">{adminPkg.version}</span></div>
            <div className="list-item"><Globe className="i i-sm" aria-hidden="true" /><span className="grow small">Application web</span><span className="mono">{webV ?? "—"}</span></div>
            <div className="list-item">
              <Monitor className="i i-sm" aria-hidden="true" /><span className="grow small">Desktop Windows / macOS</span><span className="mono">{desktopV ?? "—"}</span>
              {desktopTotal ? <Badge>{nombre(desktopTotal)} poste{desktopTotal > 1 ? "s" : ""} actif{desktopTotal > 1 ? "s" : ""}</Badge> : null}
            </div>
            <div className="list-item"><Smartphone className="i i-sm" aria-hidden="true" /><span className="grow small">Mobile iOS / Android</span><span className="mono">{mobileV ?? "—"}</span><Badge tone="outline">Adoption non mesurée</Badge></div>
            <div className="list-item"><Database className="i i-sm" aria-hidden="true" /><span className="grow small">Next.js · React · Node.js</span><span className="mono xs">{nextPkg.version} · {reactVersion} · {process.version}</span></div>
          </div>
          {desktopVersions.length ? (
            <div className="col g6">
              <span className="xs muted">Versions desktop en service (postes vus sur 30 jours)</span>
              <HBars tone="roi" items={desktopVersions.map((v) => ({ label: v.v ? `v${v.v}` : "Version inconnue", value: v.n }))} />
            </div>
          ) : null}
        </section>
      </div>

      <section className="card card-flush" aria-labelledby="tables-t">
        <div className="card-h" style={{ padding: "16px 20px" }}><h2 id="tables-t" className="h3">Tables principales</h2><span className="small muted">Taille totale (index compris) · lignes estimées par Postgres</span></div>
        {tables.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Table</th><th className="r">Lignes</th><th className="r">Taille</th><th style={{ minWidth: 200 }}>Part de la base</th></tr></thead>
              <tbody>
                {tables.map((t) => (
                  <tr key={t.name}>
                    <td className="mono small">{t.name}</td>
                    <td className="r num">{nombre(t.rows)}</td>
                    <td className="r num">{octets(t.bytes)}</td>
                    <td><div className="progress" role="progressbar" aria-label={`Part de ${t.name}`} aria-valuenow={dbBytes ? Math.round((t.bytes / dbBytes) * 100) : 0} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${dbBytes ? Math.min(100, (t.bytes / dbBytes) * 100) : 0}%` }} /></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div style={{ padding: 20 }}><Empty icon={Database} title="Tailles indisponibles">Les statistiques de Postgres n’ont pas pu être lues.</Empty></div>}
      </section>

      <section className="card card-flush" aria-labelledby="err-t">
        <div className="card-h" style={{ padding: "16px 20px" }}><h2 id="err-t" className="h3">Erreurs et blocages · 7 jours</h2><Link className="btn btn-sm" href="/securite?periode=7j&resultat=erreur">Voir le journal</Link></div>
        {errors.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Action</th><th className="r">Occurrences</th><th className="r">Espaces touchés</th><th>Dernière</th><th>État</th></tr></thead>
              <tbody>
                {errors.map((e) => (
                  <tr key={`${e.action}-${e.result}`}>
                    <td className="strong" style={{ whiteSpace: "normal" }}>{e.action}</td>
                    <td className="r num">{nombre(e.n)}</td>
                    <td className="r num">{nombre(e.orgs)}</td>
                    <td className="small">{depuis(e.last)}</td>
                    <td>{e.result === "erreur" ? <Badge tone="rouge" dot>Erreur</Badge> : <Badge tone="outline">Bloqué</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div style={{ padding: 20 }}><Empty icon={Check} title="Aucune erreur sur 7 jours">Le journal d’audit ne contient ni erreur ni blocage récent.</Empty></div>}
        <p className="xs faint" style={{ padding: "0 20px 16px" }}>D’après le journal d’audit (actions de la console, des automatisations et des postes desktop). Les erreurs applicatives non journalisées ne sont pas mesurées ici.</p>
      </section>
    </div>
  );
}
