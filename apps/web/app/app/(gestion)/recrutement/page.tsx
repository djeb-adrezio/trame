import { dateCourte, dateHeure, fullName, nombre, pourcent } from "@trame/core";
import { and, application, asc, db, desc, eq, formation, ilike, learner, or, trainingSession } from "@trame/db";
import type { SQL } from "drizzle-orm";
import { Avatar, Badge, Empty, Kpi, StatusBadge, type Tone } from "@trame/ui";
import { CalendarClock, FileWarning, Inbox, KanbanSquare, List, Plus, Sparkles, UserPlus, Users, Zap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { modulePage } from "@/lib/app/ctx";
import { age, APPLICATION_STATUSES, CLOSED_STATUSES, PIPELINE_COLUMNS, SOURCE_LABELS, type ApplicationStatus } from "@/lib/app/recrutement";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { Dialog } from "../../_components/dialog";
import { PageHeader } from "../../_components/page-header";
import { SearchParamInput, SelectParam } from "../../_components/url-filters";
import { createApplication } from "./actions";
import { MoveMenu } from "./_components/move-menu";
import { TargetFields } from "./_components/target-fields";

export const metadata: Metadata = { title: "Recrutement" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

const TABS: { key: string; label: string; statuses: ApplicationStatus[] | null; tone?: Tone }[] = [
  { key: "", label: "Toutes", statuses: null },
  { key: "nouvelle", label: "Nouvelles", statuses: ["nouvelle"], tone: "roi" },
  { key: "a_completer", label: "À compléter", statuses: ["a_completer"], tone: "rouge" },
  { key: "test", label: "Test à passer", statuses: ["test"] },
  { key: "entretien", label: "Entretien", statuses: ["entretien"], tone: "mauve" },
  { key: "admise", label: "Admises", statuses: ["admise"], tone: "emeraude" },
  { key: "liste_attente", label: "Liste d'attente", statuses: ["liste_attente"] },
  { key: "cloturees", label: "Clôturées", statuses: CLOSED_STATUSES },
];

const MOVE_OPTIONS = (Object.keys(APPLICATION_STATUSES) as ApplicationStatus[]).map((k) => ({ value: k, label: APPLICATION_STATUSES[k].label }));

export default async function RecrutementPage({ searchParams }: { searchParams: SP }) {
  const ctx = await modulePage("recrutement");
  const sp = await searchParams;
  const q = one(sp.q).trim();
  const formationId = one(sp.formation);
  const sessionId = one(sp.session);
  const tab = TABS.find((t) => t.key === one(sp.statut)) ?? TABS[0]!;
  const view = one(sp.vue) === "liste" ? "liste" : "pipeline";
  const sortScore = one(sp.tri) === "adequation";
  const org = ctx.org.id;

  const where: SQL[] = [eq(application.organizationId, org)];
  if (formationId) where.push(eq(application.formationId, formationId));
  if (sessionId) where.push(eq(application.sessionId, sessionId));
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    where.push(or(ilike(learner.firstName, like), ilike(learner.lastName, like), ilike(learner.email, like), ilike(learner.city, like))!);
  }

  const [rows, formations, sessions] = await Promise.all([
    db.select({
      id: application.id, status: application.status, score: application.score, testScore: application.testScore,
      interviewAt: application.interviewAt, missing: application.missingDocuments, createdAt: application.createdAt,
      learnerId: learner.id, firstName: learner.firstName, lastName: learner.lastName, city: learner.city, birthDate: learner.birthDate,
      source: learner.source, filAlert: learner.filAlert, formationTitle: formation.title, sessionName: trainingSession.name,
    })
      .from(application)
      .innerJoin(learner, eq(learner.id, application.learnerId))
      .innerJoin(formation, eq(formation.id, application.formationId))
      .leftJoin(trainingSession, eq(trainingSession.id, application.sessionId))
      .where(and(...where))
      .orderBy(desc(application.createdAt)),
    db.select({ id: formation.id, title: formation.title }).from(formation).where(eq(formation.organizationId, org)).orderBy(asc(formation.title)),
    db.select({ id: trainingSession.id, name: trainingSession.name, formationId: trainingSession.formationId, startDate: trainingSession.startDate })
      .from(trainingSession).where(eq(trainingSession.organizationId, org)).orderBy(asc(trainingSession.startDate)),
  ]);

  const countOf = (sts: ApplicationStatus[] | null) => (sts ? rows.filter((r) => sts.includes(r.status as ApplicationStatus)).length : rows.length);
  let list = tab.statuses ? rows.filter((r) => tab.statuses!.includes(r.status as ApplicationStatus)) : rows;
  if (sortScore) list = [...list].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  // Indicateurs
  const now = Date.now();
  const active = rows.filter((r) => !["admise", ...CLOSED_STATUSES].includes(r.status)).length;
  const newWeek = rows.filter((r) => now - r.createdAt.getTime() < 7 * 86_400_000).length;
  const interviews = rows.filter((r) => r.interviewAt && r.interviewAt.getTime() >= now && r.interviewAt.getTime() < now + 7 * 86_400_000).length;
  const decided = rows.filter((r) => ["admise", "refusee", "desistement"].includes(r.status));
  const admitted = decided.filter((r) => r.status === "admise").length;
  const scored = rows.filter((r) => r.score != null);
  const avgScore = scored.length ? scored.reduce((a, r) => a + (r.score ?? 0), 0) / scored.length : null;
  const missingCount = rows.filter((r) => r.status === "a_completer" || (r.missing?.length ?? 0) > 0).length;

  const params = { q: q || undefined, formation: formationId || undefined, session: sessionId || undefined, statut: tab.key || undefined, vue: view === "liste" ? "liste" : undefined, tri: sortScore ? "adequation" : undefined };
  const hrefWith = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/app/recrutement?${s}` : "/app/recrutement";
  };

  return (
    <>
      <PageHeader
        title="Recrutement"
        subtitle="Étapes 2 à 4 du Fil : pré-inscription, candidature et admission."
        breadcrumb={[{ label: "Parcours" }, { label: "Recrutement" }]}
        actions={
          <Dialog title="Nouvelle candidature" description="La fiche apprenant est créée (ou retrouvée par son e-mail) et placée à l'étape Candidature du Fil." triggerClassName="btn btn-primary" trigger={<><Plus className="i i-sm" />Nouvelle candidature</>}>
            <ActionForm action={createApplication} className="col g12">
              <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                <div className="field"><label className="label" htmlFor="n-first">Prénom</label><input id="n-first" name="firstName" className="input" required autoComplete="off" /></div>
                <div className="field"><label className="label" htmlFor="n-last">Nom</label><input id="n-last" name="lastName" className="input" required autoComplete="off" /></div>
                <div className="field"><label className="label" htmlFor="n-email">E-mail</label><input id="n-email" name="email" type="email" className="input" required autoComplete="off" /></div>
                <div className="field"><label className="label" htmlFor="n-phone">Téléphone</label><input id="n-phone" name="phone" className="input" placeholder="0692 12 34 56" /></div>
                <div className="field"><label className="label" htmlFor="n-city">Commune</label><input id="n-city" name="city" className="input" placeholder="Saint-Denis" /></div>
                <div className="field"><label className="label" htmlFor="n-birth">Date de naissance</label><input id="n-birth" name="birthDate" type="date" className="input" /></div>
              </div>
              <div className="field"><label className="label" htmlFor="n-sit">Situation actuelle</label><input id="n-sit" name="situation" className="input" placeholder="Lycéen, demandeur d'emploi, salarié…" /></div>
              <div className="field">
                <label className="label" htmlFor="n-source">Origine</label>
                <select id="n-source" name="source" className="select" defaultValue="">
                  <option value="">Non renseignée</option>
                  {Object.entries(SOURCE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </div>
              <TargetFields formations={formations} sessions={sessions} />
              <div className="row g8" style={{ justifyContent: "flex-end" }}>
                <SubmitButton pendingLabel="Création…"><UserPlus className="i i-sm" />Créer la candidature</SubmitButton>
              </div>
            </ActionForm>
          </Dialog>
        }
      />

      <div className="grid cols-auto-s">
        <Kpi label="Candidatures actives" value={nombre(active)} icon={Users} foot={`${nombre(rows.length)} au total`} />
        <Kpi label="Reçues cette semaine" value={nombre(newWeek)} icon={Inbox} foot="7 derniers jours" />
        <Kpi label="Entretiens à venir" value={nombre(interviews)} icon={CalendarClock} foot="7 prochains jours" />
        <Kpi label="Dossiers incomplets" value={nombre(missingCount)} icon={FileWarning} tone={missingCount ? "rouge" : undefined} foot="pièces manquantes" />
        <Kpi label="Taux d'admission" value={decided.length ? pourcent(admitted / decided.length) : "—"} foot={`${nombre(admitted)} admis sur ${nombre(decided.length)} décisions`} />
        <Kpi label="Adéquation moyenne" value={avgScore != null ? `${Math.round(avgScore)}/100` : "—"} icon={Zap} tone="mauve" foot="score Boost indicatif" />
      </div>

      <nav className="tabs" aria-label="Statut des candidatures">
        {TABS.map((t) => {
          const n = countOf(t.statuses);
          return (
            <Link key={t.key} href={hrefWith({ statut: t.key || undefined })} className={`tab${t.key === tab.key ? " on" : ""}`} aria-current={t.key === tab.key ? "page" : undefined}>
              {t.label} <Badge tone={t.tone ?? "neutral"}>{n}</Badge>
            </Link>
          );
        })}
      </nav>

      <section className="card card-flush">
        <div className="row g8 wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
          <SearchParamInput placeholder="Rechercher un candidat" label="Rechercher une candidature" />
          <SelectParam param="formation" label="Formation" allLabel="Toutes formations" options={formations.map((f) => ({ value: f.id, label: f.title }))} />
          <SelectParam param="session" label="Session" allLabel="Toutes sessions" options={sessions.filter((s) => !formationId || s.formationId === formationId).map((s) => ({ value: s.id, label: s.name }))} />
          <div className="row g8" style={{ marginLeft: "auto" }}>
            <Link href={hrefWith({ tri: sortScore ? undefined : "adequation" })} className={`btn btn-sm ${sortScore ? "btn-mauve" : "btn-soft-mauve"}`} aria-pressed={sortScore}>
              <Sparkles className="i i-sm" />Trier par adéquation
            </Link>
            <div className="seg" role="group" aria-label="Affichage">
              <Link href={hrefWith({ vue: undefined })} className={view === "pipeline" ? "on" : undefined} style={segStyle(view === "pipeline")} aria-current={view === "pipeline"}><KanbanSquare className="i i-sm" />Pipeline</Link>
              <Link href={hrefWith({ vue: "liste" })} className={view === "liste" ? "on" : undefined} style={segStyle(view === "liste")} aria-current={view === "liste"}><List className="i i-sm" />Liste</Link>
            </div>
          </div>
        </div>

        {list.length === 0 ? (
          <div style={{ padding: 24 }}>
            <Empty icon={Inbox} title="Aucune candidature" >{q || formationId || sessionId || tab.key ? "Aucune candidature ne correspond à ces filtres." : "Les pré-inscriptions du catalogue public apparaîtront ici."}</Empty>
          </div>
        ) : view === "liste" ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Candidat</th><th>Formation</th><th>Origine</th><th>Statut</th><th className="r">Adéquation</th><th>Reçue</th><th><span className="sr-only" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Actions</span></th></tr></thead>
              <tbody>
                {list.map((r) => {
                  const name = fullName(r);
                  const a = age(r.birthDate);
                  return (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/app/recrutement/${r.id}`} className="row g10" style={{ color: "var(--text)" }}>
                          <Avatar name={name} />
                          <span className="col" style={{ lineHeight: 1.3 }}><span className="strong">{name}</span><span className="xs faint">{[a != null ? `${a} ans` : null, r.city].filter(Boolean).join(" · ") || "—"}</span></span>
                        </Link>
                      </td>
                      <td><span className="col" style={{ lineHeight: 1.3 }}><span>{r.formationTitle}</span>{r.sessionName ? <span className="xs faint">{r.sessionName}</span> : null}</span></td>
                      <td className="muted">{r.source ? SOURCE_LABELS[r.source] ?? r.source : "—"}</td>
                      <td><StatusBadge status={r.status} label={APPLICATION_STATUSES[r.status as ApplicationStatus]?.label} /></td>
                      <td className="r"><ScoreBar score={r.score} /></td>
                      <td className="muted num">{dateCourte(r.createdAt)}</td>
                      <td className="r"><MoveMenu id={r.id} current={r.status} name={name} options={MOVE_OPTIONS} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <Pipeline rows={list} statuses={tab.statuses} />
        )}
      </section>
    </>
  );
}

