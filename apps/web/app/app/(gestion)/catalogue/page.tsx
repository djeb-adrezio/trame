import { DOMAINES, NIVEAUX, dateCourte, nombre } from "@trame/core";
import { and, application, asc, count, db, eq, formation, gte, ilike, learner, room, site, trainingSession } from "@trame/db";
import { Empty, Field, Progress } from "@trame/ui";
import { BookOpen, Building, DoorOpen, ExternalLink, MapPin, Pencil, Plus, Star, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { modulePage } from "@/lib/app/ctx";
import { ActionButton } from "../../_components/action-button";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { Dialog } from "../../_components/dialog";
import { PageHeader } from "../../_components/page-header";
import { SearchParamInput, SelectParam } from "../../_components/url-filters";
import { createFormation, deleteRoom, deleteSite } from "./actions";
import { KIND_LABEL, RoomForm, SESSION_STATUS_LABEL, SESSION_STATUS_TONE, SessionForm, SiteForm, levelLabel } from "./_ui";

export const metadata: Metadata = { title: "Catalogue" };

type SP = Promise<{ onglet?: string; q?: string; etat?: string; type?: string; formation?: string }>;

export default async function CataloguePage({ searchParams }: { searchParams: SP }) {
  const ctx = await modulePage("catalogue");
  const sp = await searchParams;
  const tab = sp.onglet === "sessions" || sp.onglet === "sites" ? sp.onglet : "formations";
  const org = ctx.org.id;

  const [formations, sites] = await Promise.all([
    db.select({ id: formation.id, title: formation.title }).from(formation).where(eq(formation.organizationId, org)).orderBy(asc(formation.title)),
    db.select().from(site).where(eq(site.organizationId, org)).orderBy(asc(site.name)),
  ]);
  const formationOpts = formations.map((f) => ({ id: f.id, label: f.title }));
  const siteOpts = sites.map((s) => ({ id: s.id, label: `${s.name} (${s.city})` }));

  const tabs = [
    { key: "formations", label: "Formations", n: formations.length },
    { key: "sessions", label: "Sessions et promotions" },
    { key: "sites", label: "Sites et salles", n: sites.length },
  ];

  return (
    <>
      <PageHeader
        title="Catalogue & offres"
        subtitle="Vos formations, leurs sessions et vos lieux d'accueil. Les fiches publiées alimentent le catalogue public (Qualiopi, indicateur 1)."
        breadcrumb={[{ label: "Qualité & admin" }, { label: "Catalogue" }]}
        actions={
          <>
            <a className="btn" href={`/c/${ctx.org.slug}`} target="_blank" rel="noreferrer"><ExternalLink className="i i-sm" />Voir le catalogue public</a>
            <Dialog trigger={<><Plus className="i i-sm" />Nouvelle formation</>} triggerClassName="btn btn-primary" title="Nouvelle formation" description="La fiche est créée en brouillon : vous la complétez avant de la publier.">
              <ActionForm action={createFormation} className="col g12">
                <Field label="Intitulé" htmlFor="nf-title"><input id="nf-title" name="title" className="input" required minLength={3} placeholder="BTS Management commercial opérationnel" /></Field>
                <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <Field label="Type" htmlFor="nf-kind">
                    <select id="nf-kind" name="kind" className="select" defaultValue="apprentissage">
                      {Object.entries(KIND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </Field>
                  <Field label="Domaine" htmlFor="nf-domain">
                    <select id="nf-domain" name="domain" className="select" defaultValue="" required>
                      <option value="" disabled>Choisir</option>
                      {DOMAINES.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </Field>
                  <Field label="Niveau" htmlFor="nf-level">
                    <select id="nf-level" name="level" className="select" defaultValue="">
                      <option value="">Sans niveau (certification, module court)</option>
                      {Object.entries(NIVEAUX).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select>
                  </Field>
                  <Field label="Durée (heures)" htmlFor="nf-hours"><input id="nf-hours" name="durationHours" type="number" min={1} className="input" /></Field>
                </div>
                <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Création…">Créer la formation</SubmitButton></div>
              </ActionForm>
            </Dialog>
          </>
        }
      />
      <nav className="tabs" aria-label="Sections du catalogue">
        {tabs.map((t) => (
          <Link key={t.key} href={t.key === "formations" ? "/app/catalogue" : `/app/catalogue?onglet=${t.key}`} className={`tab${tab === t.key ? " on" : ""}`} aria-current={tab === t.key ? "page" : undefined} style={{ color: tab === t.key ? "var(--text)" : "var(--text-3)" }}>
            {t.label}{t.n !== undefined ? <span className="badge">{t.n}</span> : null}
          </Link>
        ))}
      </nav>
      {tab === "formations" ? <FormationsTab org={org} sp={sp} /> : null}
      {tab === "sessions" ? <SessionsTab org={org} sp={sp} formationOpts={formationOpts} siteOpts={siteOpts} /> : null}
      {tab === "sites" ? <SitesTab org={org} sites={sites} siteOpts={siteOpts} /> : null}
    </>
  );
}

async function FormationsTab({ org, sp }: { org: string; sp: Awaited<SP> }) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const conds = [eq(formation.organizationId, org)];
  if (sp.q) conds.push(ilike(formation.title, `%${sp.q.replace(/[%_]/g, "")}%`));
  if (sp.etat === "publie") conds.push(eq(formation.published, true));
  if (sp.etat === "brouillon") conds.push(eq(formation.published, false));
  if (sp.type && KIND_LABEL[sp.type]) conds.push(eq(formation.kind, sp.type));
  const [rows, sessCounts, learnerCounts, preCounts, allSites] = await Promise.all([
    db.select().from(formation).where(and(...conds)).orderBy(asc(formation.title)),
    db.select({ id: trainingSession.formationId, n: count() }).from(trainingSession).where(eq(trainingSession.organizationId, org)).groupBy(trainingSession.formationId),
    db.select({ id: learner.formationId, n: count() }).from(learner).where(eq(learner.organizationId, org)).groupBy(learner.formationId),
    db.select({ id: application.formationId, n: count() }).from(application).where(and(eq(application.organizationId, org), gte(application.createdAt, since))).groupBy(application.formationId),
    db.select({ id: site.id, city: site.city }).from(site).where(eq(site.organizationId, org)),
  ]);
  const m = (xs: { id: string | null; n: number }[]) => new Map(xs.map((x) => [x.id, x.n]));
  const sc = m(sessCounts), lc = m(learnerCounts), pc = m(preCounts);
  const siteCity = new Map(allSites.map((s) => [s.id, s.city]));
  const published = rows.filter((r) => r.published).length;

  return (
    <section className="card card-flush">
      <div className="row between wrap g12" style={{ padding: 14, borderBottom: "1px solid var(--line)" }}>
        <div className="row g8 wrap grow">
          <SearchParamInput placeholder="Rechercher une formation" label="Rechercher une formation" />
          <SelectParam param="etat" label="État de publication" allLabel="Toutes" options={[{ value: "publie", label: "Publiées" }, { value: "brouillon", label: "Brouillons" }]} />
          <SelectParam param="type" label="Type de formation" allLabel="Tous les types" options={Object.entries(KIND_LABEL).map(([value, label]) => ({ value, label }))} />
        </div>
        <span className="small muted">{nombre(published)} publiée{published > 1 ? "s" : ""} sur {nombre(rows.length)}</span>
      </div>
      {rows.length === 0 ? (
        <Empty icon={BookOpen} title="Aucune formation" >Aucune formation ne correspond à ces critères. Créez votre première fiche avec « Nouvelle formation ».</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr><th>Formation</th><th>Type</th><th>Niveau</th><th>Sites</th><th className="r">Sessions</th><th className="r">Apprenants</th><th className="r">Candidatures (30 j)</th><th className="r">Réussite</th><th>Catalogue</th></tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const cities = [...new Set((r.siteIds ?? []).map((id) => siteCity.get(id)).filter(Boolean))];
                return (
                  <tr key={r.id}>
                    <td style={{ whiteSpace: "normal", minWidth: 260 }}>
                      <Link href={`/app/catalogue/${r.id}`} className="col" style={{ lineHeight: 1.3, color: "var(--text)" }}>
                        <span className="strong row g6">{r.title}{r.featured ? <Star className="i i-sm c-mauve" aria-label="Mise en avant" /> : null}</span>
                        <span className="xs faint">{[r.domain, r.certifier, r.rncpCode].filter(Boolean).join(" · ")}</span>
                      </Link>
                    </td>
                    <td><span className="badge badge-outline">{KIND_LABEL[r.kind] ?? r.kind}</span></td>
                    <td className="muted">{levelLabel(r.level)}</td>
                    <td className="muted">{cities.length ? cities.join(", ") : "—"}</td>
                    <td className="r num">{nombre(sc.get(r.id) ?? 0)}</td>
                    <td className="r num">{nombre(lc.get(r.id) ?? 0)}</td>
                    <td className="r num strong">{nombre(pc.get(r.id) ?? 0)}</td>
                    <td className="r num">{r.indicators?.reussite != null ? `${r.indicators.reussite} %` : "—"}</td>
                    <td>{r.published ? <span className="badge badge-ink"><span className="dot" style={{ background: "#fff" }} />Publiée</span> : <span className="badge">Brouillon</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

async function SessionsTab({ org, sp, formationOpts, siteOpts }: { org: string; sp: Awaited<SP>; formationOpts: { id: string; label: string }[]; siteOpts: { id: string; label: string }[] }) {
  const conds = [eq(trainingSession.organizationId, org)];
  if (sp.formation) conds.push(eq(trainingSession.formationId, sp.formation));
  const [rows, fill] = await Promise.all([
    db.select({ s: trainingSession, fTitle: formation.title, siteName: site.name })
      .from(trainingSession)
      .innerJoin(formation, eq(formation.id, trainingSession.formationId))
      .leftJoin(site, eq(site.id, trainingSession.siteId))
      .where(and(...conds)).orderBy(asc(formation.title), asc(trainingSession.startDate)),
    db.select({ id: learner.sessionId, n: count() }).from(learner).where(eq(learner.organizationId, org)).groupBy(learner.sessionId),
  ]);
  const fm = new Map(fill.map((f) => [f.id, f.n]));
  return (
    <section className="card card-flush">
      <div className="row between wrap g12" style={{ padding: 14, borderBottom: "1px solid var(--line)" }}>
        <SelectParam param="formation" label="Filtrer par formation" allLabel="Toutes les formations" options={formationOpts.map((f) => ({ value: f.id, label: f.label }))} style={{ maxWidth: 380 }} />
        <Dialog trigger={<><Plus className="i i-sm" />Nouvelle session</>} triggerClassName="btn btn-primary btn-sm" title="Nouvelle session" description="Une session (ou promotion) regroupe les apprenants d'une formation sur une période.">
          <SessionForm sessionId={null} formations={formationOpts} sites={siteOpts} defaults={{ formationId: sp.formation }} />
        </Dialog>
      </div>
      {rows.length === 0 ? (
        <Empty icon={BookOpen} title="Aucune session">Créez une session pour ouvrir les inscriptions d'une formation.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Session</th><th>Site</th><th>Dates</th><th style={{ minWidth: 180 }}>Remplissage</th><th>Statut</th><th className="r">Actions</th></tr></thead>
            <tbody>
              {rows.map(({ s, fTitle, siteName }) => {
                const n = fm.get(s.id) ?? 0;
                const ratio = s.capacity ? n / s.capacity : 0;
                return (
                  <tr key={s.id}>
                    <td style={{ whiteSpace: "normal", minWidth: 240 }}>
                      <div className="col" style={{ lineHeight: 1.3 }}>
                        <Link href={`/app/promotions/${s.id}`} className="strong" style={{ color: "var(--text)" }}>{s.name}</Link>
                        <Link href={`/app/catalogue/${s.formationId}`} className="xs">{fTitle}</Link>
                      </div>
                    </td>
                    <td className="muted">{siteName ?? "Distanciel"}</td>
                    <td className="muted num">{dateCourte(s.startDate)} → {dateCourte(s.endDate)}</td>
                    <td>
                      <div className="col g4">
                        <span className="xs"><span className="strong num">{n}</span> <span className="muted">/ {s.capacity} places</span></span>
                        <Progress value={ratio * 100} tone={ratio > 1 ? "rouge" : ratio >= 0.9 ? "emeraude" : undefined} />
                      </div>
                    </td>
                    <td><span className={SESSION_STATUS_TONE[s.status] ?? "badge"}>{SESSION_STATUS_LABEL[s.status] ?? s.status}</span></td>
                    <td className="r">
                      <Dialog trigger={<Pencil className="i i-sm" />} triggerLabel={`Modifier la session ${s.name}`} triggerClassName="btn btn-ghost btn-icon btn-sm" title="Modifier la session">
                        <SessionForm sessionId={s.id} formations={formationOpts} sites={siteOpts}
                          defaults={{ formationId: s.formationId, name: s.name, siteId: s.siteId, startDate: s.startDate, endDate: s.endDate, capacity: s.capacity, status: s.status }} />
                      </Dialog>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

async function SitesTab({ org, sites, siteOpts }: { org: string; sites: (typeof site.$inferSelect)[]; siteOpts: { id: string; label: string }[] }) {
  const [rooms, learnersBySite] = await Promise.all([
    db.select().from(room).where(eq(room.organizationId, org)).orderBy(asc(room.name)),
    db.select({ id: trainingSession.siteId, n: count() }).from(learner)
      .innerJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
      .where(eq(learner.organizationId, org)).groupBy(trainingSession.siteId),
  ]);
  const lm = new Map(learnersBySite.map((x) => [x.id, x.n]));
  return (
    <div className="col g16">
      <div className="row between wrap g12">
        <p className="small muted">Les sites apparaissent sur les fiches du catalogue ; les salles servent au planning et à l'émargement par QR code.</p>
        <Dialog trigger={<><Plus className="i i-sm" />Ajouter un site</>} triggerClassName="btn btn-primary btn-sm" title="Nouveau site">
          <SiteForm siteId={null} />
        </Dialog>
      </div>
      {sites.length === 0 ? <Empty icon={MapPin} title="Aucun site">Ajoutez le siège de votre organisme pour commencer.</Empty> : null}
      <div className="grid cols-auto-l">
        {sites.map((s) => {
          const rs = rooms.filter((r) => r.siteId === s.id);
          const places = rs.reduce((a, r) => a + r.capacity, 0);
          return (
            <section key={s.id} className="card">
              <div className="card-h">
                <div className="row g10">
                  <span className="ic-box ic-soft"><Building className="i" /></span>
                  <div className="col" style={{ lineHeight: 1.3 }}>
                    <span className="h3 row g6">{s.name}{s.isHeadquarters ? <span className="badge badge-ink">Siège</span> : null}</span>
                    <span className="xs faint">{[s.address, s.city].filter(Boolean).join(" · ")}</span>
                  </div>
                </div>
                <div className="row g4">
                  <Dialog trigger={<Pencil className="i i-sm" />} triggerLabel={`Modifier le site ${s.name}`} triggerClassName="btn btn-ghost btn-icon btn-sm" title="Modifier le site">
                    <SiteForm siteId={s.id} defaults={s} />
                  </Dialog>
                  {!s.isHeadquarters ? (
                    <ActionButton action={deleteSite.bind(null, s.id)} className="btn btn-ghost btn-icon btn-sm" ariaLabel={`Supprimer le site ${s.name}`} confirm={`Supprimer le site « ${s.name} » et ses salles ?`}>
                      <Trash2 className="i i-sm" />
                    </ActionButton>
                  ) : null}
                </div>
              </div>
              <div className="row g16 small">
                <span><span className="strong num">{rs.length}</span> <span className="muted">salle{rs.length > 1 ? "s" : ""}</span></span>
                <span><span className="strong num">{places}</span> <span className="muted">places</span></span>
                <span><span className="strong num">{lm.get(s.id) ?? 0}</span> <span className="muted">apprenants</span></span>
              </div>
              <div className="list">
                {rs.map((r) => (
                  <div key={r.id} className="list-item" style={{ padding: "8px 0" }}>
                    <DoorOpen className="i i-sm faint" />
                    <span className="small grow">{r.name}</span>
                    <span className="xs muted num">{r.capacity} places</span>
                    <Dialog trigger={<Pencil className="i i-sm" />} triggerLabel={`Modifier la salle ${r.name}`} triggerClassName="btn btn-ghost btn-icon btn-sm" title="Modifier la salle">
                      <RoomForm roomId={r.id} siteId={s.id} sites={siteOpts} defaults={r} />
                    </Dialog>
                    <ActionButton action={deleteRoom.bind(null, r.id)} className="btn btn-ghost btn-icon btn-sm" ariaLabel={`Supprimer la salle ${r.name}`} confirm={`Supprimer la salle « ${r.name} » ? Les cours déjà planifiés n'auront plus de salle.`}>
                      <Trash2 className="i i-sm" />
                    </ActionButton>
                  </div>
                ))}
                {rs.length === 0 ? <span className="small muted">Aucune salle sur ce site.</span> : null}
              </div>
              <Dialog trigger={<><Plus className="i i-sm" />Ajouter une salle</>} triggerClassName="btn btn-sm" title={`Nouvelle salle — ${s.name}`}>
                <RoomForm roomId={null} siteId={s.id} sites={siteOpts} />
              </Dialog>
            </section>
          );
        })}
      </div>
    </div>
  );
}
