import { dateCourte, nombre } from "@trame/core";
import { and, application, asc, count, db, eq, formation, gte, learner, site, trainingSession } from "@trame/db";
import { Empty, Progress } from "@trame/ui";
import { CalendarDays, ExternalLink, Pencil, Plus, Star, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { modulePage } from "@/lib/app/ctx";
import { ActionButton } from "../../../_components/action-button";
import { Dialog } from "../../../_components/dialog";
import { PageHeader } from "../../../_components/page-header";
import { boostCheckFormation, deleteFormation, deleteSession, setFeatured, setPublished, updateFormation } from "../actions";
import { KIND_LABEL, SESSION_STATUS_LABEL, SESSION_STATUS_TONE, SessionForm, levelLabel } from "../_ui";
import { BoostCheck } from "./boost-check";
import { FormationForm } from "./formation-form";

type Params = Promise<{ id: string }>;

async function load(id: string, orgId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [f] = await db.select().from(formation).where(and(eq(formation.id, id), eq(formation.organizationId, orgId))).limit(1);
  return f ?? null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const ctx = await modulePage("catalogue");
  const f = await load(id, ctx.org.id);
  return { title: f ? `${f.title} — Catalogue` : "Formation introuvable" };
}

export default async function FormationPage({ params }: { params: Params }) {
  const { id } = await params;
  const ctx = await modulePage("catalogue");
  const f = await load(id, ctx.org.id);
  if (!f) notFound();
  const org = ctx.org.id;
  const since = new Date(Date.now() - 30 * 86_400_000);

  const [sites, sessions, fill, [learners], [apps30]] = await Promise.all([
    db.select().from(site).where(eq(site.organizationId, org)).orderBy(asc(site.name)),
    db.select().from(trainingSession).where(and(eq(trainingSession.organizationId, org), eq(trainingSession.formationId, f.id))).orderBy(asc(trainingSession.startDate)),
    db.select({ id: learner.sessionId, n: count() }).from(learner).where(and(eq(learner.organizationId, org), eq(learner.formationId, f.id))).groupBy(learner.sessionId),
    db.select({ n: count() }).from(learner).where(and(eq(learner.organizationId, org), eq(learner.formationId, f.id))),
    db.select({ n: count() }).from(application).where(and(eq(application.organizationId, org), eq(application.formationId, f.id), gte(application.createdAt, since))),
  ]);
  const fm = new Map(fill.map((x) => [x.id, x.n]));
  const siteOpts = sites.map((s) => ({ id: s.id, label: `${s.name} (${s.city})` }));
  const siteName = new Map(sites.map((s) => [s.id, s.name]));
  const ind = f.indicators ?? {};
  const meta = [KIND_LABEL[f.kind] ?? f.kind, levelLabel(f.level) !== "—" ? levelLabel(f.level) : null, f.rncpCode, f.durationHours ? `${nombre(f.durationHours)} h` : null, f.durationLabel].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader
        title={f.title}
        subtitle={meta}
        breadcrumb={[{ label: "Catalogue", href: "/app/catalogue" }, { label: f.title }]}
        actions={
          <>
            {f.published ? <span className="badge badge-ink"><span className="dot" style={{ background: "#fff" }} />Publiée</span> : <span className="badge">Brouillon</span>}
            {f.featured ? <span className="badge badge-mauve"><Star className="i i-sm" />Mise en avant</span> : null}
            <a className="btn btn-sm" href={`/c/${ctx.org.slug}`} target="_blank" rel="noreferrer"><ExternalLink className="i i-sm" />Voir sur le catalogue public</a>
          </>
        }
      />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
        <section className="card" style={{ flex: "999 1 560px", minWidth: 0 }}>
          <FormationForm
            action={updateFormation.bind(null, f.id)}
            sites={siteOpts}
            f={{
              title: f.title, subtitle: f.subtitle, slug: f.slug, kind: f.kind, domain: f.domain, level: f.level, rncpCode: f.rncpCode, certifier: f.certifier,
              durationHours: f.durationHours, durationLabel: f.durationLabel, rhythm: f.rhythm, objectives: f.objectives ?? [], prerequisites: f.prerequisites,
              audience: f.audience, programme: f.programme ?? [], methods: f.methods, evaluationMethods: f.evaluationMethods, accessDelay: f.accessDelay,
              accessibility: f.accessibility, outcomes: f.outcomes, priceCents: f.priceCents, priceLabel: f.priceLabel, fundings: f.fundings ?? [],
              siteIds: f.siteIds ?? [], indicators: f.indicators ?? null,
            }}
          />
          <BoostCheck action={boostCheckFormation.bind(null, f.id)} />
        </section>

        <aside className="col g16" style={{ flex: "1 1 320px", minWidth: 0 }}>
          <div className="card-sunk col g10">
            <span className="h3">Publication</span>
            <div className="row between small g8">
              <span>Visible sur le catalogue public</span>
              <ActionButton action={setPublished.bind(null, f.id, !f.published)} className={f.published ? "btn btn-sm" : "btn btn-sm btn-primary"}>
                {f.published ? "Retirer" : "Publier"}
              </ActionButton>
            </div>
            <div className="row between small g8">
              <span>Mise en avant en page d'accueil</span>
              <ActionButton action={setFeatured.bind(null, f.id, !f.featured)} className={f.featured ? "btn btn-sm btn-soft-mauve" : "btn btn-sm"} disabled={!f.published && !f.featured} title={!f.published ? "Publiez d'abord la formation" : undefined}>
                <Star className="i i-sm" />{f.featured ? "Retirer" : "Mettre en avant"}
              </ActionButton>
            </div>
            <div className="field">
              <span className="label">Adresse de la fiche</span>
              <span className="input mono row" style={{ fontSize: 12.5, color: "var(--text-3)", overflow: "hidden" }}>/c/{ctx.org.slug}/{f.slug}</span>
            </div>
          </div>
          <div className="card-sunk col g10">
            <div className="row between"><span className="h3">Indicateurs de résultats</span><span className="badge badge-roi">Qualiopi · ind. 2</span></div>
            {[["Taux de réussite", ind.reussite], ["Satisfaction", ind.satisfaction], ["Insertion à 6 mois", ind.insertion], ["Abandon / rupture", ind.abandon]].map(([l, v]) => (
              <div key={l as string} className="row between small"><span className="muted">{l}</span><span className="strong num">{v != null ? `${v} %` : "—"}</span></div>
            ))}
            <span className="xs faint">{ind.annee ? `Résultats de la promotion ${ind.annee}.` : "Année de référence non renseignée."} Modifiables dans l'onglet « Indicateurs de résultats ».</span>
          </div>
          <div className="card-sunk col g8">
            <span className="h3">En chiffres</span>
            <div className="row between small"><span className="muted">Apprenants rattachés</span><span className="strong num">{nombre(learners?.n ?? 0)}</span></div>
            <div className="row between small"><span className="muted">Candidatures (30 j)</span><span className="strong num">{nombre(apps30?.n ?? 0)}</span></div>
            <div className="row between small"><span className="muted">Sessions</span><span className="strong num">{nombre(sessions.length)}</span></div>
            <Link href={`/app/apprenants?formation=${f.id}`} className="small">Voir les apprenants</Link>
          </div>
          {!f.published && sessions.length === 0 && (learners?.n ?? 0) === 0 ? (
            <ActionButton action={deleteFormation.bind(null, f.id)} className="btn btn-sm btn-danger-ghost" confirm={`Supprimer définitivement la formation « ${f.title} » ?`}>
              <Trash2 className="i i-sm" />Supprimer ce brouillon
            </ActionButton>
          ) : null}
        </aside>
      </div>

      <section className="card card-flush">
        <div className="row between wrap g12" style={{ padding: 16, borderBottom: "1px solid var(--line)" }}>
          <div className="col g2"><span className="h3">Sessions et promotions</span><span className="xs faint">Remplissage calculé à partir des apprenants rattachés à chaque session.</span></div>
          <Dialog trigger={<><Plus className="i i-sm" />Nouvelle session</>} triggerClassName="btn btn-sm btn-primary" title="Nouvelle session" description={f.title}>
            <SessionForm sessionId={null} formations={[{ id: f.id, label: f.title }]} sites={siteOpts} defaults={{ formationId: f.id, name: `${f.title} — ` }} lockFormation />
          </Dialog>
        </div>
        {sessions.length === 0 ? (
          <Empty icon={CalendarDays} title="Aucune session">Créez une première session pour ouvrir les inscriptions.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Session</th><th>Site</th><th>Dates</th><th style={{ minWidth: 180 }}>Remplissage</th><th>Statut</th><th className="r">Actions</th></tr></thead>
              <tbody>
                {sessions.map((s) => {
                  const n = fm.get(s.id) ?? 0;
                  const ratio = s.capacity ? n / s.capacity : 0;
                  return (
                    <tr key={s.id}>
                      <td className="strong"><Link href={`/app/promotions/${s.id}`} style={{ color: "var(--text)" }}>{s.name}</Link></td>
                      <td className="muted">{s.siteId ? siteName.get(s.siteId) ?? "—" : "—"}</td>
                      <td className="muted num">{dateCourte(s.startDate)} → {dateCourte(s.endDate)}</td>
                      <td><div className="col g4"><span className="xs"><span className="strong num">{n}</span> <span className="muted">/ {s.capacity} places</span></span><Progress value={ratio * 100} tone={ratio > 1 ? "rouge" : ratio >= 0.9 ? "emeraude" : undefined} /></div></td>
                      <td><span className={SESSION_STATUS_TONE[s.status] ?? "badge"}>{SESSION_STATUS_LABEL[s.status] ?? s.status}</span></td>
                      <td className="r" style={{ whiteSpace: "nowrap" }}>
                        <Dialog trigger={<Pencil className="i i-sm" />} triggerLabel={`Modifier la session ${s.name}`} triggerClassName="btn btn-ghost btn-icon btn-sm" title="Modifier la session">
                          <SessionForm sessionId={s.id} formations={[{ id: f.id, label: f.title }]} sites={siteOpts} lockFormation
                            defaults={{ formationId: f.id, name: s.name, siteId: s.siteId, startDate: s.startDate, endDate: s.endDate, capacity: s.capacity, status: s.status }} />
                        </Dialog>
                        {n === 0 ? (
                          <ActionButton action={deleteSession.bind(null, s.id)} className="btn btn-ghost btn-icon btn-sm" ariaLabel={`Supprimer la session ${s.name}`} confirm={`Supprimer la session « ${s.name} » ?`}>
                            <Trash2 className="i i-sm" />
                          </ActionButton>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