function segStyle(on: boolean): React.CSSProperties {
  return { display: "inline-flex", alignItems: "center", gap: 6, height: 28, padding: "0 11px", borderRadius: 7, fontSize: 12.5, fontWeight: 500, color: on ? "var(--text)" : "var(--text-3)", background: on ? "var(--bg)" : "transparent", boxShadow: on ? "var(--sh-1)" : undefined };
}

function ScoreBar({ score }: { score: number | null }) {
  if (score == null) return <span className="xs faint">À analyser</span>;
  return (
    <div className="row g8" style={{ justifyContent: "flex-end" }}>
      <div className="progress mauve" style={{ width: 64 }}><span style={{ width: `${score}%` }} /></div>
      <span className="num strong">{score}</span>
    </div>
  );
}

type Row = {
  id: string; status: string; score: number | null; testScore: number | null; interviewAt: Date | null; missing: string[]; createdAt: Date;
  learnerId: string; firstName: string; lastName: string; city: string | null; birthDate: string | null; source: string | null; filAlert: boolean;
  formationTitle: string; sessionName: string | null;
};

function Pipeline({ rows, statuses }: { rows: Row[]; statuses: ApplicationStatus[] | null }) {
  const cols: ApplicationStatus[] = statuses ?? PIPELINE_COLUMNS;
  const closed = statuses ? [] : rows.filter((r) => CLOSED_STATUSES.includes(r.status as ApplicationStatus));
  return (
    <div className="col g12" style={{ padding: 16 }}>
      <div style={{ display: "grid", gridAutoFlow: "column", gridAutoColumns: "minmax(250px, 1fr)", gap: 12, overflowX: "auto", paddingBottom: 4 }}>
        {cols.map((st) => {
          const items = rows.filter((r) => r.status === st);
          const meta = APPLICATION_STATUSES[st];
          return (
            <section key={st} className="col g8" aria-label={`${meta.label} : ${items.length}`} style={{ background: "var(--bg-2)", border: "1px solid var(--line-2)", borderRadius: 12, padding: 10, minHeight: 120, alignSelf: "start" }}>
              <div className="row between" style={{ padding: "2px 4px 4px" }}>
                <span className="row g8 small strong"><span className={`dot dot-${meta.tone === "neutral" || meta.tone === "outline" ? "mute" : meta.tone}`} />{meta.label}</span>
                <span className="badge">{items.length}</span>
              </div>
              {items.length === 0 ? <span className="xs faint" style={{ padding: "8px 4px" }}>Aucune candidature</span> : null}
              {items.slice(0, 40).map((r) => <AppCard key={r.id} r={r} />)}
              {items.length > 40 ? <span className="xs faint" style={{ padding: 4 }}>+ {items.length - 40} autres : utilisez la vue Liste ou les filtres.</span> : null}
            </section>
          );
        })}
      </div>
      {closed.length > 0 ? (
        <details className="card-sunk">
          <summary className="small strong" style={{ cursor: "pointer" }}>Refusées et désistements ({closed.length})</summary>
          <div className="grid cols-auto" style={{ marginTop: 12 }}>
            {closed.map((r) => <AppCard key={r.id} r={r} />)}
          </div>
        </details>
      ) : null}
    </div>
  );
}

