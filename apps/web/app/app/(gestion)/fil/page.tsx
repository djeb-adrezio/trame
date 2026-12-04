import { depuis, FIL_NEXT_ACTION, FIL_STEPS, fullName, nombre, pourcent, type FilStepKey } from "@trame/core";
import { and, company, count, db, desc, eq, filEvent, formation, gte, ilike, inArray, learner, lte, max, or, sql, trainingSession } from "@trame/db";
import { AlertTriangle, Download, Filter, GitMerge, List, TrendingUp } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { learnerOptions } from "@/lib/app/apprenants";
import { staffPage } from "@/lib/app/ctx";
import { isFilStep } from "@/lib/app/fil";
import { TrameSteps } from "../../_components/nav-context";
import { PageHeader } from "../../_components/page-header";
import { SearchParamInput, SelectParam } from "../../_components/url-filters";
import { NewLearnerDialog } from "../apprenants/forms";
import { FilBoard, type FilCard, type FilColumn } from "./board";

export const metadata: Metadata = { title: "Le Fil" };

const PER_COLUMN = 12;
const HINTS: Record<FilStepKey, string> = Object.fromEntries(FIL_STEPS.map((s) => [s.key, s.description])) as Record<FilStepKey, string>;

type SP = { q?: string; formation?: string; session?: string; alerte?: string; etape?: string };

