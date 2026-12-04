import { and, asc, count, db, desc, eq, gte, inArray, isNotNull, licence, licenceActivation, lte, organization, sql, sum, user } from "@trame/db";
import { dateCourte, dateHeure, depuis, nombre, PLANS } from "@trame/core";
import { Alert, Badge, Empty, Progress } from "@trame/ui";
import { Download, KeyRound, Laptop, Lock, Monitor, Search, SearchX } from "lucide-react";
import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { ChipLink, hrefWith, KpiCard, PageHeader, Pagination, pageParam, SectionTitle, str } from "@/components/page";
import { ConfirmButton } from "@/components/ui";
import { CHANNEL_LABEL, planLabel } from "@/lib/labels";
import { can, requireConsole } from "@/lib/session";
import { generateLicences, reactivateLicence, revokeActivation, revokeAllActivations, revokeLicence, suspendLicence } from "./actions";
import { AutoSubmitSelect, CopyButton, GenerateKeys, IconConfirm } from "./client";
import { activeSeatsSql, displayStatus, licenceWhere, parseLicenceFilters, STATUT_VIEWS } from "./query";

export const metadata: Metadata = { title: "Licences" };

const PAGE_SIZE = 20;
const BASE = "/licences";
type Q = Record<string, string | string[] | undefined>;

