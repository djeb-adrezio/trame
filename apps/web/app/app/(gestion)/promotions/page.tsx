import { dateCourte, nombre, pourcent } from "@trame/core";
import { and, asc, count, db, desc, eq, formation, ilike, inArray, learner, ne, or, site, sum, trainingSession, user } from "@trame/db";
import { Empty, Kpi, Progress } from "@trame/ui";
import { Archive, CalendarRange, Filter, GraduationCap, Plus, School, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { SQL } from "drizzle-orm";
import { staffPage } from "@/lib/app/ctx";
import { Dialog } from "../../_components/dialog";
import { PageHeader } from "../../_components/page-header";
import { pageOf, Pagination } from "../../_components/pagination";
import { SearchParamInput, SegParam, SelectParam } from "../../_components/url-filters";
import { SESSION_STATUS_LABEL, SESSION_STATUS_TONE } from "../catalogue/_ui";
import { PromotionForm, promotionOptions } from "./_ui";

export const metadata: Metadata = { title: "Promotions" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const PAGE_SIZE = 25;

export default async function PromotionsPage({ searchParams }: { searchParams: SP }) {
  const ctx = await staffPage();
  const sp = await searchParams;
  const org = ctx.org.id;
  const of = ctx.tenant.type === "of";
  const noun = of ? "session" : "promotion";
  const q = one(sp.q).trim();
  const formationId = one(sp.formation);
  const siteId = one(sp.site);
  const vue = one(sp.vue) === "archivees" ? "archivees" : one(sp.vue) === "toutes" ? "toutes" : "actives";
  const page = pageOf({ page: one(sp.page) });

  const where: SQL[] = [eq(trainingSession.organizationId, org)];
  if (vue === "actives") where.push(ne(trainingSession.status, "terminee"));
  if (vue === "archivees") where.push(eq(trainingSession.status, "terminee"));
  if (formationId) where.push(eq(trainingSession.formationId, formationId));
  if (siteId) where.push(eq(trainingSession.siteId, siteId));
  if (q) {
    const like = `%${q.replace(/[%_]/g, "").slice(0, 80)}%`;
    where.push(or(ilike(trainingSession.name, like), ilike(formation.title, like))!);
  }

  const [options, rows, [{ n: total } = { n: 0 }], [kActive], [kLearners]] = await Promise.all([
    promotionOptions(org),
    db.select({ s: trainingSession, formationTitle: formation.title, siteName: site.name, referent: user.name })
      .from(trainingSession)
      .innerJoin(formation, eq(formation.id, trainingSession.formationId))
      .leftJoin(site, eq(site.id, trainingSession.siteId))
      .leftJoin(user, eq(user.id, trainingSession.referentUserId))
      .where(and(...where))
      .orderBy(asc(trainingSession.status), desc(trainingSession.startDate), asc(trainingSession.name))
      .limit(PAGE_SIZE).offset((page - 1) * PAGE_SIZE),
    db.select({ n: count() }).from(trainingSession).innerJoin(formation, eq(formation.id, trainingSession.formationId)).where(and(...where)),
    db.select({ n: count(), places: sum(trainingSession.capacity) }).from(trainingSession).where(and(eq(trainingSession.organizationId, org), inArray(trainingSession.status, ["ouverte", "en_cours", "planifiee"]))),
    db.select({ n: count() }).from(learner).innerJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
      .where(and(eq(learner.organizationId, org), ne(trainingSession.status, "terminee"))),
  ]);
  const ids = rows.map((r) => r.s.id);
  const fill = ids.length
    ? await db.select({ id: learner.sessionId, n: count() }).from(learner).where(and(eq(learner.organizationId, org), inArray(learner.sessionId, ids))).groupBy(learner.sessionId)
    : [];
  const fm = new Map(fill.map((f) => [f.id, f.n]));
  const places = Number(kActive?.places ?? 0);
  const enrolled = kLearners?.n ?? 0;

  const params = { q: q || undefined, formation: formationId || undefined, site: siteId || undefined, vue: vue === "actives" ? undefined : vue };
  const filtered = Boolean(q || formationId || siteId);

  return (
    <>
      <PageHeader
        title={of ? "Sessions" : "Promotions"}
        subtitle={`Les ${noun}s regroupent les apprenants d'une formation sur une période : planning, émargement, notes et examens s'y rattachent.`}
        breadcrumb={[{ label: of ? "Sessions" : "Promotions" }]}
        actions={
          options.formations.length ? (
            <Dialog title={of ? "Nouvelle session" : "Nouvelle promotion"} description="Rattachez-la à une formation du catalogue, puis inscrivez-y les apprenants depuis leur fiche." triggerClassName="btn btn-primary" trigger={<><Plus className="i i-sm" />{of ? "Nouvelle session" : "Nouvelle promotion"}</>} width={620}>
              <PromotionForm id={null} options={options} defaults={{ formationId: formationId || undefined }} />
            </Dialog>
          ) : null
        }
      />

      <div className="grid cols-auto-s">
        <Kpi label={`${of ? "Sessions" : "Promotions"} actives`} value={nombre(kActive?.n ?? 0)} icon={School} foot="planifiées, ouvertes ou en cours" />
        <Kpi label="Apprenants inscrits" value={nombre(enrolled)} icon={GraduationCap} foot={`dans les ${noun}s actives`} />
        <Kpi label="Places restantes" value={nombre(Math.max(0, places - enrolled))} icon={Users} foot={`sur ${nombre(places)} places`} />
        <Kpi label="Taux de remplissage" value={places ? pourcent(enrolled / places) : "—"} icon={CalendarRange} tone={places && enrolled / places >= 0.9 ? "emeraude" : undefined} />
      </div>

      <section className="card card-flush">
        <div className="row g8 wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
          <SegParam param="vue" label="Promotions affichées" options={[{ value: "actives", label: "Actives" }, { value: "archivees", label: "Archivées" }, { value: "toutes", label: "Toutes" }]} />
          <SearchParamInput placeholder="Nom de la promotion ou formation" label="Rechercher une promotion" />
          <SelectParam param="formation" label="Formation" allLabel="Toutes les formations" options={options.formations.map((f) => ({ value: f.id, label: f.label }))} style={{ maxWidth: 260 }} />
          {options.sites.length > 1 ? <SelectParam param="site" label="Site" allLabel="Tous les sites" options={options.sites.map((s) => ({ value: s.id, label: s.label }))} /> : null}
          {filtered ? <Link href={vue === "actives" ? "/app/promotions" : `/app/promotions?vue=${vue}`} className="btn btn-ghost btn-sm"><Filter className="i i-sm" />Réinitialiser</Link> : null}
        </div>
        {rows.length === 0 ? (
          <div style={{ padding: 24 }}>
            <Empty icon={vue === "archivees" ? Archive : School} title={vue === "archivees" ? `Aucune ${noun} archivée` : `Aucune ${noun}`}>
              {filtered ? "Aucune promotion ne correspond à ces filtres." : options.formations.length ? `Créez une ${noun} pour y inscrire des apprenants et planifier les cours.` : "Ajoutez d'abord une formation au catalogue."}
            </Empty>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>{of ? "Session" : "Promotion"}</th><th>Site</th><th>Dates</th><th style={{ minWidth: 170 }}>Remplissage</th><th>Référent</th><th>Statut</th></tr></thead>
              <tbody>
                {rows.map(({ s, formationTitle, siteName, referent }) => {
                  const n = fm.get(s.id) ?? 0;
                  const ratio = s.capacity ? n / s.capacity : 0;
                  return (
                    <tr key={s.id}>
                      <td style={{ whiteSpace: "normal", minWidth: 240 }}>
                        <Link href={`/app/promotions/${s.id}`} className="col" style={{ lineHeight: 1.3, color: "var(--text)" }}>
                          <span className="strong">{s.name}</span>
                          <span className="xs faint">{formationTitle}</span>
                        </Link>
                      </td>
                      <td className="muted">{siteName ?? "Distanciel"}</td>
                      <td className="muted num">{dateCourte(s.startDate)} → {dateCourte(s.endDate)}</td>
                      <td>
                        <div className="col g4">
                          <span className="xs"><span className="strong num">{n}</span> <span className="muted">/ {s.capacity} places</span></span>
                          <Progress value={Math.min(100, ratio * 100)} tone={ratio > 1 ? "rouge" : ratio >= 0.9 ? "emeraude" : undefined} />
                        </div>
                      </td>
                      <td className="muted">{referent ?? "—"}</td>
                      <td><span className={SESSION_STATUS_TONE[s.status] ?? "badge"}>{SESSION_STATUS_LABEL[s.status] ?? s.status}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/app/promotions" params={params} />
      </section>
    </>
  );
}