export default async function FilPage({ searchParams }: { searchParams: Promise<SP> }) {
  const ctx = await staffPage();
  const sp = await searchParams;
  const org = ctx.org.id;
  const q = sp.q?.trim().slice(0, 80);
  const highlight = sp.etape && isFilStep(sp.etape) ? sp.etape : null;

  const conds = [eq(learner.organizationId, org)];
  if (sp.formation) conds.push(eq(learner.formationId, sp.formation));
  if (sp.session) conds.push(eq(learner.sessionId, sp.session));
  if (sp.alerte === "1") conds.push(eq(learner.filAlert, true));
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    conds.push(or(ilike(learner.firstName, like), ilike(learner.lastName, like), ilike(learner.email, like), ilike(formation.title, like), ilike(company.name, like))!);
  }
  const where = and(...conds);

  const ranked = db
    .select({
      id: learner.id,
      rn: sql<number>`row_number() over (partition by ${learner.filStep} order by ${learner.filAlert} desc, ${learner.updatedAt} desc)`.as("rn"),
    })
    .from(learner)
    .leftJoin(formation, eq(formation.id, learner.formationId))
    .leftJoin(company, eq(company.id, learner.companyId))
    .where(where)
    .as("ranked");

  const ninety = new Date(Date.now() - 90 * 86_400_000);
  const [options, counts, rows, [pre90], [adm90]] = await Promise.all([
    learnerOptions(org),
    db.select({ step: learner.filStep, n: count(), alerts: sql<number>`count(*) filter (where ${learner.filAlert})`.mapWith(Number) })
      .from(learner).leftJoin(formation, eq(formation.id, learner.formationId)).leftJoin(company, eq(company.id, learner.companyId))
      .where(where).groupBy(learner.filStep),
    db.select({
      id: learner.id, firstName: learner.firstName, lastName: learner.lastName, step: learner.filStep, alert: learner.filAlert,
      alertReason: learner.filAlertReason, funding: learner.funding, updatedAt: learner.updatedAt,
      formation: formation.title, company: company.name, session: trainingSession.name,
    })
      .from(learner)
      .innerJoin(ranked, eq(ranked.id, learner.id))
      .leftJoin(formation, eq(formation.id, learner.formationId))
      .leftJoin(company, eq(company.id, learner.companyId))
      .leftJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
      .where(lte(ranked.rn, PER_COLUMN))
      .orderBy(desc(learner.filAlert), desc(learner.updatedAt)),
    db.select({ n: sql<number>`count(distinct ${filEvent.learnerId})`.mapWith(Number) }).from(filEvent)
      .where(and(eq(filEvent.organizationId, org), eq(filEvent.toStep, "preinscription"), gte(filEvent.createdAt, ninety))),
    db.select({ n: sql<number>`count(distinct ${filEvent.learnerId})`.mapWith(Number) }).from(filEvent)
      .where(and(eq(filEvent.organizationId, org), eq(filEvent.toStep, "admission"), gte(filEvent.createdAt, ninety))),
  ]);

  // Date d'entrée dans l'étape actuelle (dernier fil_event vers cette étape).
  const ids = rows.map((r) => r.id);
  const entered = ids.length
    ? await db.select({ learnerId: filEvent.learnerId, toStep: filEvent.toStep, at: max(filEvent.createdAt) })
        .from(filEvent).where(and(eq(filEvent.organizationId, org), inArray(filEvent.learnerId, ids))).groupBy(filEvent.learnerId, filEvent.toStep)
    : [];
  const enteredAt = new Map(entered.map((e) => [`${e.learnerId}:${e.toStep}`, e.at]));

  const countBy = new Map(counts.map((c) => [c.step, c]));
  const columns: FilColumn[] = FIL_STEPS.map((s) => ({
    key: s.key,
    label: s.label,
    total: countBy.get(s.key)?.n ?? 0,
    alerts: countBy.get(s.key)?.alerts ?? 0,
    hint: HINTS[s.key],
    cards: rows.filter((r) => r.step === s.key).map<FilCard>((r) => {
      const since = enteredAt.get(`${r.id}:${r.step}`) ?? r.updatedAt;
      return {
        id: r.id, name: fullName(r), formation: r.formation, session: r.session, company: r.company, funding: r.funding,
        alert: r.alert, alertReason: r.alertReason, since: depuis(since).replace("il y a ", "depuis "), next: FIL_NEXT_ACTION[s.key], step: s.key,
      };
    }),
  }));

  const total = columns.reduce((a, c) => a + c.total, 0);
  const alerts = columns.reduce((a, c) => a + c.alerts, 0);
  const bottleneck = [...columns].filter((c) => !["formation", "certification", "decouverte"].includes(c.key)).sort((a, b) => b.alerts - a.alerts || b.total - a.total)[0];
  const conv = pre90?.n ? (adm90?.n ?? 0) / pre90.n : null;

  const moreParams = (step: string) => {
    const p = new URLSearchParams({ etape: step });
    if (sp.formation) p.set("formation", sp.formation);
    if (sp.session) p.set("session", sp.session);
    if (sp.alerte === "1") p.set("alerte", "1");
    if (q) p.set("q", q);
    return `/app/apprenants?${p.toString()}`;
  };
  const moreHref = Object.fromEntries(FIL_STEPS.map((s) => [s.key, moreParams(s.key)]));
  const sessionOptions = options.sessions.filter((s) => !sp.formation || s.formationId === sp.formation);
  const alertHref = (() => { const p = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string" && v) as [string, string][]); if (sp.alerte === "1") p.delete("alerte"); else p.set("alerte", "1"); const s = p.toString(); return s ? `/app/fil?${s}` : "/app/fil"; })();

  return (
    <>
      <PageHeader
        title="Le Fil"
        breadcrumb={[{ label: "Pilotage", href: "/app" }, { label: "Le Fil" }]}
        subtitle={`${nombre(total)} parcours, du catalogue au diplôme. Glissez une carte d'une colonne à l'autre (ou utilisez le menu « Déplacer vers… ») : chaque passage est tracé comme preuve Qualiopi.`}
        actions={
          <>
            <div className="seg" role="tablist" aria-label="Affichage">
              <button type="button" className="on" role="tab" aria-selected="true">Colonnes</button>
              <Link href="/app/apprenants" role="tab" aria-selected="false" className="row g4" style={{ height: 28, padding: "0 11px", borderRadius: 7, color: "var(--text-3)", fontSize: 12.5, fontWeight: 500 }}><List className="i i-sm" />Liste</Link>
            </div>
            <a className="btn" href="/app/apprenants/export"><Download className="i i-sm" />Exporter</a>
            <NewLearnerDialog options={options} />
          </>
        }
      />

      <div className="row g8 wrap">
        <SearchParamInput placeholder="Nom, formation, entreprise…" label="Rechercher dans Le Fil" />
        <SelectParam param="formation" label="Formation" allLabel="Toutes les formations" options={options.formations.map((f) => ({ value: f.id, label: f.title }))} style={{ maxWidth: 260 }} />
        <SelectParam param="session" label="Session" allLabel="Toutes les sessions" options={sessionOptions.map((s) => ({ value: s.id, label: s.name }))} style={{ maxWidth: 280 }} />
        <Link href={alertHref} className={sp.alerte === "1" ? "chip on" : "chip"} aria-pressed={sp.alerte === "1"}><span className="dot dot-rouge" />En alerte{alerts ? ` (${alerts})` : ""}</Link>
        {(sp.q || sp.formation || sp.session || sp.alerte) ? <Link href="/app/fil" className="btn btn-ghost btn-sm"><Filter className="i i-sm" />Réinitialiser</Link> : null}
      </div>

      <TrameSteps />

      {total === 0 ? (
        <div className="empty">
          <span className="ic-box ic-soft"><GitMerge className="i" /></span>
          <span className="h3" style={{ color: "var(--text)" }}>Aucun parcours ne correspond</span>
          <span className="small">Modifiez les filtres ou ajoutez une personne pour démarrer son Fil.</span>
        </div>
      ) : (
        <FilBoard columns={columns} highlight={highlight} moreHref={moreHref} />
      )}

      <div className="grid cols-auto" style={{ gap: 16 }}>
        {bottleneck ? (
          <Link href={`/app/fil?etape=${bottleneck.key}`} className="card card-tight row g12" style={{ flexDirection: "row", alignItems: "center", color: "var(--text)" }}>
            <span className="ic-box ic-soft-mauve"><GitMerge className="i" /></span>
            <div className="col g2 grow"><span className="small strong">Goulot d'étranglement : « {bottleneck.label} »</span><span className="xs muted">{nombre(bottleneck.total)} personne{bottleneck.total > 1 ? "s" : ""} à cette étape{bottleneck.alerts ? `, dont ${bottleneck.alerts} en alerte` : ""}. {FIL_NEXT_ACTION[bottleneck.key]}.</span></div>
          </Link>
        ) : null}
        <div className="card card-tight row g12" style={{ flexDirection: "row", alignItems: "center" }}>
          <span className="ic-box ic-soft"><TrendingUp className="i" /></span>
          <div className="col g2 grow"><span className="small strong">Pré-inscription → admission : {conv === null ? "—" : pourcent(Math.min(1, conv))}</span><span className="xs muted">Sur les 90 derniers jours ({nombre(pre90?.n ?? 0)} pré-inscriptions, {nombre(adm90?.n ?? 0)} admissions).</span></div>
        </div>
        <Link href="/app/fil?alerte=1" className="card card-tight row g12" style={{ flexDirection: "row", alignItems: "center", color: "var(--text)" }}>
          <span className="ic-box ic-soft-rouge"><AlertTriangle className="i" /></span>
          <div className="col g2 grow"><span className="small strong">{nombre(alerts)} parcours en alerte</span><span className="xs muted">Pièces manquantes, absences, entreprise introuvable : à traiter en priorité.</span></div>
        </Link>
      </div>
    </>
  );
}
