import { STAFF_ROLES, euros } from "@trame/core";
import { and, db, eq, ilike, or, organization, sql, tenant } from "@trame/db";
import { buttonClass } from "@trame/ui";
import { Download, Plus, Search, Zap } from "lucide-react";
import Link from "next/link";
import { ChipLink, PageHeader, Pagination, hrefWith, pageParam, str } from "@/components/page";
import { HOSTING_LABEL, STATUS_TONE, TYPE_SHORT, planLabel, statusLabel } from "@/lib/labels";
import { can, requireConsole } from "@/lib/session";
import { daysUntil, initials } from "@/lib/tenants";
import { SpacesTable, type SpaceRow } from "./table";

export const metadata = { title: "Espaces" };
const PAGE_SIZE = 15;
const TEAM = [...STAFF_ROLES, "formateur"];

type SQL = NonNullable<ReturnType<typeof and>>;
type SP = Record<string, string | string[] | undefined>;

export default async function EspacesPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await requireConsole();
  const params = await searchParams;
  const statut = str(params.statut);
  const type = str(params.type);
  const plan = str(params.plan);
  const ville = str(params.ville);
  const hebergement = str(params.hebergement);
  const tri = str(params.tri) || "nom";
  const q = str(params.q).trim();
  const page = pageParam(params.page);

  const learners = sql<number>`(select count(*) from learner l where l.organization_id = "tenant"."id")`.mapWith(Number);
  const users = sql<number>`(select count(*) from member m where m.organization_id = "tenant"."id" and m.role in (${sql.join(TEAM.map((r) => sql`${r}`), sql`, `)}))`.mapWith(Number);
  const unpaidSince = sql<string | null>`(select min(p.due_at)::text from platform_invoice p where p.organization_id = "tenant"."id" and p.status = 'impayee')`;

  const conds: SQL[] = [];
  if (statut) conds.push(eq(tenant.status, statut));
  if (type === "cfa") conds.push(sql`${tenant.type} in ('cfa', 'cfa_of')`);
  else if (type === "of") conds.push(sql`${tenant.type} in ('of', 'cfa_of')`);
  if (plan) conds.push(eq(tenant.plan, plan));
  if (ville) conds.push(eq(tenant.city, ville));
  if (hebergement) conds.push(eq(tenant.hosting, hebergement));
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const digits = q.replace(/\s/g, "");
    conds.push(or(
      ilike(organization.name, like), ilike(organization.slug, like), ilike(tenant.city, like), ilike(tenant.email, like),
      sql`replace(coalesce(${tenant.siret}, ''), ' ', '') ilike ${`%${digits}%`}`, sql`replace(coalesce(${tenant.nda}, ''), ' ', '') ilike ${`%${digits}%`}`,
      sql`coalesce(${tenant.uai}, '') ilike ${like}`, sql`coalesce(${tenant.customDomain}, '') ilike ${like}`,
    )!);
  }
  const where = conds.length ? and(...conds) : undefined;
  const order = {
    nom: [sql`lower(${organization.name})`],
    recent: [sql`${organization.createdAt} desc`],
    mrr: [sql`${tenant.mrrCents} desc`, sql`lower(${organization.name})`],
    sante: [sql`${tenant.healthScore} asc nulls last`],
    quota: [sql`(${learners})::float / nullif(${tenant.quotaLearners}, 0) desc nulls last`],
    apprenants: [sql`${learners} desc`],
  }[tri] ?? [sql`lower(${organization.name})`];

  const [rows, totals, byStatus, cities, plans] = await Promise.all([
    db.select({
      id: tenant.id, name: organization.name, slug: organization.slug, type: tenant.type, city: tenant.city, plan: tenant.plan, hosting: tenant.hosting,
      status: tenant.status, trialEndsAt: tenant.trialEndsAt, quota: tenant.quotaLearners, mrr: tenant.mrrCents, learners, users, unpaidSince, createdAt: organization.createdAt,
      modules: tenant.modules,
    }).from(tenant).innerJoin(organization, eq(organization.id, tenant.id)).where(where).orderBy(...order).limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ total: sql<number>`count(*)`.mapWith(Number) }).from(tenant).innerJoin(organization, eq(organization.id, tenant.id)).where(where),
    db.select({ status: tenant.status, n: sql<number>`count(*)`.mapWith(Number) }).from(tenant).groupBy(tenant.status),
    db.selectDistinct({ city: tenant.city }).from(tenant).where(sql`${tenant.city} is not null`).orderBy(tenant.city),
    db.select({ plan: tenant.plan, n: sql<number>`count(*)`.mapWith(Number) }).from(tenant).groupBy(tenant.plan),
  ]);

  const total = totals[0]?.total ?? 0;
  const count = (s: string) => byStatus.find((b) => b.status === s)?.n ?? 0;
  const all = byStatus.reduce((a, b) => a + b.n, 0);
  const newSince = Date.now() - 14 * 86_400_000;

  const data: SpaceRow[] = rows.map((t) => {
    const boostPlus = (t.modules ?? []).includes("boost_plus");
    const trial = daysUntil(t.trialEndsAt);
    let label = statusLabel(t.status);
    if (t.status === "essai" && trial !== null) label = trial >= 0 ? `Essai · J-${trial}` : `Essai échu · J+${-trial}`;
    if (t.status === "impaye" && t.unpaidSince) label = `Impayé · J+${Math.max(0, -(daysUntil(`${t.unpaidSince}T00:00:00+04:00`) ?? 0))}`;
    if (t.status === "actif" && t.createdAt.getTime() > newSince) label = "Nouveau";
    return {
      id: t.id, name: t.name, slug: t.slug, initials: initials(t.name), type: TYPE_SHORT[t.type] ?? t.type, city: t.city ?? "—",
      plan: `${t.status === "essai" && t.plan !== "essai" ? "Essai · " : ""}${planLabel(t.plan)}${boostPlus ? " + Boost+" : ""}`,
      hosting: HOSTING_LABEL[t.hosting] ?? t.hosting, hostingDedicated: t.hosting === "dedie",
      learners: t.learners, quota: t.plan === "reseau" ? null : t.quota, users: t.users,
      mrr: euros(t.mrr), status: t.status, statusLabel: label, statusTone: label === "Nouveau" ? "mauve" : STATUS_TONE[t.status] ?? "neutral",
      inTrial: t.status === "essai", suspended: t.status === "suspendu" || t.status === "lecture_seule",
    };
  });

  const base = "/espaces";
  const filtered = !!(statut || type || plan || ville || hebergement || q);

  return (
    <>
      <PageHeader eyebrow="Clients" title="Espaces"
        description="Chaque espace est une entité isolée : ses données, ses utilisateurs, son catalogue. Aucun espace ne voit les autres."
        actions={<>
          <a className={buttonClass("default", "sm")} href={`/api/espaces/export${filtered ? `?${new URLSearchParams(Object.entries({ statut, type, plan, ville, hebergement, q }).filter(([, v]) => v))}` : ""}`}><Download className="i i-sm" />Exporter CSV</a>
          <Link className={buttonClass("default", "sm")} href="/automatisations"><Zap className="i i-sm" />Création automatique</Link>
          {can(ctx.role, "write") ? <Link className={buttonClass("primary", "sm")} href="/espaces/nouveau"><Plus className="i i-sm" />Créer un espace</Link> : null}
        </>} />

      <div className="row g8 wrap" style={{ alignItems: "center" }}>
        <ChipLink href={hrefWith(base, params, { statut: null })} on={!statut}>Tous · {all}</ChipLink>
        {(["actif", "essai", "impaye", "lecture_seule", "suspendu"] as const).map((s) => count(s) || statut === s ? (
          <ChipLink key={s} href={hrefWith(base, params, { statut: statut === s ? null : s })} on={statut === s}>{s === "actif" ? "Actifs" : s === "impaye" ? "Impayés" : statusLabel(s)} · {count(s)}</ChipLink>
        ) : null)}
        <span className="vr" style={{ margin: "0 4px" }} />
        <ChipLink href={hrefWith(base, params, { type: type === "cfa" ? null : "cfa" })} on={type === "cfa"}>CFA</ChipLink>
        <ChipLink href={hrefWith(base, params, { type: type === "of" ? null : "of" })} on={type === "of"}>Organisme de formation</ChipLink>
        <ChipLink href={hrefWith(base, params, { hebergement: hebergement === "dedie" ? null : "dedie" })} on={hebergement === "dedie"}>Hébergement dédié</ChipLink>
        <div className="grow" />
        <form className="input-wrap" action={base} style={{ width: 280, maxWidth: "100%" }} role="search">
          {Object.entries({ statut, type, plan, ville, hebergement, tri: tri === "nom" ? "" : tri }).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
          <Search className="i i-sm" />
          <input name="q" className="input" defaultValue={q} aria-label="Rechercher un espace" placeholder="Nom, SIRET, NDA, sous-domaine…" />
        </form>
      </div>

      <div className="card card-flush">
        <div className="row between wrap g8" style={{ padding: "12px 20px", borderBottom: "1px solid var(--line)" }}>
          <form className="row g8 wrap" action={base} aria-label="Filtres complémentaires">
            {Object.entries({ statut, type, hebergement, q }).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
            <select name="plan" className="select" defaultValue={plan} aria-label="Offre" style={{ width: 150, height: 32 }}>
              <option value="">Toutes les offres</option>
              {plans.map((p) => <option key={p.plan} value={p.plan}>{planLabel(p.plan)} ({p.n})</option>)}
            </select>
            <select name="ville" className="select" defaultValue={ville} aria-label="Commune" style={{ width: 170, height: 32 }}>
              <option value="">Toutes les communes</option>
              {cities.map((c) => <option key={c.city!} value={c.city!}>{c.city}</option>)}
            </select>
            <select name="tri" className="select" defaultValue={tri} aria-label="Trier par" style={{ width: 190, height: 32 }}>
              <option value="nom">Tri : nom</option>
              <option value="recent">Tri : plus récents</option>
              <option value="mrr">Tri : revenu mensuel</option>
              <option value="sante">Tri : santé la plus faible</option>
              <option value="quota">Tri : quota le plus utilisé</option>
              <option value="apprenants">Tri : nombre d’apprenants</option>
            </select>
            <button className="btn btn-sm" type="submit">Appliquer</button>
            {filtered ? <Link className="btn btn-sm btn-ghost" href={base}>Effacer les filtres</Link> : null}
          </form>
          <span className="small muted">{total} espace{total > 1 ? "s" : ""}{filtered ? " correspondant" + (total > 1 ? "s" : "") : ""}</span>
        </div>
        <SpacesTable rows={data} canWrite={can(ctx.role, "write")} canImpersonate={can(ctx.role, "impersonate")} />
        <Pagination base={base} params={params} page={page} pageSize={PAGE_SIZE} total={total} label="espaces" />
      </div>
    </>
  );
}