export default async function LicencesPage({ searchParams }: { searchParams: Promise<Q> }) {
  const ctx = await requireConsole();
  const writable = can(ctx.role, "write");
  const sp = await searchParams;
  const f = parseLicenceFilters(sp);
  const page = pageParam(sp.page);
  const now = new Date();
  const in30 = new Date(now.getTime() + 30 * 86_400_000);
  const ago30 = new Date(now.getTime() - 30 * 86_400_000);
  const where = licenceWhere(f, now);

  const [byStatus, [seats], [expiring], [revokedPosts], rows, [total], batches, orgs] = await Promise.all([
    db.select({ status: licence.status, linked: sql<boolean>`${licence.organizationId} is not null`, n: count() }).from(licence).groupBy(licence.status, sql`${licence.organizationId} is not null`),
    db.select({
      max: sql<number>`coalesce(${sum(licence.maxActivations)}, 0)::int`,
      used: sql<number>`(select count(*)::int from licence_activation a join licence l on l.id = a.licence_id where l.status = 'active' and a.revoked_at is null)`,
    }).from(licence).where(eq(licence.status, "active")),
    db.select({ n: count(), linked: sql<number>`count(${licence.organizationId})::int` }).from(licence)
      .where(and(inArray(licence.status, ["active", "non_activee"]), gte(licence.expiresAt, now), lte(licence.expiresAt, in30))),
    db.select({ n: count() }).from(licenceActivation).where(and(isNotNull(licenceActivation.revokedAt), gte(licenceActivation.revokedAt, ago30))),
    db.select({
      id: licence.id, key: licence.key, plan: licence.plan, seats: licence.seats, maxActivations: licence.maxActivations, status: licence.status,
      channel: licence.channel, autoCreateTenant: licence.autoCreateTenant, batchLabel: licence.batchLabel, expiresAt: licence.expiresAt, createdAt: licence.createdAt,
      organizationId: licence.organizationId, orgName: organization.name, used: activeSeatsSql,
    }).from(licence).leftJoin(organization, eq(organization.id, licence.organizationId)).where(where)
      .orderBy(desc(licence.createdAt), asc(licence.key)).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(licence).leftJoin(organization, eq(organization.id, licence.organizationId)).where(where),
    db.select({ label: licence.batchLabel, n: count(), last: sql<Date>`max(${licence.createdAt})` }).from(licence).where(isNotNull(licence.batchLabel))
      .groupBy(licence.batchLabel).orderBy(desc(sql`max(${licence.createdAt})`)),
    db.select({ id: organization.id, name: organization.name }).from(organization).orderBy(asc(organization.name)),
  ]);

  const kpi = { active: 0, activeLinked: 0, pending: 0, revoked: 0, total: 0 };
  for (const r of byStatus) {
    kpi.total += r.n;
    if (r.status === "active") { kpi.active += r.n; if (r.linked) kpi.activeLinked += r.n; }
    if (r.status === "non_activee") kpi.pending += r.n;
    if (r.status === "revoquee") kpi.revoked += r.n;
  }

  // Dernier lot généré
  const lastBatch = batches[0];
  const lastKeys = lastBatch?.label
    ? await db.select({ key: licence.key }).from(licence).where(eq(licence.batchLabel, lastBatch.label)).orderBy(desc(licence.createdAt), asc(licence.key)).limit(3)
    : [];

  // Postes activés : licence choisie (?cle=) ou, à défaut, celle qui a le plus de postes.
  const cle = str(sp.cle);
  const [focus] = cle
    ? await db.select({ id: licence.id, key: licence.key, maxActivations: licence.maxActivations, status: licence.status, orgName: organization.name })
      .from(licence).leftJoin(organization, eq(organization.id, licence.organizationId)).where(eq(licence.id, cle)).limit(1)
    : await db.select({ id: licence.id, key: licence.key, maxActivations: licence.maxActivations, status: licence.status, orgName: organization.name })
      .from(licence).leftJoin(organization, eq(organization.id, licence.organizationId)).where(eq(licence.status, "active"))
      .orderBy(desc(activeSeatsSql), asc(licence.key)).limit(1);
  const posts = focus
    ? await db.select({
      id: licenceActivation.id, deviceName: licenceActivation.deviceName, os: licenceActivation.os, appVersion: licenceActivation.appVersion,
      lastSeenAt: licenceActivation.lastSeenAt, revokedAt: licenceActivation.revokedAt, createdAt: licenceActivation.createdAt, userName: user.name,
    }).from(licenceActivation).leftJoin(user, eq(user.id, licenceActivation.userId)).where(eq(licenceActivation.licenceId, focus.id))
      .orderBy(sql`${licenceActivation.revokedAt} is not null`, desc(licenceActivation.lastSeenAt))
    : [];
  const activePosts = posts.filter((p) => !p.revokedAt);
  const latestVersion = activePosts.map((p) => p.appVersion ?? "").sort(compareVersions).at(-1) ?? "";

  const seatPct = seats!.max ? Math.round((seats!.used / seats!.max) * 100) : 0;
  const hasFilters = !!(f.statut || f.plan || f.canal || f.lot || f.q);
  const exportHref = hrefWith("/api/licences/export", { statut: f.statut, plan: f.plan, canal: f.canal, lot: f.lot, q: f.q }, {});
  const plans = (Object.keys(PLANS) as (keyof typeof PLANS)[]).map((k) => ({ value: k, label: PLANS[k].label, seats: PLANS[k].seats || 200, desktop: PLANS[k].desktop }));
  const channels = Object.entries(CHANNEL_LABEL).map(([value, label]) => ({ value, label }));

  return (
    <>
      <PageHeader
        eyebrow="Clients"
        title="Licences"
        description="Une licence porte les droits : plan, sièges, durée et activations des postes desktop. Elle peut être liée à un espace existant ou créer l’espace à sa première activation."
        actions={<a className="btn btn-sm" href={exportHref} download><Download className="i i-sm" />Exporter{hasFilters ? " la sélection" : ""}</a>}
      />

      <div className="grid cols-auto-s">
        <KpiCard label="Licences actives" value={nombre(kpi.active)} foot={`${nombre(kpi.activeLinked)} liée${kpi.activeLinked > 1 ? "s" : ""} à un espace · ${nombre(kpi.pending)} en attente d’activation`} />
        <KpiCard label="Postes desktop activés" value={<>{nombre(seats!.used)} <span className="muted" style={{ fontSize: 16 }}>/ {nombre(seats!.max)}</span></>}>
          <Progress value={seatPct} />
        </KpiCard>
        <KpiCard label="Expirent sous 30 jours" value={nombre(expiring!.n)} tone={expiring!.n ? "roi" : undefined} foot={expiring!.n ? `${nombre(expiring!.linked)} liée${expiring!.linked > 1 ? "s" : ""} à un espace` : "Aucune échéance proche"} />
        <KpiCard label="Licences révoquées" value={nombre(kpi.revoked)} tone={kpi.revoked ? "rouge" : undefined} foot={`${nombre(revokedPosts!.n)} poste${revokedPosts!.n > 1 ? "s" : ""} révoqué${revokedPosts!.n > 1 ? "s" : ""} sur 30 jours`} />
      </div>

      <div className="split-2-1">
        <div className="card card-flush" style={{ alignSelf: "start" }}>
          <div className="col g12" style={{ padding: "16px 20px", borderBottom: "1px solid var(--line)" }}>
            <nav className="tabs" style={{ border: 0 }} aria-label="Statut des licences">
              {STATUT_VIEWS.map((s) => (
                <Link key={s.value} href={hrefWith(BASE, sp, { statut: s.value || null, cle: null })} scroll={false} className={`tab${f.statut === s.value ? " on" : ""}`} aria-current={f.statut === s.value ? "page" : undefined}>{s.label}</Link>
              ))}
            </nav>
            <Form action={BASE} className="row g8 wrap" role="search" aria-label="Filtrer les licences">
              {f.statut ? <input type="hidden" name="statut" value={f.statut} /> : null}
              <div className="input-wrap grow" style={{ minWidth: 200 }}>
                <Search className="i i-sm" />
                <input className="input mono" name="q" defaultValue={f.q} aria-label="Rechercher une clé, un lot ou un espace" placeholder="TRM-…, lot, espace" style={{ height: 34 }} />
              </div>
              <AutoSubmitSelect name="plan" value={f.plan} label="Plan" width={130} options={[{ value: "", label: "Tous les plans" }, ...plans.map((p) => ({ value: p.value, label: p.label }))]} />
              <AutoSubmitSelect name="canal" value={f.canal} label="Canal" width={160} options={[{ value: "", label: "Tous les canaux" }, ...channels]} />
              <AutoSubmitSelect name="lot" value={f.lot} label="Lot" width={190} options={[{ value: "", label: "Tous les lots" }, ...batches.map((b) => ({ value: b.label!, label: `${b.label} (${b.n})` }))]} />
              <button type="submit" className="btn btn-sm" style={{ height: 34 }}>Filtrer</button>
              {hasFilters ? <Link href={BASE} className="btn btn-sm btn-ghost" style={{ height: 34 }}>Effacer</Link> : null}
            </Form>
          </div>

          {rows.length ? (
            <div className="table-wrap">
              <table className="table">
                <caption className="sr-only">Licences ({total!.n})</caption>
                <thead><tr><th scope="col">Clé</th><th scope="col">Espace</th><th scope="col">Plan</th><th scope="col">Postes</th><th scope="col">Expire le</th><th scope="col">Statut</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {rows.map((l) => {
                    const st = displayStatus(l, now);
                    const pct = l.maxActivations ? Math.round((l.used / l.maxActivations) * 100) : 0;
                    return (
                      <tr key={l.id} className={focus?.id === l.id ? "sel" : undefined}>
                        <td>
                          <div className="col g2">
                            <span className="mono">{l.key}</span>
                            <span className="xs faint">{[l.channel ? CHANNEL_LABEL[l.channel] ?? l.channel : null, l.batchLabel].filter(Boolean).join(" · ")}</span>
                          </div>
                        </td>
                        <td>
                          {l.organizationId ? <Link className="strong" href={`/espaces/${l.organizationId}`}>{l.orgName}</Link>
                            : <span className="faint">{l.autoCreateTenant ? "Création à l’activation" : "Non attribuée"}</span>}
                        </td>
                        <td>{planLabel(l.plan)}<span className="xs faint"> · {nombre(l.seats)} sièges</span></td>
                        <td style={{ minWidth: 110 }}>
                          <Link href={hrefWith(BASE, sp, { cle: l.id, page: page > 1 ? String(page) : null }) + "#postes"} scroll={false} className="col g4" aria-label={`Voir les postes de ${l.key}`} style={{ color: "inherit" }}>
                            <span className="xs num">{l.used} / {l.maxActivations}</span>
                            <Progress value={pct} tone={pct >= 100 ? "rouge" : undefined} />
                          </Link>
                        </td>
                        <td className="num">{l.expiresAt ? dateCourte(l.expiresAt) : "—"}</td>
                        <td><Badge tone={st.tone}>{st.label}</Badge></td>
                        <td className="r">
                          <div className="row g4" style={{ justifyContent: "flex-end" }}>
                            <CopyButton text={l.key} label={`Copier la clé ${l.key}`} />
                            {writable && (l.status === "active" || l.status === "non_activee") ? (
                              <IconConfirm action={suspendLicence.bind(null, l.id)} variant="ghost" iconOnly icon="pause" ariaLabel={`Suspendre ${l.key}`}
                                title="Suspendre cette licence ?" body={<>La clé <span className="mono">{l.key}</span> ne pourra plus être activée et les postes desktop seront bloqués jusqu’à sa réactivation.</>} confirmLabel="Suspendre" />
                            ) : null}
                            {writable && l.status === "suspendue" ? (
                              <IconConfirm action={reactivateLicence.bind(null, l.id)} variant="ghost" iconOnly icon="play" ariaLabel={`Réactiver ${l.key}`}
                                title="Réactiver cette licence ?" body={<>La clé <span className="mono">{l.key}</span> retrouvera le statut {l.organizationId ? "« Active »" : "« Non activée »"}.</>} confirmLabel="Réactiver" />
                            ) : null}
                            {writable && l.status !== "revoquee" ? (
                              <IconConfirm action={revokeLicence.bind(null, l.id)} variant="danger-ghost" iconOnly icon="ban" ariaLabel={`Révoquer ${l.key}`}
                                title="Révoquer cette licence ?" confirmLabel="Révoquer définitivement"
                                body={<>La clé <span className="mono">{l.key}</span> sera définitivement inutilisable{l.used ? ` et ses ${l.used} poste${l.used > 1 ? "s" : ""} desktop ser${l.used > 1 ? "ont" : "a"} déconnecté${l.used > 1 ? "s" : ""}` : ""}. Cette action est irréversible.</>} />
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ padding: 20 }}>
              <Empty icon={hasFilters ? SearchX : KeyRound} title={hasFilters ? "Aucune licence ne correspond" : "Aucune licence pour l’instant"}
                action={hasFilters ? <Link href={BASE} className="btn btn-sm">Effacer les filtres</Link> : undefined}>
                {hasFilters ? "Modifiez la recherche ou les filtres." : "Générez une première clé avec le formulaire ci-contre."}
              </Empty>
            </div>
          )}
          <Pagination base={BASE} params={sp} page={page} pageSize={PAGE_SIZE} total={total!.n} label="licences" />
        </div>

        <div className="col g16">
          {writable ? (
            <GenerateKeys action={generateLicences} plans={plans} orgs={orgs} channels={channels} />
          ) : (
            <div className="card" style={{ gap: 12 }}>
              <h2 className="h3">Générer des clés</h2>
              <Alert tone="roi" icon={Lock} title="Lecture seule">Votre rôle (support) permet de consulter les licences, pas d’en générer ni de les modifier.</Alert>
            </div>
          )}

          <div className="card" style={{ gap: 10 }}>
            {lastBatch ? (
              <>
                <div className="card-h">
                  <div className="col g2" style={{ minWidth: 0 }}>
                    <h2 className="h3 truncate">Dernier lot · {lastBatch.label}</h2>
                    <span className="xs faint">Généré le {dateHeure(lastBatch.last)}</span>
                  </div>
                  <a className="btn btn-sm" href={`/api/licences/export?lot=${encodeURIComponent(lastBatch.label!)}`} download><Download className="i i-sm" />CSV</a>
                </div>
                <div className="col g6">
                  {lastKeys.map((k) => (
                    <div key={k.key} className="row between card-sunk" style={{ padding: "6px 6px 6px 12px" }}>
                      <span className="mono small">{k.key}</span>
                      <CopyButton text={k.key} label={`Copier la clé ${k.key}`} />
                    </div>
                  ))}
                  {lastBatch.n > lastKeys.length ? (
                    <Link className="xs" href={hrefWith(BASE, {}, { lot: lastBatch.label })}>+ {lastBatch.n - lastKeys.length} autre{lastBatch.n - lastKeys.length > 1 ? "s" : ""} clé{lastBatch.n - lastKeys.length > 1 ? "s" : ""} · voir le lot</Link>
                  ) : null}
                </div>
              </>
            ) : (
              <Empty icon={KeyRound} title="Aucun lot">Les clés générées en lot apparaîtront ici.</Empty>
            )}
          </div>
        </div>
      </div>

      <div className="card" id="postes" style={{ scrollMarginTop: 80 }}>
        {focus ? (
          <>
            <SectionTitle
              title={<>Postes activés · <span className="mono">{focus.key}</span></>}
              sub={`${focus.orgName ?? "Non attribuée"} · ${activePosts.length} poste${activePosts.length > 1 ? "s" : ""} sur ${focus.maxActivations}`}
              right={writable && activePosts.length ? (
                <ConfirmButton action={revokeAllActivations.bind(null, focus.id)} variant="danger-ghost" title="Révoquer tous les postes ?" confirmLabel="Révoquer tous les postes"
                  body={<>Les {activePosts.length} postes desktop de <span className="mono">{focus.key}</span> seront déconnectés. Chaque poste devra être réactivé avec la clé.</>}
                  typeToConfirm={focus.key.slice(-4)}>Révoquer tous les postes</ConfirmButton>
              ) : undefined}
            />
            {posts.length ? (
              <div className="table-wrap">
                <table className="table">
                  <caption className="sr-only">Postes desktop de la licence {focus.key}</caption>
                  <thead><tr><th scope="col">Poste</th><th scope="col">Système</th><th scope="col">Version</th><th scope="col">Utilisateur</th><th scope="col">Dernière connexion</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                  <tbody>
                    {posts.map((p) => {
                      const idle = p.lastSeenAt ? now.getTime() - p.lastSeenAt.getTime() > 14 * 86_400_000 : false;
                      const outdated = !!p.appVersion && !!latestVersion && compareVersions(p.appVersion, latestVersion) < 0;
                      return (
                        <tr key={p.id} style={p.revokedAt ? { opacity: 0.6 } : undefined}>
                          <td><span className="row g8"><Monitor className="i i-sm faint" /><span className="strong">{p.deviceName}</span></span></td>
                          <td>{p.os ?? "—"}</td>
                          <td className="mono">{p.appVersion ?? "—"}</td>
                          <td>{p.userName ?? <span className="faint">—</span>}</td>
                          <td title={p.lastSeenAt ? dateHeure(p.lastSeenAt) : undefined}>{p.lastSeenAt ? depuis(p.lastSeenAt, now) : "—"}</td>
                          <td className="r">
                            <div className="row g8" style={{ justifyContent: "flex-end" }}>
                              {p.revokedAt ? <Badge tone="outline">Révoqué le {dateCourte(p.revokedAt)}</Badge> : (
                                <>
                                  {outdated ? <Badge tone="roi">Mise à jour dispo</Badge> : null}
                                  {idle ? <Badge tone="rouge">Inactif</Badge> : null}
                                  {writable ? (
                                    <ConfirmButton action={revokeActivation.bind(null, p.id)} ariaLabel={`Révoquer le poste ${p.deviceName}`} title={`Révoquer le poste ${p.deviceName} ?`} confirmLabel="Révoquer le poste" variant="default" confirmVariant="danger"
                                      body="Le poste sera déconnecté et libérera une activation sur la licence.">Révoquer</ConfirmButton>
                                  ) : null}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon={Laptop} title="Aucun poste activé">L’application desktop n’a pas encore été activée avec cette clé.</Empty>
            )}
          </>
        ) : (
          <Empty icon={Laptop} title="Aucune licence active">Sélectionnez une licence dans la liste pour voir ses postes desktop.</Empty>
        )}
      </div>
    </>
  );
}

function compareVersions(a: string, b: string): number {
  const pa = a.split(".").map((x) => Number(x) || 0);
  const pb = b.split(".").map((x) => Number(x) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d;
  }
  return 0;
}
