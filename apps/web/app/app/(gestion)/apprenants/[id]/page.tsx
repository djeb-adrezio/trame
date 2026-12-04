import {
  CONTRACT_STATUSES, CONTRACT_TYPES, dateCourte, dateHeure, depuis, euros, FIL_NEXT_ACTION, filStep, FUNDINGS, fullName,
  nextFilStep, nombre, pourcent, type FilStepKey,
} from "@trame/core";
import {
  and, application, asc, attendance, company, contract, course, db, desc, document, eq, evaluation, examResult, examSession,
  filEvent, formation, grade, learner, livretEntry, message, trainingSession, tutor,
} from "@trame/db";
import { Alert, Avatar, Badge, Card, CardHeader, Empty, Fil, Progress, StatusBadge, cn } from "@trame/ui";
import {
  AlertTriangle, Accessibility, ArrowRight, Briefcase, Building2, CalendarCheck, Cake, FileText, GraduationCap, History,
  Mail, MapPin, MessageSquare, NotebookPen, Phone, ShieldCheck, UserRound,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { learnerOptions, SOURCES, splitNotes } from "@/lib/app/apprenants";
import { hasModule, staffPage } from "@/lib/app/ctx";
import { ActionButton } from "../../../_components/action-button";
import { InfoRow } from "../../../_components/info-row";
import { PageHeader } from "../../../_components/page-header";
import { advanceLearner, clearFilAlert } from "../actions";
import { EditIdentityDialog } from "../forms";
import { AlertDialog, AmenagementDialog, MessageComposer, MoveDialog, NoteForm, ParcoursDialog, WriteDialog } from "./dialogs";
import { KpiValue } from "@trame/ui/app-motion";

type Params = { id: string };
type SP = { onglet?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadLearner(orgId: string, id: string) {
  if (!UUID.test(id)) return null;
  const [row] = await db
    .select({ l: learner, formation: formation.title, session: trainingSession, company, tutor })
    .from(learner)
    .leftJoin(formation, and(eq(formation.id, learner.formationId), eq(formation.organizationId, orgId)))
    .leftJoin(trainingSession, and(eq(trainingSession.id, learner.sessionId), eq(trainingSession.organizationId, orgId)))
    .leftJoin(company, and(eq(company.id, learner.companyId), eq(company.organizationId, orgId)))
    .leftJoin(tutor, and(eq(tutor.id, learner.tutorId), eq(tutor.organizationId, orgId)))
    .where(and(eq(learner.id, id), eq(learner.organizationId, orgId)))
    .limit(1);
  return row ?? null;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const ctx = await staffPage();
  const { id } = await params;
  const row = await loadLearner(ctx.org.id, id);
  return { title: row ? fullName(row.l) : "Apprenant introuvable" };
}

const TABS = [
  { key: "vue", label: "Vue d'ensemble" },
  { key: "assiduite", label: "Assiduité" },
  { key: "notes", label: "Notes" },
  { key: "documents", label: "Documents" },
  { key: "echanges", label: "Échanges" },
  { key: "historique", label: "Historique" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

const ATT_LABEL: Record<string, string> = { present: "Présent", absent: "Absent", retard: "Retard", excuse: "Excusé" };
const DOC_STATUS: Record<string, string> = { genere: "Généré", a_signer: "À signer", signe: "Signé", archive: "Archivé" };
const APP_STATUS: Record<string, string> = { nouvelle: "Nouvelle", a_completer: "À compléter", test: "Test", entretien: "Entretien", admise: "Admise", refusee: "Refusée", liste_attente: "Liste d'attente", desistement: "Désistement" };
const JUSTIF: Record<string, string> = { en_attente: "En attente", acceptee: "Acceptée", refusee: "Refusée" };
const DECISION: Record<string, string> = { admis: "Admis", ajourne: "Ajourné", admis_partiel: "Admis partiellement", absent: "Absent" };

function age(birth: string | null): number | null {
  if (!birth) return null;
  const b = new Date(birth);
  const now = new Date();
  let a = now.getFullYear() - b.getFullYear();
  if (now.getMonth() < b.getMonth() || (now.getMonth() === b.getMonth() && now.getDate() < b.getDate())) a--;
  return a;
}
const fundingLabel = (f: string | null, short = false) => {
  if (!f) return null;
  const v = (FUNDINGS as Record<string, string>)[f] ?? f;
  return short ? v.split(" (")[0]!.split(" — ")[0]! : v;
};

export default async function FichePage({ params, searchParams }: { params: Promise<Params>; searchParams: Promise<SP> }) {
  const ctx = await staffPage();
  const { id } = await params;
  const sp = await searchParams;
  const org = ctx.org.id;
  const row = await loadLearner(org, id);
  if (!row) notFound();
  const { l } = row;
  const tab: TabKey = TABS.some((t) => t.key === sp.onglet) ? (sp.onglet as TabKey) : "vue";
  const thread = `learner:${l.id}`;

  const [options, events, apps, contracts, attRows, grades, docs, msgs, livret, exams] = await Promise.all([
    learnerOptions(org),
    db.select().from(filEvent).where(and(eq(filEvent.organizationId, org), eq(filEvent.learnerId, l.id))).orderBy(asc(filEvent.createdAt)),
    db.select({ a: application, formation: formation.title }).from(application).leftJoin(formation, eq(formation.id, application.formationId))
      .where(and(eq(application.organizationId, org), eq(application.learnerId, l.id))).orderBy(desc(application.createdAt)),
    db.select({ c: contract, company: company.name }).from(contract).leftJoin(company, eq(company.id, contract.companyId))
      .where(and(eq(contract.organizationId, org), eq(contract.learnerId, l.id))).orderBy(desc(contract.createdAt)),
    db.select({ a: attendance, title: course.title, module: course.module, startsAt: course.startsAt })
      .from(attendance).innerJoin(course, eq(course.id, attendance.courseId))
      .where(and(eq(attendance.organizationId, org), eq(attendance.learnerId, l.id))).orderBy(desc(course.startsAt)),
    db.select({ g: grade, e: evaluation }).from(grade).innerJoin(evaluation, eq(evaluation.id, grade.evaluationId))
      .where(and(eq(grade.organizationId, org), eq(grade.learnerId, l.id))).orderBy(desc(evaluation.date)),
    db.select().from(document).where(and(eq(document.organizationId, org), eq(document.learnerId, l.id))).orderBy(desc(document.createdAt)),
    db.select().from(message).where(and(eq(message.organizationId, org), eq(message.threadKey, thread))).orderBy(desc(message.createdAt)).limit(50),
    db.select().from(livretEntry).where(and(eq(livretEntry.organizationId, org), eq(livretEntry.learnerId, l.id))).orderBy(desc(livretEntry.createdAt)),
    db.select({ r: examResult, title: examSession.title, date: examSession.date }).from(examResult).innerJoin(examSession, eq(examSession.id, examResult.examSessionId))
      .where(and(eq(examResult.organizationId, org), eq(examResult.learnerId, l.id))).orderBy(desc(examSession.date)),
  ]);

  /* ---------- Le Fil : dates de passage ---------- */
  const step = l.filStep as FilStepKey;
  const filDates: Partial<Record<FilStepKey, string>> = {};
  for (const e of events) filDates[e.toStep as FilStepKey] = dateCourte(e.createdAt);
  const next = nextFilStep(step);

  /* ---------- Assiduité ---------- */
  const attTotal = attRows.length;
  const attOk = attRows.filter((r) => r.a.status === "present" || r.a.status === "retard").length;
  const attRate = attTotal ? attOk / attTotal : null;
  const lates = attRows.filter((r) => r.a.status === "retard").length;
  const unjustified = attRows.filter((r) => r.a.status === "absent" && r.a.justificationStatus !== "acceptee").length;
  const excused = attRows.filter((r) => r.a.status === "excuse" || (r.a.status === "absent" && r.a.justificationStatus === "acceptee")).length;
  const pending = attRows.filter((r) => r.a.justificationStatus === "en_attente").length;
  const months = new Map<string, { ok: number; n: number; label: string }>();
  for (const r of [...attRows].reverse()) {
    const d = new Date(r.startsAt.getTime() + 4 * 3600_000);
    const k = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
    const m = months.get(k) ?? { ok: 0, n: 0, label: new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "Indian/Reunion" }).format(r.startsAt) };
    m.n++;
    if (r.a.status === "present" || r.a.status === "retard") m.ok++;
    months.set(k, m);
  }
  const monthBars = [...months.values()].slice(-6);

  /* ---------- Notes ---------- */
  const scored = grades.filter((g) => g.g.score != null && !g.g.absent);
  const on20 = (g: (typeof grades)[number]) => (Number(g.g.score) / (g.e.outOf || 20)) * 20;
  const coefOf = (g: (typeof grades)[number]) => Number(g.e.coefficient || 1);
  const coefSum = scored.reduce((a, g) => a + coefOf(g), 0);
  const average = coefSum ? scored.reduce((a, g) => a + on20(g) * coefOf(g), 0) / coefSum : null;
  const blocks = new Map<string, { sum: number; coef: number }>();
  for (const g of scored) {
    const k = g.e.block ?? "Hors bloc";
    const b = blocks.get(k) ?? { sum: 0, coef: 0 };
    b.sum += on20(g) * coefOf(g);
    b.coef += coefOf(g);
    blocks.set(k, b);
  }
  const blockAvgs = [...blocks.entries()].map(([k, b]) => ({ block: k, avg: b.sum / b.coef })).sort((a, b) => a.block.localeCompare(b.block, "fr"));
  const fmt20 = (n: number | null) => (n == null ? "—" : nombre(n, 1));

  /* ---------- Divers ---------- */
  const lastContract = contracts[0];
  const notes = splitNotes(l.notes);
  const referentHandicap = ctx.tenant.referents?.handicap ?? null;
  const ageY = age(l.birthDate);
  const tabHref = (k: TabKey) => (k === "vue" ? `/app/apprenants/${l.id}` : `/app/apprenants/${l.id}?onglet=${k}`);
  const contractsOn = hasModule(ctx, "contrats");
  const trialDays = lastContract?.c.trialEndDate ? Math.ceil((new Date(lastContract.c.trialEndDate).getTime() - Date.now()) / 86_400_000) : null;

  const history = [
    ...events.map((e) => ({
      at: e.createdAt, icon: "fil" as const,
      title: e.fromStep ? `${filStep(e.fromStep as FilStepKey).label} → ${filStep(e.toStep as FilStepKey).label}` : `Entrée sur le Fil : ${filStep(e.toStep as FilStepKey).label}`,
      sub: [e.note, e.actorLabel].filter(Boolean).join(" · "),
    })),
    ...apps.map(({ a, formation: f }) => ({
      at: a.createdAt, icon: "app" as const, title: `Candidature — ${f ?? "formation"}`,
      sub: `${APP_STATUS[a.status] ?? a.status}${a.score != null ? ` · score Boost ${a.score}/100` : ""}${a.testScore != null ? ` · test ${a.testScore}/100` : ""}`,
    })),
    ...contracts.map(({ c, company: co }) => ({
      at: c.createdAt, icon: "contrat" as const, title: `${CONTRACT_TYPES[c.type as keyof typeof CONTRACT_TYPES] ?? "Contrat"}${co ? ` — ${co}` : ""}`,
      sub: CONTRACT_STATUSES[c.status as keyof typeof CONTRACT_STATUSES] ?? c.status,
    })),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const contactLine = [ageY != null ? `${ageY} ans` : null, row.formation, row.session?.name].filter(Boolean).join(" · ");

  return (
    <>
      <PageHeader
        title={fullName(l)}
        breadcrumb={[
          { label: "Apprenants", href: "/app/apprenants" },
          ...(row.formation && l.formationId ? [{ label: row.formation, href: `/app/apprenants?formation=${l.formationId}` }] : []),
          { label: fullName(l) },
        ]}
      />

      {/* En-tête de fiche */}
      <section className="card" style={{ gap: 22 }}>
        <div className="row g16 wrap" style={{ alignItems: "flex-start" }}>
          <Avatar name={fullName(l)} size="xl" ink />
          <div className="col g6 grow" style={{ minWidth: 260 }}>
            <div className="row g10 wrap">
              <Badge tone={l.filAlert ? "rouge" : step === "certification" ? "emeraude" : "mauve"} dot>{filStep(step).label}</Badge>
              {l.funding ? <Badge tone="outline">{fundingLabel(l.funding, true)}</Badge> : null}
              {l.disability ? <Badge tone="outline">RQTH</Badge> : null}
              {!l.userId ? <Badge tone="outline">Sans compte</Badge> : null}
            </div>
            {contactLine ? <span className="muted">{contactLine}</span> : null}
            <div className="row g16 wrap small muted">
              <a className="row g6" href={`mailto:${l.email}`}><Mail className="i i-sm" />{l.email}</a>
              {l.phone ? <a className="row g6" href={`tel:${l.phone.replace(/\s/g, "")}`}><Phone className="i i-sm" />{l.phone}</a> : null}
              {l.city ? <span className="row g6"><MapPin className="i i-sm" />{l.city}</span> : null}
            </div>
          </div>
          <div className="row g8 wrap">
            <WriteDialog l={l} />
            <MoveDialog l={l} />
            {next ? (
              <ActionButton action={advanceLearner.bind(null, l.id)} className="btn btn-primary" confirm={`Faire passer ${fullName(l)} à l'étape « ${filStep(next).label} » ?`}>
                Passer à « {filStep(next).label} »<ArrowRight className="i i-sm" />
              </ActionButton>
            ) : null}
          </div>
        </div>
        <Fil current={step} alert={l.filAlert} dates={filDates} />
        {l.filAlert ? (
          <Alert tone="rouge" icon={AlertTriangle} title="Parcours en alerte"
            action={<div className="row g8 wrap"><AlertDialog l={l} /><ActionButton action={clearFilAlert.bind(null, l.id)} className="btn btn-sm">Lever l'alerte</ActionButton></div>}>
            {l.filAlertReason ?? "Motif non précisé."}
          </Alert>
        ) : (
          <div className="row between wrap g8">
            <span className="small muted row g6"><ArrowRight className="i i-sm" />Prochaine action : <span className="strong" style={{ color: "var(--text)" }}>{FIL_NEXT_ACTION[step]}</span></span>
            <AlertDialog l={l} />
          </div>
        )}
      </section>

      <nav className="tabs" aria-label="Sections de la fiche">
        {TABS.map((t) => (
          <Link key={t.key} href={tabHref(t.key)} className={cn("tab", tab === t.key && "on")} aria-current={tab === t.key ? "page" : undefined} scroll={false}>
            {t.label}
            {t.key === "documents" && docs.length ? <span className="badge">{docs.length}</span> : null}
            {t.key === "echanges" && msgs.length ? <span className="badge">{msgs.length}</span> : null}
          </Link>
        ))}
      </nav>

      {tab === "vue" ? (
        <div className="grid cols-auto-l">
          <Card>
            <CardHeader title="Identité" icon={UserRound} actions={<EditIdentityDialog l={l} />} />
            <dl className="col g8 small" style={{ margin: 0 }}>
              <Row k="Date de naissance" v={l.birthDate ? `${dateCourte(l.birthDate)}${ageY != null ? ` (${ageY} ans)` : ""}` : null} icon={<Cake className="i i-sm faint" />} />
              <Row k="Adresse" v={[l.address, l.city].filter(Boolean).join(", ") || null} />
              <Row k="Situation" v={l.situation} />
              <Row k="Origine du contact" v={l.source ? SOURCES[l.source] ?? l.source : null} />
              <Row k="Fiche créée le" v={dateCourte(l.createdAt)} />
              <Row k="Compte trame" v={l.userId ? "Activé (portail apprenant)" : "Non activé"} />
            </dl>
          </Card>

          <Card>
            <CardHeader title="Formation & entreprise" icon={Building2} actions={<ParcoursDialog l={l} options={options} />} />
            <dl className="col g8 small" style={{ margin: 0 }}>
              <InfoRow k="Formation">{row.formation && l.formationId ? (hasModule(ctx, "catalogue") ? <Link href={`/app/catalogue/${l.formationId}`}>{row.formation}</Link> : row.formation) : null}</InfoRow>
              <InfoRow k={ctx.tenant.type === "of" ? "Session" : "Promotion"}>{row.session ? <Link href={`/app/promotions/${row.session.id}`}>{row.session.name}</Link> : null}</InfoRow>
              {row.session ? <Row k="Dates" v={`${dateCourte(row.session.startDate)} → ${dateCourte(row.session.endDate)}`} /> : null}
              <Row k="Financement" v={fundingLabel(l.funding)} />
            </dl>
            {row.company ? (
              <Link href={`/app/entreprises/${row.company.id}`} className="card-sunk row g10" style={{ color: "var(--text)" }}>
                <Avatar name={row.company.name} square />
                <div className="col grow" style={{ lineHeight: 1.3, minWidth: 0 }}>
                  <span className="small strong truncate">{row.company.name}</span>
                  <span className="xs faint truncate">{[row.company.sector, row.company.city, row.company.opco].filter(Boolean).join(" · ")}</span>
                </div>
              </Link>
            ) : (
              <div className="card-sunk small muted row g8 wrap">
                <Building2 className="i i-sm" />Aucune entreprise d'accueil.
                {(step === "entreprise" || step === "admission") && ctx.tenant.type !== "of" ? <Link href={l.formationId ? `/app/offres?formation=${l.formationId}` : "/app/offres"} className="strong">Voir les offres d'alternance</Link> : null}
              </div>
            )}
            {row.tutor ? (
              <div className="card-sunk row g10">
                <Avatar name={fullName(row.tutor)} />
                <div className="col grow" style={{ lineHeight: 1.3, minWidth: 0 }}>
                  <Link href={`/app/tuteurs?entreprise=${row.tutor.companyId}`} className="small strong" style={{ color: "var(--text)" }}>{fullName(row.tutor)}</Link>
                  <span className="xs faint truncate">{row.tutor.jobTitle ?? "Maître d'apprentissage"}{row.tutor.email ? ` · ${row.tutor.email}` : ""}</span>
                </div>
                {row.tutor.phone ? <a className="btn btn-icon btn-sm" href={`tel:${row.tutor.phone.replace(/\s/g, "")}`} aria-label={`Appeler ${fullName(row.tutor)}`}><Phone className="i i-sm" /></a> : null}
              </div>
            ) : row.company ? <span className="xs faint">Aucun maître d'apprentissage désigné.</span> : null}
          </Card>

          <Card>
            <CardHeader
              title={lastContract ? CONTRACT_TYPES[lastContract.c.type as keyof typeof CONTRACT_TYPES] ?? "Contrat" : "Contrat"}
              icon={Briefcase}
              actions={lastContract ? <StatusBadge status={lastContract.c.status} label={CONTRACT_STATUSES[lastContract.c.status as keyof typeof CONTRACT_STATUSES]} /> : null}
            />
            {lastContract ? (
              <>
                <dl className="col g8 small" style={{ margin: 0 }}>
                  <Row k="Période" v={lastContract.c.startDate ? `${dateCourte(lastContract.c.startDate)} → ${dateCourte(lastContract.c.endDate)}` : null} />
                  <Row k="Employeur" v={lastContract.company} />
                  <Row k="Financeur" v={lastContract.c.funder} />
                  <Row k="Prise en charge (NPEC)" v={lastContract.c.npecCents ? `${euros(lastContract.c.npecCents)} / an` : null} />
                  <Row k="Dépôt" v={lastContract.c.depositedAt ? `le ${dateCourte(lastContract.c.depositedAt)}${lastContract.c.depositRef ? ` · réf. ${lastContract.c.depositRef}` : ""}` : "Non déposé"} />
                  {lastContract.c.trialEndDate ? <Row k="Fin de période d'essai" v={dateCourte(lastContract.c.trialEndDate)} /> : null}
                </dl>
                {trialDays != null && trialDays >= 0 && trialDays <= 15 ? (
                  <Alert tone="rouge" icon={AlertTriangle}>Fin de la période d'essai dans {trialDays} jour{trialDays > 1 ? "s" : ""} : planifiez l'entretien de suivi.</Alert>
                ) : null}
                {contractsOn ? <Link href={`/app/contrats/${lastContract.c.id}`} className="btn btn-sm" style={{ alignSelf: "flex-start" }}>Ouvrir le contrat</Link> : null}
              </>
            ) : (
              <>
                <p className="small muted">Aucun contrat ni convention pour ce parcours.</p>
                {contractsOn ? <Link href={`/app/contrats?nouveau=${l.id}`} className="btn btn-sm btn-primary" style={{ alignSelf: "flex-start" }}>Établir le contrat</Link> : null}
              </>
            )}
          </Card>

          <Card>
            <CardHeader title="Assiduité" icon={CalendarCheck} actions={<Link href={tabHref("assiduite")} className="small" scroll={false}>Détail</Link>} />
            {attTotal ? (
              <>
                <div className="row g16">
                  <div className="kpi">
                    <span className={cn("kpi-value", attRate != null && attRate < 0.9 && "c-rouge")}><KpiValue value={attRate == null ? "—" : pourcent(attRate, 1)} /></span>
                    <span className="kpi-foot">sur {nombre(attTotal)} séance{attTotal > 1 ? "s" : ""}</span>
                  </div>
                  <div className="col g2 small grow">
                    <span><span className={cn("strong", unjustified > 0 && "c-rouge")}>{unjustified}</span> absence{unjustified > 1 ? "s" : ""} non justifiée{unjustified > 1 ? "s" : ""}</span>
                    <span><span className="strong">{excused}</span> absence{excused > 1 ? "s" : ""} justifiée{excused > 1 ? "s" : ""}</span>
                    <span><span className="strong">{lates}</span> retard{lates > 1 ? "s" : ""}</span>
                    {pending ? <span className="c-roi">{pending} justificatif{pending > 1 ? "s" : ""} à valider</span> : null}
                  </div>
                </div>
                {monthBars.length > 1 ? (
                  <>
                    <div className="bars" style={{ height: 64 }} role="img" aria-label="Assiduité mensuelle">
                      {monthBars.map((m, i) => (
                        <i key={i} title={`${m.label} : ${pourcent(m.ok / m.n)}`} style={{ height: `${Math.max(6, Math.round((m.ok / m.n) * 100))}%`, background: m.ok / m.n < 0.9 ? "var(--rouge)" : undefined }} />
                      ))}
                    </div>
                    <div className="axis">{monthBars.map((m, i) => <span key={i}>{m.label}</span>)}</div>
                  </>
                ) : null}
              </>
            ) : <p className="small muted">Aucune séance émargée pour le moment.</p>}
          </Card>

          <Card>
            <CardHeader title="Résultats par bloc" icon={GraduationCap} actions={average != null ? <Badge tone={average < 10 ? "rouge" : "ink"}>{fmt20(average)} / 20</Badge> : null} />
            {blockAvgs.length ? (
              <div className="col g10">
                {blockAvgs.map((b) => (
                  <div key={b.block} className="col g4">
                    <div className="row between small"><span>{b.block}</span><span className={cn("strong num", b.avg < 10 && "c-rouge")}>{fmt20(b.avg)}</span></div>
                    <Progress value={(b.avg / 20) * 100} tone={b.avg < 10 ? "rouge" : undefined} />
                  </div>
                ))}
              </div>
            ) : <p className="small muted">Aucune note saisie pour le moment.</p>}
            {exams[0] ? (
              <div className="row between small">
                <span className="muted">{exams[0].title} · {dateCourte(exams[0].date)}</span>
                {exams[0].r.decision ? <StatusBadge status={exams[0].r.decision} label={DECISION[exams[0].r.decision] ?? exams[0].r.decision} /> : <span className="faint">En attente</span>}
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader title="Suivi en entreprise" icon={NotebookPen} />
            {livret.length ? (
              <div className="list">
                {livret.slice(0, 4).map((e) => (
                  <div key={e.id} className="list-item">
                    <span className={cn("ic-box", e.tutorSignedAt ? "ic-soft-emeraude" : "ic-soft-roi")} style={{ width: 28, height: 28 }}><NotebookPen className="i i-sm" /></span>
                    <div className="col grow" style={{ lineHeight: 1.3, minWidth: 0 }}>
                      <span className="small strong">Livret — {e.period}</span>
                      <span className="xs faint truncate">{e.tutorComment ?? e.activities ?? "Activités à renseigner"}</span>
                    </div>
                    {e.tutorSignedAt ? <Badge tone="emeraude">Signé</Badge> : <Badge tone="roi">Signature attendue</Badge>}
                  </div>
                ))}
              </div>
            ) : <p className="small muted">Aucune entrée dans le livret d'apprentissage.</p>}
          </Card>

          <Card>
            <CardHeader title="Accompagnement handicap" icon={Accessibility} actions={<Badge tone="outline">Confidentiel</Badge>} />
            <dl className="col g8 small" style={{ margin: 0 }}>
              <Row k="Situation déclarée" v={l.disability ? "Oui" : "Non"} />
              <Row k="Référent·e handicap" v={referentHandicap} />
            </dl>
            {notes.amenagements.length ? (
              <ul className="col g6 small" style={{ margin: 0, paddingLeft: 18 }}>{notes.amenagements.map((a, i) => <li key={i}>{a}</li>)}</ul>
            ) : <p className="small muted">{l.disability ? "Aucun aménagement enregistré." : "Aucun besoin d'aménagement signalé."}</p>}
            <div className="row between wrap g8"><span className="xs faint">Visible par l'équipe du centre uniquement.</span><AmenagementDialog learnerId={l.id} /></div>
          </Card>

          <Card>
            <CardHeader title="Documents récents" icon={FileText} actions={docs.length ? <Link href={tabHref("documents")} className="small" scroll={false}>Tous</Link> : null} />
            {docs.length ? <div className="list">{docs.slice(0, 5).map((d) => <DocRow key={d.id} d={d} />)}</div> : <p className="small muted">Aucun document pour ce parcours.</p>}
          </Card>

          <Card>
            <CardHeader title="Derniers échanges" icon={MessageSquare} actions={<Link href={`/app/messagerie?fil=${encodeURIComponent(thread)}`} className="small">Messagerie</Link>} />
            {msgs.length ? <div className="col g12">{msgs.slice(0, 3).map((m) => <MessageRow key={m.id} m={m} me={ctx.user.id} />)}</div> : <p className="small muted">Aucun échange pour le moment.</p>}
            <Link href={tabHref("echanges")} className="btn btn-sm" style={{ alignSelf: "flex-start" }} scroll={false}>Répondre</Link>
          </Card>

          <Card style={{ gridColumn: "1 / -1" }}>
            <CardHeader title="Notes internes" icon={NotebookPen} subtitle="Visibles par l'équipe du centre uniquement" />
            <NoteForm learnerId={l.id} />
            {notes.internal.length ? (
              <div className="list">{notes.internal.slice(0, 10).map((n, i) => <div key={i} className="list-item small" style={{ alignItems: "flex-start" }}>{n}</div>)}</div>
            ) : null}
          </Card>
        </div>
      ) : null}

      {tab === "assiduite" ? (
        <Card flush>
          <div className="p20">
            <CardHeader title="Émargements" icon={CalendarCheck}
              subtitle={attRate == null ? "Aucune séance" : `${pourcent(attRate, 1)} de présence · ${unjustified} absence${unjustified > 1 ? "s" : ""} non justifiée${unjustified > 1 ? "s" : ""}`} />
          </div>
          {attRows.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th scope="col">Séance</th><th scope="col">Date</th><th scope="col">Statut</th><th scope="col">Mode</th><th scope="col">Justificatif</th></tr></thead>
                <tbody>
                  {attRows.map((r) => (
                    <tr key={r.a.id}>
                      <td><span className="col" style={{ lineHeight: 1.3 }}><span className="small strong">{r.title}</span>{r.module ? <span className="xs faint">{r.module}</span> : null}</span></td>
                      <td className="small">{dateHeure(r.startsAt)}</td>
                      <td><StatusBadge status={r.a.status} label={ATT_LABEL[r.a.status] ?? r.a.status} /></td>
                      <td className="small muted">{r.a.method === "qr" ? "QR code" : r.a.method === "signature" ? "Signature" : r.a.method === "manuel" ? "Saisie manuelle" : "—"}</td>
                      <td className="small">
                        {r.a.justification ? (
                          <span className="row g6"><span className="truncate" style={{ maxWidth: 220 }}>{r.a.justification}</span>{r.a.justificationStatus ? <StatusBadge status={r.a.justificationStatus} label={JUSTIF[r.a.justificationStatus] ?? r.a.justificationStatus} /> : null}</span>
                        ) : <span className="faint">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <Empty icon={CalendarCheck} title="Aucun émargement">Les présences apparaîtront après les premières séances.</Empty>}
        </Card>
      ) : null}

      {tab === "notes" ? (
        <Card flush>
          <div className="p20"><CardHeader title="Évaluations" icon={GraduationCap} subtitle={average != null ? `Moyenne générale pondérée : ${fmt20(average)} / 20` : "Aucune note"} /></div>
          {grades.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th scope="col">Évaluation</th><th scope="col">Bloc</th><th scope="col">Date</th><th scope="col" className="r">Coef.</th><th scope="col" className="r">Note</th><th scope="col">Commentaire</th></tr></thead>
                <tbody>
                  {grades.map(({ g, e }) => {
                    const v = g.score != null ? Number(g.score) : null;
                    const low = v != null && (v / (e.outOf || 20)) * 20 < 10;
                    return (
                      <tr key={g.id}>
                        <td className="small strong">{e.title}</td>
                        <td className="small">{e.block ?? "—"}</td>
                        <td className="small">{dateCourte(e.date)}</td>
                        <td className="r small num">{nombre(Number(e.coefficient), 1)}</td>
                        <td className={cn("r small num strong", low && "c-rouge")}>{g.absent ? <Badge tone="rouge">Absent</Badge> : v == null ? "—" : `${nombre(v, 1)} / ${e.outOf}`}</td>
                        <td className="small muted truncate" style={{ maxWidth: 260 }}>{g.comment ?? ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : <Empty icon={GraduationCap} title="Aucune note">Les évaluations saisies par les formateurs apparaîtront ici.</Empty>}
        </Card>
      ) : null}

      {tab === "documents" ? (
        <Card>
          <CardHeader title="Documents" icon={FileText} subtitle={`${docs.length} document${docs.length > 1 ? "s" : ""}`} actions={<Link href="/app/documents" className="btn btn-sm">Générer un document</Link>} />
          {docs.length ? <div className="list">{docs.map((d) => <DocRow key={d.id} d={d} />)}</div> : <Empty icon={FileText} title="Aucun document">Conventions, convocations, attestations et CERFA apparaîtront ici.</Empty>}
        </Card>
      ) : null}

      {tab === "echanges" ? (
        <div className="split-2-1">
          <Card>
            <CardHeader title="Échanges" icon={MessageSquare} actions={<Link href={`/app/messagerie?fil=${encodeURIComponent(thread)}`} className="small">Ouvrir dans la messagerie</Link>} />
            {msgs.length ? <div className="col g16">{msgs.map((m) => <MessageRow key={m.id} m={m} me={ctx.user.id} full />)}</div> : <Empty icon={MessageSquare} title="Aucun échange">Écrivez le premier message à {l.firstName}.</Empty>}
          </Card>
          <Card>
            <CardHeader title="Nouveau message" icon={Mail} />
            <MessageComposer l={l} />
          </Card>
        </div>
      ) : null}

      {tab === "historique" ? (
        <Card>
          <CardHeader title="Historique du parcours" icon={History} subtitle="Passages d'étape, candidatures et contrats (preuves Qualiopi)" />
          {history.length ? (
            <ol className="col" style={{ margin: 0, padding: 0, listStyle: "none" }}>
              {history.map((h, i) => (
                <li key={i} className="list-item" style={{ alignItems: "flex-start" }}>
                  <span className={cn("ic-box", h.icon === "fil" ? "ic-soft-mauve" : h.icon === "contrat" ? "ic-soft-roi" : "ic-soft")} style={{ width: 28, height: 28 }}>
                    {h.icon === "fil" ? <ArrowRight className="i i-sm" /> : h.icon === "contrat" ? <Briefcase className="i i-sm" /> : <ShieldCheck className="i i-sm" />}
                  </span>
                  <div className="col grow" style={{ lineHeight: 1.35, minWidth: 0 }}>
                    <span className="small strong">{h.title}</span>
                    {h.sub ? <span className="xs muted">{h.sub}</span> : null}
                  </div>
                  <span className="xs faint" title={dateHeure(h.at)}>{dateCourte(h.at)}</span>
                </li>
              ))}
            </ol>
          ) : <Empty icon={History} title="Aucun historique">Les passages d'étape seront tracés ici.</Empty>}
        </Card>
      ) : null}
    </>
  );
}

function Row({ k, v, icon }: { k: string; v: string | null | undefined; icon?: ReactNode }) {
  return (
    <div className="row between g12">
      <dt className="muted row g6">{icon}{k}</dt>
      <dd className="strong" style={{ margin: 0, textAlign: "right" }}>{v || <span className="faint" style={{ fontWeight: 400 }}>—</span>}</dd>
    </div>
  );
}

function DocRow({ d }: { d: typeof document.$inferSelect }) {
  const tone = d.status === "signe" ? "emeraude" : d.status === "a_signer" ? "roi" : d.status === "archive" ? "outline" : "neutral";
  return (
    <div className="list-item" style={{ padding: "9px 0" }}>
      <FileText className="i faint" />
      <span className="col grow" style={{ minWidth: 0, lineHeight: 1.3 }}>
        {d.url ? <a className="small truncate" href={d.url} target="_blank" rel="noreferrer">{d.title}</a> : <span className="small truncate">{d.title}</span>}
        <span className="xs faint">{dateCourte(d.createdAt)}</span>
      </span>
      <Badge tone={tone}>{DOC_STATUS[d.status] ?? d.status}</Badge>
    </div>
  );
}

function MessageRow({ m, me, full }: { m: typeof message.$inferSelect; me: string; full?: boolean }) {
  const mine = m.fromUserId === me;
  return (
    <div className="row g10" style={{ alignItems: "flex-start" }}>
      <Avatar name={m.fromName} ink={mine} />
      <div className="col g2" style={{ minWidth: 0 }}>
        <span className="small"><span className="strong">{mine ? "Vous" : m.fromName}</span> <span className="faint xs">· {m.channel === "email" ? "e-mail" : m.channel === "sms" ? "SMS" : "messagerie"} · {depuis(m.createdAt)}</span></span>
        {m.subject && full ? <span className="xs strong">{m.subject}</span> : null}
        <span className="small muted" style={full ? { whiteSpace: "pre-wrap" } : undefined}>{full ? m.body : m.body.length > 180 ? `${m.body.slice(0, 180)}…` : m.body}</span>
      </div>
    </div>
  );
}