function AppCard({ r }: { r: Row }) {
  const name = fullName(r);
  const a = age(r.birthDate);
  const soon = r.interviewAt && r.interviewAt.getTime() >= Date.now();
  return (
    <article className="card card-tight" style={{ gap: 8, padding: 12, borderColor: r.filAlert ? "var(--rouge-line)" : undefined }}>
      <div className="row g8" style={{ alignItems: "flex-start" }}>
        <Avatar name={name} />
        <Link href={`/app/recrutement/${r.id}`} className="col grow" style={{ minWidth: 0, lineHeight: 1.3, color: "var(--text)" }}>
          <span className="small strong truncate">{name}</span>
          <span className="xs faint truncate">{[a != null ? `${a} ans` : null, r.city].filter(Boolean).join(" · ") || "—"}</span>
        </Link>
        <MoveMenu id={r.id} current={r.status} name={name} options={MOVE_OPTIONS} />
      </div>
      <span className="xs muted truncate" title={r.sessionName ?? r.formationTitle}>{r.formationTitle}</span>
      <div className="row g8">
        {r.score != null ? (
          <>
            <div className="progress mauve" style={{ height: 4 }}><span style={{ width: `${r.score}%` }} /></div>
            <span className="xs num strong c-mauve">{r.score}</span>
          </>
        ) : <span className="xs faint row g4"><Zap className="i i-sm c-mauve" style={{ width: 12, height: 12 }} />À analyser</span>}
      </div>
      {(r.missing?.length ?? 0) > 0 || soon || r.testScore != null || r.filAlert ? (
        <div className="row g4 wrap">
          {(r.missing?.length ?? 0) > 0 ? <Badge tone="rouge">{r.missing.length} pièce{r.missing.length > 1 ? "s" : ""} manquante{r.missing.length > 1 ? "s" : ""}</Badge> : null}
          {soon ? <Badge tone="roi">Entretien {dateHeure(r.interviewAt)}</Badge> : null}
          {r.testScore != null ? <Badge tone="outline">Test {r.testScore}/20</Badge> : null}
          {r.filAlert && !(r.missing?.length) ? <Badge tone="rouge">Alerte</Badge> : null}
        </div>
      ) : null}
    </article>
  );
}
