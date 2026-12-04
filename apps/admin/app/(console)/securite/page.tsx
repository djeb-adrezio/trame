import { and, asc, auditLog, count, cycloneAlert, db, desc, eq, featureFlag, gt, gte, ilike, inArray, or, organization, session, sql, user } from "@trame/db";
import { configuredServices, env } from "@trame/env";
import { dateCourte, dateHeure, depuis, initiales, nombre } from "@trame/core";
import { Alert, Badge, Empty } from "@trame/ui";
import { CloudLightning, Download, FileSearch, Flag, KeyRound, MonitorSmartphone, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { KpiCard, Pagination, hrefWith, pageParam, str } from "@/components/page";
import { ActionSwitch } from "@/components/ui";
import { CYCLONE_LEVEL } from "@/lib/labels";
import { can, canPostpone2fa, consoleRoleOf, requireConsole } from "@/lib/session";
import { createFlag, deleteFlag, liftCyclone, revokeSession, toggleFlag, triggerCyclone, updateFlag } from "./actions";
import { AutoSelect, DeleteFlagButton, EditFlagButton, LiftCycloneButton, NewFlagButton, RevokeButton, TriggerCycloneButton } from "./client";
import { PERIODES, auditWhere, metaSummary, parseAuditFilters } from "./query";

export const metadata: Metadata = { title: "Sécurité & RGPD" };

const PAGE_SIZE = 25;
const RESULT: Record<string, { label: string; tone: "emeraude" | "rouge" | "roi" }> = {
  ok: { label: "Réussi", tone: "emeraude" },
  bloque: { label: "Bloqué", tone: "rouge" },
  erreur: { label: "Erreur", tone: "roi" },
};
const LEVEL_TONE: Record<string, "roi" | "mauve" | "rouge"> = { pre_alerte: "roi", orange: "mauve", rouge: "rouge" };

/** « Chrome · Windows » à partir d'un User-Agent. */
function device(ua: string | null | undefined): string {
  if (!ua) return "Appareil inconnu";
  const b = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari"
    : /^curl\//i.test(ua) ? "curl" : /node|undici/i.test(ua) ? "Script Node.js" : /expo|okhttp|CFNetwork/i.test(ua) ? "Application mobile" : /Electron/i.test(ua) ? "Application desktop" : "Navigateur";
  const o = /Windows/.test(ua) ? "Windows" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : null;
  return o ? `${b} · ${o}` : b;
}

function duree(from: Date, to: Date) {
  const min = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));
  if (min < 60) return min < 1 ? "moins d’une minute" : `${min} min`;
  const h = Math.round(min / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} jours`;
}

export default async function SecuritePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireConsole();
  const params = await searchParams;
  const canWrite = can(ctx.role, "write");
  const f = parseAuditFilters(params);
  const where = auditWhere(f);
  const [{ total }] = await db.select({ total: count() }).from(auditLog).where(where);
  const page = Math.min(pageParam(params.page), Math.max(1, Math.ceil(total / PAGE_SIZE)));
  const now = new Date();
  const day = new Date(now.getTime() - 86_400_000);
  const monthAgo = new Date(now.getTime() - 30 * 86_400_000);

  const consoleIds = sql`(select id from "user" where role in ('superadmin', 'support'))`;
  const [
    logs, actors, actions, orgs, team, sessions, flags, cyclones,
    [blocked24], [errors24], [blocked30], [impersonations30],
  ] = await Promise.all([
    db.select({
      id: auditLog.id, createdAt: auditLog.createdAt, actorUserId: auditLog.actorUserId, actorLabel: auditLog.actorLabel, action: auditLog.action,
      target: auditLog.target, ip: auditLog.ip, result: auditLog.result, meta: auditLog.meta, orgId: auditLog.organizationId, orgName: organization.name,
    })
      .from(auditLog).leftJoin(organization, eq(organization.id, auditLog.organizationId))
      .where(where).orderBy(desc(auditLog.createdAt)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ label: auditLog.actorLabel, n: count() }).from(auditLog).where(sql`${auditLog.actorUserId} is not null`).groupBy(auditLog.actorLabel).orderBy(desc(count())).limit(40),
    db.select({ action: auditLog.action, n: count() }).from(auditLog).groupBy(auditLog.action).orderBy(asc(auditLog.action)).limit(200),
    db.select({ id: organization.id, name: organization.name }).from(organization).orderBy(asc(organization.name)),
    db.select({
      id: user.id, name: user.name, email: user.email, role: user.role, twoFactorEnabled: user.twoFactorEnabled,
      lastSeen: sql<string | null>`(select max(s.updated_at) from "session" s where s.user_id = "user"."id")`,
    }).from(user).where(inArray(user.role, ["superadmin", "support"])).orderBy(asc(user.name)),
    db.select({
      id: session.id, createdAt: session.createdAt, updatedAt: session.updatedAt, expiresAt: session.expiresAt, ip: session.ipAddress, ua: session.userAgent,
      impersonatedBy: session.impersonatedBy, userId: user.id, name: user.name, email: user.email, role: user.role,
    })
      .from(session).innerJoin(user, eq(user.id, session.userId))
      .where(and(gt(session.expiresAt, now), or(inArray(user.role, ["superadmin", "support"]), sql`${session.impersonatedBy} in ${consoleIds}`)))
      .orderBy(desc(session.updatedAt)).limit(100),
    db.select().from(featureFlag).where(sql`left(${featureFlag.key}, 5) <> 'auto_'`).orderBy(asc(featureFlag.key)),
    db.select().from(cycloneAlert).orderBy(desc(cycloneAlert.startsAt)).limit(20),
    db.select({ n: count() }).from(auditLog).where(and(eq(auditLog.result, "bloque"), gte(auditLog.createdAt, day))),
    db.select({ n: count() }).from(auditLog).where(and(eq(auditLog.result, "erreur"), gte(auditLog.createdAt, day))),
    db.select({ n: count() }).from(auditLog).where(and(eq(auditLog.result, "bloque"), gte(auditLog.createdAt, monthAgo))),
    db.select({ n: count() }).from(auditLog).where(and(or(ilike(auditLog.action, "%usurp%"), ilike(auditLog.action, "%impersonat%")), gte(auditLog.createdAt, monthAgo))),
  ]);

  const teamById = new Map(team.map((u) => [u.id, u]));
  const with2fa = team.filter((u) => u.twoFactorEnabled).length;
  const impersonating = sessions.filter((s) => s.impersonatedBy);
  const activeCyclone = cyclones.find((c) => c.active) ?? null;
  const orgName = new Map(orgs.map((o) => [o.id, o.name]));
  const activeFlags = flags.filter((x) => x.enabled).length;
  const services = configuredServices();
  const exportHref = hrefWith("/securite/export", params, { page: null });
  const filtered = !!(f.acteur || f.action || f.resultat || f.espace || f.q || f.periode !== "30j");
  const tab = (vue: string) => hrefWith("/securite", params, { vue: vue === "journal" ? null : vue });

  return (
    <div className="col g24">
      <div className="page-h">
        <div className="col g6"><span className="eyebrow">Plateforme</span><h1 className="h1">Sécurité, audit & RGPD</h1></div>
        <div className="row g10 wrap">
          <Link className="btn btn-sm" href="#drapeaux"><Flag className="i i-sm" />Drapeaux</Link>
          <Link className="btn btn-sm" href="#cyclone"><CloudLightning className="i i-sm" />Alerte cyclonique</Link>
          <a className="btn btn-sm" href={exportHref} download><Download className="i i-sm" />Exporter le journal</a>
        </div>
      </div>

      {activeCyclone ? (
        <Alert tone="rouge" icon={CloudLightning} title={`${CYCLONE_LEVEL[activeCyclone.level] ?? activeCyclone.level}${activeCyclone.name ? ` · ${activeCyclone.name}` : ""} en cours depuis ${depuis(activeCyclone.startsAt)}`}
          action={<Link className="btn btn-sm" href="#cyclone">Gérer</Link>}>
          {activeCyclone.message}
        </Alert>
      ) : null}

      <div className="grid cols-auto-s">
        <KpiCard label="Administrateurs avec double facteur" value={`${with2fa} / ${team.length}`} tone={with2fa === team.length ? "emeraude" : "rouge"}
          foot={canPostpone2fa() ? "Report permis en développement uniquement" : "Obligatoire à chaque connexion"} />
        <KpiCard label="Actions bloquées (24 h)" value={nombre(blocked24!.n)} tone={blocked24!.n ? "rouge" : undefined} foot={<>{nombre(errors24!.n)} en erreur · {nombre(blocked30!.n)} bloquées sur 30 jours</>} />
        <KpiCard label="Accès support en cours" value={nombre(impersonating.length)} foot={<>{nombre(impersonations30!.n)} usurpation{impersonations30!.n > 1 ? "s" : ""} sur 30 jours</>} />
        <KpiCard label="Sessions console actives" value={nombre(sessions.length - impersonating.length)} foot={<>{team.length} compte{team.length > 1 ? "s" : ""} console</>} />
        <KpiCard label="Drapeaux actifs" value={`${activeFlags} / ${flags.length}`} foot="Hors automatisations" />
      </div>

      {/* ---------- Journal d'audit ---------- */}
      <section className="card card-flush" aria-labelledby="journal-t">
        <div className="card-h" style={{ padding: "16px 20px 0" }}>
          <h2 id="journal-t" className="sr-only">Journal d’audit</h2>
          <nav className="tabs" style={{ border: 0 }} aria-label="Vues du journal">
            {[["journal", "Journal d’audit"], ["connexions", "Connexions"], ["acces", "Accès support"]].map(([v, l]) => (
              <Link key={v} href={tab(v!)} scroll={false} className={f.vue === v ? "tab on" : "tab"} aria-current={f.vue === v ? "page" : undefined}>{l}</Link>
            ))}
          </nav>
          <span className="small muted">{nombre(total)} entrée{total > 1 ? "s" : ""}</span>
        </div>
        <form method="get" action="/securite" role="search" className="row g8 wrap" style={{ padding: "12px 20px 16px", borderBottom: "1px solid var(--line)" }}>
          {f.vue !== "journal" ? <input type="hidden" name="vue" value={f.vue} /> : null}
          <input className="input" name="q" defaultValue={f.q} placeholder="Rechercher (action, cible, IP…)" aria-label="Rechercher dans le journal" style={{ width: 230, height: 32 }} />
          <AutoSelect name="acteur" label="Acteur" value={f.acteur} options={[{ value: "", label: "Tous les acteurs" }, { value: "auto", label: "Automatisations" }, ...actors.map((a) => ({ value: a.label, label: a.label }))]} />
          <AutoSelect name="action" label="Action" value={f.action} width={210} options={[{ value: "", label: "Toutes les actions" }, ...actions.map((a) => ({ value: a.action, label: `${a.action} (${a.n})` }))]} />
          <AutoSelect name="resultat" label="Résultat" value={f.resultat} width={150} options={[{ value: "", label: "Tous les résultats" }, { value: "ok", label: "Réussi" }, { value: "bloque", label: "Bloqué" }, { value: "erreur", label: "Erreur" }]} />
          <AutoSelect name="espace" label="Espace" value={f.espace} options={[{ value: "", label: "Tous les espaces" }, ...orgs.map((o) => ({ value: o.id, label: o.name }))]} />
          <AutoSelect name="periode" label="Période" value={f.periode} width={150} options={Object.entries(PERIODES).map(([v, p]) => ({ value: v, label: p.label }))} />
          <button type="submit" className="btn btn-sm">Filtrer</button>
          {filtered ? <Link className="btn btn-sm btn-ghost" href={f.vue === "journal" ? "/securite" : `/securite?vue=${f.vue}`}>Réinitialiser</Link> : null}
        </form>
        {logs.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Acteur</th><th>Action</th><th>Cible</th><th>Adresse IP</th><th>Résultat</th></tr></thead>
              <tbody>
                {logs.map((l) => {
                  const auto = !l.actorUserId;
                  const r = RESULT[l.result] ?? { label: l.result, tone: "roi" as const };
                  const meta = metaSummary(l.meta);
                  return (
                    <tr key={l.id}>
                      <td className="num small" title={dateHeure(l.createdAt)}>{dateHeure(l.createdAt)}</td>
                      <td>
                        <span className="row g8">
                          <span className={auto ? "avatar ic-soft-mauve" : l.result !== "ok" ? "avatar ic-soft-rouge" : "avatar"} aria-hidden="true">{auto ? "AU" : initiales(l.actorLabel)}</span>
                          <span className="small">{auto ? `Automatisation${l.actorLabel && l.actorLabel !== "Automatisation" ? ` · ${l.actorLabel}` : ""}` : l.actorLabel}</span>
                        </span>
                      </td>
                      <td style={{ whiteSpace: "normal", minWidth: 220, maxWidth: 420 }}>
                        <div className="col g2">
                          <span className="small strong">{l.action}</span>
                          {meta ? <span className="xs faint mono truncate" style={{ maxWidth: 400 }} title={meta}>{meta}</span> : null}
                        </div>
                      </td>
                      <td className="small" style={{ whiteSpace: "normal", minWidth: 160 }}>
                        {l.orgId && l.orgName ? <Link className="link" href={`/espaces/${l.orgId}`}>{l.target && l.target !== l.orgName ? `${l.target} · ${l.orgName}` : l.orgName}</Link> : <span className="muted">{l.target ?? "Console"}</span>}
                      </td>
                      <td className="mono small">{l.ip ?? "—"}</td>
                      <td><Badge tone={r.tone} dot>{r.label}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ padding: 20 }}>
            <Empty icon={FileSearch} title="Aucune entrée" action={filtered ? <Link className="btn btn-sm" href="/securite">Réinitialiser les filtres</Link> : undefined}>
              {filtered ? "Aucune action ne correspond à ces filtres." : "Le journal est vide pour cette vue."}
            </Empty>
          </div>
        )}
        {total > PAGE_SIZE ? <Pagination base="/securite" params={params} page={page} pageSize={PAGE_SIZE} total={total} label="entrées" /> : null}
      </section>

      {/* ---------- Sessions ---------- */}
      <section className="card card-flush" aria-labelledby="sessions-t">
        <div className="card-h" style={{ padding: "16px 20px" }}>
          <div className="col g2"><h2 id="sessions-t" className="h3">Sessions actives de la console</h2><span className="small muted">Comptes Super admin et Support, et sessions ouvertes par usurpation depuis la console</span></div>
          {!canWrite ? <Badge tone="outline">Lecture seule</Badge> : null}
        </div>
        {sessions.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Compte</th><th>Appareil</th><th>Adresse IP</th><th>Début</th><th>Dernière activité</th><th>Expire</th><th className="r"><span className="sr-only">Actions</span></th></tr></thead>
              <tbody>
                {sessions.map((s) => {
                  const mineNow = s.id === ctx.session.id;
                  const by = s.impersonatedBy ? teamById.get(s.impersonatedBy) : null;
                  return (
                    <tr key={s.id} className={mineNow ? "sel" : undefined}>
                      <td>
                        <span className="row g8">
                          <span className={s.role === "superadmin" ? "avatar avatar-ink" : "avatar"} aria-hidden="true">{initiales(s.name)}</span>
                          <span className="col">
                            <span className="small strong">{s.name}{mineNow ? <Badge tone="emeraude" className="ml-2">Cette session</Badge> : null}</span>
                            <span className="xs faint">{s.email}</span>
                          </span>
                        </span>
                      </td>
                      <td className="small">
                        <span className="row g6"><MonitorSmartphone className="i i-sm" aria-hidden="true" /><span title={s.ua ?? undefined}>{device(s.ua)}</span></span>
                        {s.impersonatedBy ? <span className="xs c-rouge">Usurpée par {by?.name ?? "un compte console"}</span> : null}
                      </td>
                      <td className="mono small">{s.ip || "—"}</td>
                      <td className="small num">{dateHeure(s.createdAt)}</td>
                      <td className="small">{depuis(s.updatedAt)}</td>
                      <td className="small num">{dateCourte(s.expiresAt)}</td>
                      <td className="r">
                        {canWrite && !mineNow ? <RevokeButton action={revokeSession.bind(null, s.id)} who={s.name} /> : mineNow ? <span className="xs faint">Vous</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div style={{ padding: 20 }}><Empty icon={MonitorSmartphone} title="Aucune session active">Aucun compte console n’est connecté.</Empty></div>}
      </section>

      <div className="grid cols-auto-l">
        {/* ---------- Équipe console et 2FA ---------- */}
        <section className="card" aria-labelledby="equipe-t">
          <div className="card-h"><h2 id="equipe-t" className="h3">Équipe console</h2><Badge tone={with2fa === team.length ? "emeraude" : "rouge"} dot>{with2fa} / {team.length} avec 2FA</Badge></div>
          <div className="list">
            {team.map((u) => {
              const allowed = !!consoleRoleOf({ email: u.email, role: u.role });
              return (
                <div key={u.id} className="list-item">
                  <span className={u.role === "superadmin" ? "avatar avatar-ink" : "avatar"} aria-hidden="true">{initiales(u.name)}</span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <p className="small strong truncate">{u.name}{u.id === ctx.user.id ? " (vous)" : ""}</p>
                    <p className="xs muted truncate">{u.role === "superadmin" ? "Super admin · tous les droits" : "Support · lecture seule et tickets"} · {u.lastSeen ? `actif ${depuis(u.lastSeen)}` : "jamais connecté"}</p>
                    {!allowed ? <p className="xs c-rouge">Adresse hors liste autorisée : accès console refusé</p> : null}
                  </div>
                  {u.twoFactorEnabled ? <Badge tone="emeraude"><ShieldCheck className="i i-sm" />2FA</Badge> : <Badge tone="rouge" dot>2FA inactif</Badge>}
                </div>
              );
            })}
          </div>
          {with2fa < team.length ? <p className="xs faint">Le double facteur est exigé à la connexion ; {canPostpone2fa() ? "en développement, son activation peut être reportée session par session." : "un compte sans 2FA doit l’activer avant d’entrer."}</p> : null}
        </section>

        {/* ---------- Sous-traitants ---------- */}
        <section className="card" aria-labelledby="st-t">
          <div className="card-h"><h2 id="st-t" className="h3">Sous-traitants</h2><span className="small muted">D’après la configuration</span></div>
          <div className="list">
            {([
              ["Neon", "Base de données Postgres", services.neon],
              ["Resend", "E-mails transactionnels", services.resend],
              ["Groq", "Boost IA", services.groq],
              ["Stripe", env.stripeTestMode ? "Paiements (mode test)" : "Paiements", services.stripe],
              ["Vercel Blob", "Stockage de fichiers", services.blob],
              ["Google", "Connexion avec Google", services.google],
              ["Microsoft", "Connexion avec Microsoft", services.microsoft],
            ] as const).map(([n, role, on]) => (
              <div key={n} className="list-item">
                <span className="grow small strong">{n}</span>
                <span className="small muted">{role}</span>
                {on ? <Badge tone="emeraude" dot>Utilisé</Badge> : <Badge tone="outline">Non configuré</Badge>}
              </div>
            ))}
          </div>
        </section>

        {/* ---------- RGPD ---------- */}
        <section className="card" aria-labelledby="rgpd-t">
          <div className="card-h"><h2 id="rgpd-t" className="h3">Droits RGPD des espaces</h2><Badge tone="outline">Sous-traitant</Badge></div>
          <p className="small muted">Chaque centre reste responsable de traitement de ses données ; trame agit comme sous-traitant. L’export complet (JSON) d’un espace se lance depuis sa fiche.</p>
          <div className="list" style={{ maxHeight: 260, overflowY: "auto" }}>
            {orgs.map((o) => (
              <div key={o.id} className="list-item">
                <span className="avatar avatar-sq" aria-hidden="true">{initiales(o.name)}</span>
                <span className="grow small strong truncate">{o.name}</span>
                <Link className="btn btn-sm" href={`/espaces/${o.id}`} aria-label={`Exporter les données de ${o.name}`}>Export des données</Link>
              </div>
            ))}
            {!orgs.length ? <Empty title="Aucun espace">Aucune donnée client n’est hébergée.</Empty> : null}
          </div>
        </section>
      </div>

      {/* ---------- Drapeaux ---------- */}
      <section id="drapeaux" className="card card-flush" aria-labelledby="drapeaux-t" style={{ scrollMarginTop: 80 }}>
        <div className="card-h" style={{ padding: "16px 20px" }}>
          <div className="col g2"><h2 id="drapeaux-t" className="h3">Drapeaux de fonctionnalité</h2><span className="small muted">Activation, déploiement progressif et ciblage par espace · les clés « auto_… » sont gérées par les automatisations</span></div>
          {canWrite ? <NewFlagButton action={createFlag} orgs={orgs} /> : <Badge tone="outline">Lecture seule</Badge>}
        </div>
        {flags.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Drapeau</th><th>Actif</th><th style={{ minWidth: 170 }}>Déploiement</th><th>Ciblage</th><th>Modifié</th>{canWrite ? <th className="r"><span className="sr-only">Actions</span></th> : null}</tr></thead>
              <tbody>
                {flags.map((fl) => {
                  const beta = fl.orgIds.length > 0 && fl.rollout === 0;
                  const mode = !fl.enabled ? "Désactivé" : fl.rollout >= 100 ? "Tous les espaces" : beta ? "Bêta ciblée" : `Progressif · ${fl.rollout} %`;
                  const pct = !fl.enabled ? 0 : beta ? (orgs.length ? (fl.orgIds.length / orgs.length) * 100 : 0) : fl.rollout;
                  const names = fl.orgIds.map((id) => orgName.get(id) ?? "Espace supprimé");
                  return (
                    <tr key={fl.key}>
                      <td style={{ whiteSpace: "normal", minWidth: 220 }}><div className="col g2"><span className="mono small strong">{fl.key}</span><span className="xs muted">{fl.description}</span></div></td>
                      <td><ActionSwitch on={fl.enabled} action={toggleFlag.bind(null, fl.key)} label={`Activer ${fl.key}`} disabled={!canWrite} /></td>
                      <td>
                        <div className="col g4">
                          <span className="xs">{mode}</span>
                          <div className={`progress ${beta ? "roi" : fl.rollout < 100 ? "mauve" : ""}`} role="progressbar" aria-label={`Déploiement de ${fl.key}`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>
                        </div>
                      </td>
                      <td className="small" style={{ whiteSpace: "normal", maxWidth: 260 }}>
                        {names.length ? <span title={names.join(", ")}>{names.slice(0, 2).join(", ")}{names.length > 2 ? ` +${names.length - 2}` : ""}</span> : <span className="muted">Aucun ciblage</span>}
                      </td>
                      <td className="small muted">{depuis(fl.updatedAt)}</td>
                      {canWrite ? (
                        <td className="r">
                          <div className="row g6" style={{ justifyContent: "flex-end" }}>
                            <EditFlagButton action={updateFlag.bind(null, fl.key)} orgs={orgs} flag={{ key: fl.key, description: fl.description, enabled: fl.enabled, rollout: fl.rollout, orgIds: fl.orgIds }} />
                            <DeleteFlagButton action={deleteFlag.bind(null, fl.key)} flagKey={fl.key} />
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div style={{ padding: 20 }}><Empty icon={Flag} title="Aucun drapeau" action={canWrite ? <NewFlagButton action={createFlag} orgs={orgs} /> : undefined}>Créez un drapeau pour déployer une fonctionnalité progressivement.</Empty></div>}
      </section>

      {/* ---------- Alerte cyclonique ---------- */}
      <section id="cyclone" className="card" aria-labelledby="cyclone-t" style={{ scrollMarginTop: 80 }}>
        <div className="card-h">
          <div className="col g2"><h2 id="cyclone-t" className="h3">Alerte cyclonique globale</h2><span className="small muted">Bandeau affiché dans la console et dans tous les espaces · une seule alerte active à la fois</span></div>
          {canWrite && !activeCyclone ? <TriggerCycloneButton action={triggerCyclone} /> : null}
        </div>
        {activeCyclone ? (
          <div className="alert alert-rouge" role="status" style={{ alignItems: "center" }}>
            <CloudLightning className="i" />
            <div className="col g2 grow">
              <span className="alert-t">{CYCLONE_LEVEL[activeCyclone.level] ?? activeCyclone.level}{activeCyclone.name ? ` · ${activeCyclone.name}` : ""}</span>
              <span className="small">{activeCyclone.message}</span>
              <span className="xs" style={{ opacity: 0.8 }}>Déclenchée le {dateHeure(activeCyclone.startsAt)} ({depuis(activeCyclone.startsAt)})</span>
            </div>
            {canWrite ? <LiftCycloneButton action={liftCyclone.bind(null, activeCyclone.id)} label={`${CYCLONE_LEVEL[activeCyclone.level] ?? activeCyclone.level}${activeCyclone.name ? ` ${activeCyclone.name}` : ""}`} /> : null}
          </div>
        ) : (
          <div className="row g10 card-sunk" style={{ alignItems: "center" }}>
            <ShieldCheck className="i c-emeraude" aria-hidden="true" />
            <span className="small">Aucune alerte en cours. {canWrite ? "Déclenchez-en une dès l’annonce d’une pré-alerte par la préfecture." : ""}</span>
          </div>
        )}
        {cyclones.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Niveau</th><th>Cyclone</th><th>Message</th><th>Début</th><th>Fin</th><th>Durée</th></tr></thead>
              <tbody>
                {cyclones.map((c) => (
                  <tr key={c.id}>
                    <td><Badge tone={LEVEL_TONE[c.level] ?? "rouge"} dot>{CYCLONE_LEVEL[c.level] ?? c.level}</Badge></td>
                    <td className="small strong">{c.name ?? "—"}</td>
                    <td className="small" style={{ whiteSpace: "normal", minWidth: 240 }}>{c.message}</td>
                    <td className="small num">{dateHeure(c.startsAt)}</td>
                    <td className="small num">{c.active ? <Badge tone="rouge" dot>En cours</Badge> : dateHeure(c.endsAt)}</td>
                    <td className="small num">{duree(c.startsAt, c.endsAt ?? now)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <Empty icon={CloudLightning} title="Aucun historique">Aucune alerte n’a encore été déclenchée.</Empty>}
      </section>

      {/* ---------- Politique ---------- */}
      <section className="card" aria-labelledby="pol-t">
        <div className="card-h"><h2 id="pol-t" className="h3">Politique de sécurité de la console</h2><span className="small muted">État réel de la configuration</span></div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(260px, 100%), 1fr))", gap: 10 }}>
          {([
            ["Liste d’adresses e-mail autorisées", `${new Set([...env.SUPERADMIN_EMAILS, "admin@trame.re", "support@trame.re"]).size} adresses`, true],
            ["Double facteur obligatoire", canPostpone2fa() ? "Report permis (développement)" : "Imposé", !canPostpone2fa()],
            ["Rôle support en lecture seule", "Sauf tickets et usurpation", true],
            ["Journal signé de chaque action", "Acteur, IP, cible, résultat", true],
            ["Clés d’automatisation protégées", "Préfixe « auto_ » réservé", true],
            ["Environnement", env.isProduction ? "Production" : "Développement", env.isProduction],
          ] as const).map(([label, value, good]) => (
            <div key={label} className="row between card-sunk g10">
              <span className="small">{label}</span>
              <Badge tone={good ? "emeraude" : "outline"}>{good ? <KeyRound className="i i-sm" /> : null}{value}</Badge>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
