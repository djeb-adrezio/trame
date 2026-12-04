import { PageHeader } from "@/app/app/_components/page-header";
import { ATT_LABEL, attendanceSince, defaultEmployerMessage, JUSTIF_LABEL, learnerAttendance, METHOD_LABEL, totals } from "@/lib/pedago/attendance";
import { learnersOfSessions, param, sessionOptions } from "@/lib/pedago/data";
import { coursesBetween } from "@/lib/pedago/planning";
import { addDaysYmd, atReunion, fmtYmd, heureFr, isYmd, todayYmd, ymdOf } from "@/lib/pedago/time";
import { requireOrg } from "@/lib/session";
import { fullName, nombre, pourcent } from "@trame/core";
import { and, attendance, company, course, db, desc, eq, gte, inArray, learner, trainingSession, tutor } from "@trame/db";
import { Avatar, Badge, buttonClass, Card, cn, Empty, Kpi, Progress, StatusBadge } from "@trame/ui";
import { AlertTriangle, CalendarDays, Check, ChevronLeft, ChevronRight, ClipboardCheck, Download, FileText, Lock, Percent, RotateCcw, Unlock, UserCheck, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton, FormModal } from "../_ui/forms";
import { closeSheet, markAllPresent, reopenSheet, reviewJustification, saveJustification } from "./actions";
import { EmployerNotifyButton, QrProjector, StatusPicker } from "./emargement-client";

export const metadata: Metadata = { title: "Émargement & assiduité" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const VUES = ["jour", "absences", "assiduite"] as const;

/** Absences (et absences excusées) récentes de l'espace, avec l'employeur à prévenir. */
async function recentAbsences(orgId: string, since: Date, limit = 300) {
  return db
    .select({
      id: attendance.id, status: attendance.status, justification: attendance.justification, justificationUrl: attendance.justificationUrl,
      justificationStatus: attendance.justificationStatus, employerNotifiedAt: attendance.employerNotifiedAt,
      learnerId: learner.id, firstName: learner.firstName, lastName: learner.lastName,
      companyName: company.name, companyEmail: company.email, contact: company.contactName, tutorEmail: tutor.email, tutorFirst: tutor.firstName, tutorLast: tutor.lastName,
      sessionId: trainingSession.id, sessionName: trainingSession.name, courseId: course.id, courseTitle: course.title, startsAt: course.startsAt, endsAt: course.endsAt,
    })
    .from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .innerJoin(learner, eq(learner.id, attendance.learnerId))
    .innerJoin(trainingSession, eq(trainingSession.id, course.sessionId))
    .leftJoin(company, eq(company.id, learner.companyId))
    .leftJoin(tutor, eq(tutor.id, learner.tutorId))
    .where(and(eq(attendance.organizationId, orgId), inArray(attendance.status, ["absent", "excuse"]), gte(course.startsAt, since)))
    .orderBy(desc(course.startsAt))
    .limit(limit);
}
type Absence = Awaited<ReturnType<typeof recentAbsences>>[number];

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const slotLabel = (a: { startsAt: Date; endsAt: Date; courseTitle: string }) =>
  `${fmtYmd(ymdOf(a.startsAt), { weekday: "short", day: "numeric", month: "short" })}, ${heureFr(a.startsAt)}–${heureFr(a.endsAt)} · ${a.courseTitle}`;

export default async function EmargementPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireOrg("staff");
  const sp = await searchParams;
  const vue = (VUES as readonly string[]).includes(param(sp, "vue") ?? "") ? (param(sp, "vue") as (typeof VUES)[number]) : "jour";
  const today = todayYmd();
  const day = isYmd(param(sp, "jour")) ? param(sp, "jour")! : today;
  const since30 = atReunion(addDaysYmd(today, -30));

  const [stats, absences, [pendingJ]] = await Promise.all([
    attendanceSince(ctx.org.id, since30),
    recentAbsences(ctx.org.id, atReunion(addDaysYmd(today, -60))),
    db.select({ n: attendance.id }).from(attendance).where(and(eq(attendance.organizationId, ctx.org.id), eq(attendance.justificationStatus, "en_attente"))).limit(1),
  ]);
  const unjustified = absences.filter((a) => a.status === "absent" && a.justificationStatus !== "en_attente" && a.justificationStatus !== "acceptee");
  const toValidate = absences.filter((a) => a.justificationStatus === "en_attente");

  const hrefBase = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ vue: vue === "jour" ? undefined : vue, jour: day === today ? undefined : day, ...patch })) if (v) p.set(k, v);
    const q = p.toString();
    return `/app/emargement${q ? `?${q}` : ""}`;
  };

  return (
    <div className="col g20">
      <PageHeader
        title="Émargement & assiduité"
        breadcrumb={[{ label: "Pédagogie" }, { label: "Émargement" }]}
        subtitle={capitalize(fmtYmd(day, { weekday: "long", day: "numeric", month: "long", year: "numeric" }))}
        actions={
          <>
            <nav className="seg" aria-label="Vue">
              {([["jour", "Feuilles du jour"], ["absences", "Absences"], ["assiduite", "Assiduité"]] as const).map(([k, l]) => (
                <Link key={k} href={hrefBase({ vue: k === "jour" ? undefined : k, cours: undefined })} aria-current={vue === k ? "page" : undefined}
                  style={{ height: 28, padding: "0 11px", borderRadius: 7, display: "inline-flex", alignItems: "center", fontSize: 12.5, fontWeight: 500, color: vue === k ? "var(--text)" : "var(--text-3)", background: vue === k ? "var(--bg)" : "transparent", boxShadow: vue === k ? "var(--sh-1)" : "none" }}>
                  {l}{k === "absences" && toValidate.length ? <span className="badge badge-rouge" style={{ marginLeft: 6, height: 18 }}>{toValidate.length}</span> : null}
                </Link>
              ))}
            </nav>
            <ExportMenu sessions={(await sessionOptions(ctx.org.id)).filter((s) => s.status === "en_cours")} month={day.slice(0, 7)} />
          </>
        }
      />

      <div className="grid cols-auto-s">
        <Kpi label="Assiduité (30 jours)" icon={Percent} value={stats.all.rate === null ? "—" : pourcent(stats.all.rate)} foot={`${nombre(stats.all.total)} demi-journées émargées`} tone={stats.all.rate !== null && stats.all.rate < 0.85 ? "rouge" : "emeraude"} />
        <Kpi label="Absences à justifier" icon={AlertTriangle} value={nombre(unjustified.length)} foot="sur les 60 derniers jours" tone={unjustified.length ? "rouge" : undefined} />
        <Kpi label="Justificatifs à valider" icon={FileText} value={nombre(toValidate.length)} foot={pendingJ ? "en attente de décision" : "rien en attente"} />
        <Kpi label="Employeurs à prévenir" icon={UserCheck} value={nombre(new Set(unjustified.filter((a) => !a.employerNotifiedAt).map((a) => a.learnerId)).size)} foot="apprentis avec absences non signalées" />
      </div>

      {vue === "jour" ? <DayView orgId={ctx.org.id} orgName={ctx.org.name} sender={ctx.user.name} day={day} today={today} selected={param(sp, "cours")} hrefBase={hrefBase} unjustified={unjustified} toValidate={toValidate} /> : null}
      {vue === "absences" ? <AbsencesView absences={absences} filtre={param(sp, "filtre") ?? "a_justifier"} hrefBase={hrefBase} orgName={ctx.org.name} sender={ctx.user.name} /> : null}
      {vue === "assiduite" ? <AssiduiteView orgId={ctx.org.id} since={since30} bySession={stats.bySession} /> : null}
    </div>
  );
}

/* ---------- Export ---------- */

function ExportMenu({ sessions, month }: { sessions: { id: string; name: string }[]; month: string }) {
  return (
    <details className="relative">
      <summary className={buttonClass("default", "md")} style={{ listStyle: "none" }}><Download className="i i-sm" />Exporter pour l&apos;OPCO</summary>
      <div className="card" style={{ position: "absolute", right: 0, top: 42, zIndex: 20, width: 340, boxShadow: "var(--sh-2)", gap: 10 }}>
        <span className="small strong">Relevé mensuel d&apos;assiduité (PDF)</span>
        <form method="get" action="/app/emargement/releve" target="_blank" className="col g10">
          <label className="col g6"><span className="label">Session</span>
            <select name="session" className="select" required defaultValue="">
              <option value="" disabled>Choisir…</option>
              {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="col g6"><span className="label">Mois</span><input type="month" name="mois" className="input" defaultValue={month} required /></label>
          <button type="submit" className="btn btn-primary btn-sm"><Download className="i i-sm" />Générer le relevé</button>
        </form>
        <span className="xs faint">Heures planifiées, réalisées et absences par apprenant, calculées depuis les feuilles d&apos;émargement.</span>
      </div>
    </details>
  );
}

/* ---------- Feuilles du jour ---------- */

async function DayView({ orgId, orgName, sender, day, today, selected, hrefBase, unjustified, toValidate }: {
  orgId: string; orgName: string; sender: string; day: string; today: string; selected?: string;
  hrefBase: (p: Record<string, string | undefined>) => string; unjustified: Absence[]; toValidate: Absence[];
}) {
  const courses = await coursesBetween(orgId, atReunion(day), atReunion(addDaysYmd(day, 1)));
  const sessionIds = [...new Set(courses.map((c) => c.sessionId))];
  const [learners, rows] = await Promise.all([
    learnersOfSessions(orgId, sessionIds, ["formation", "examen"]),
    courses.length ? db.select().from(attendance).where(and(eq(attendance.organizationId, orgId), inArray(attendance.courseId, courses.map((c) => c.id)))) : Promise.resolve([]),
  ]);
  const now = Date.now();
  const current = courses.find((c) => c.id === selected)
    ?? courses.find((c) => c.status !== "annulee" && c.startsAt.getTime() - 15 * 60_000 <= now && c.endsAt.getTime() >= now)
    ?? courses.find((c) => c.status !== "annulee" && c.endsAt.getTime() >= now)
    ?? courses[0];

  const nav = (
    <div className="row g4">
      <Link className={buttonClass("default", "sm", "btn-icon")} href={hrefBase({ jour: addDaysYmd(day, -1), cours: undefined })} aria-label="Jour précédent"><ChevronLeft className="i i-sm" /></Link>
      <Link className={buttonClass("default", "sm")} href={hrefBase({ jour: undefined, cours: undefined })}>Aujourd&apos;hui</Link>
      <Link className={buttonClass("default", "sm", "btn-icon")} href={hrefBase({ jour: addDaysYmd(day, 1), cours: undefined })} aria-label="Jour suivant"><ChevronRight className="i i-sm" /></Link>
    </div>
  );

  const groupedUnjustified = [...unjustified.filter((a) => !a.employerNotifiedAt).reduce((m, a) => m.set(a.learnerId, [...(m.get(a.learnerId) ?? []), a]), new Map<string, Absence[]>()).values()]
    .sort((a, b) => b.length - a.length).slice(0, 4);

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
      <section className="card card-flush" style={{ flex: "1 1 280px" }} aria-labelledby="feuilles-t">
        <div className="row between" style={{ padding: "10px 12px 10px 16px", borderBottom: "1px solid var(--line)" }}>
          <h2 id="feuilles-t" className="h3">Feuilles {day === today ? "du jour" : "du " + fmtYmd(day, { day: "numeric", month: "short" })}</h2>
          {nav}
        </div>
        {courses.length === 0 ? (
          <div style={{ padding: 16 }}>
            <Empty icon={ClipboardCheck} title="Aucune feuille à signer ce jour" action={<Link href="/app/planning" className="btn btn-sm">Voir le planning</Link>}>
              Les feuilles d&apos;émargement apparaissent ici pour chaque cours planifié.
            </Empty>
          </div>
        ) : (
          <div className="list list-pad">
            {courses.map((c) => {
              const expected = learners.filter((l) => l.sessionId === c.sessionId).length;
              const signed = rows.filter((r) => r.courseId === c.id && (r.status === "present" || r.status === "retard")).length;
              const done = rows.filter((r) => r.courseId === c.id).length;
              const state = c.status === "annulee" ? ["Annulé", "outline"] : c.status === "terminee" ? ["Clôturée", "emeraude"]
                : now >= c.startsAt.getTime() && now <= c.endsAt.getTime() ? ["En cours", "roi"]
                : now < c.startsAt.getTime() ? [`à ${heureFr(c.startsAt)}`, "neutral"] : ["À clôturer", "rouge"];
              const sel = current?.id === c.id;
              return (
                <Link key={c.id} href={hrefBase({ cours: c.id })} className="list-item" aria-current={sel ? "true" : undefined}
                  style={{ background: sel ? "var(--mauve-tint)" : undefined, alignItems: "flex-start", color: "var(--text)" }}>
                  <div className="col g4 grow" style={{ minWidth: 0 }}>
                    <span className="small strong truncate" style={{ textDecoration: c.status === "annulee" ? "line-through" : undefined }}>{c.sessionName}</span>
                    <span className="xs faint truncate">{c.title}</span>
                    <span className="xs faint">{heureFr(c.startsAt)} – {heureFr(c.endsAt)} · {c.mode === "distanciel" ? "À distance" : c.roomName ?? "Sans salle"}</span>
                    <Progress value={expected ? (signed / expected) * 100 : 0} tone={state[1] === "rouge" ? "rouge" : state[1] === "emeraude" ? "emeraude" : undefined} />
                  </div>
                  <div className="col g4" style={{ alignItems: "flex-end" }}>
                    <Badge tone={state[1] as "neutral"}>{state[0]}</Badge>
                    <span className="xs faint num">{signed}/{expected}{done > signed ? ` · ${done - signed} abs.` : ""}</span>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      {current ? <Sheet orgId={orgId} c={current} learners={learners.filter((l) => l.sessionId === current.sessionId)} rows={rows.filter((r) => r.courseId === current.id)} /> : null}

      <aside className="col g16" style={{ flex: "1 1 320px", minWidth: 0 }}>
        <section className="card" style={{ gap: 12 }} aria-labelledby="abs-t">
          <div className="card-h"><h2 id="abs-t" className="h3">Absences à traiter</h2><Badge tone={toValidate.length + groupedUnjustified.length ? "rouge" : "emeraude"}>{toValidate.length + groupedUnjustified.length}</Badge></div>
          {toValidate.slice(0, 3).map((a) => (
            <div key={a.id} className="card-sunk col g6">
              <div className="row between g8"><span className="small strong truncate">{fullName(a)}</span><Badge tone="roi">Justificatif à valider</Badge></div>
              <span className="xs muted">{slotLabel(a)}</span>
              <span className="xs" style={{ color: "var(--text-2)" }}>{a.justification ? `« ${a.justification} »` : "Motif non renseigné"}{a.justificationUrl ? <> · <a href={a.justificationUrl} target="_blank" rel="noreferrer">pièce jointe</a></> : null}</span>
              <div className="row g6 wrap">
                <ActionButton action={reviewJustification.bind(null, a.id, "acceptee")} variant="emeraude" icon={<Check className="i i-sm" />}>Accepter</ActionButton>
                <ActionButton action={reviewJustification.bind(null, a.id, "refusee")} variant="danger-ghost" icon={<X className="i i-sm" />}>Refuser</ActionButton>
              </div>
            </div>
          ))}
          {groupedUnjustified.map((list) => {
            const a = list[0]!;
            const to = a.tutorEmail ?? a.companyEmail ?? "";
            const contact = a.tutorFirst ? `${a.tutorFirst} ${a.tutorLast}` : a.contact;
            return (
              <div key={a.learnerId} className="card-sunk col g6">
                <div className="row between g8"><span className="small strong truncate">{fullName(a)} · {a.sessionName}</span><Badge tone={list.length >= 3 ? "rouge" : "roi"}>{list.length >= 3 ? "Seuil dépassé" : "Non justifiée"}</Badge></div>
                <span className="xs muted">{list.length} demi-journée{list.length > 1 ? "s" : ""} sans justificatif · {a.companyName ?? "sans entreprise"}</span>
                <div className="row g6 wrap">
                  {a.companyName ? (
                    <EmployerNotifyButton learnerId={a.learnerId} learnerName={fullName(a)} to={to} absences={list.map((x) => ({ id: x.id, label: slotLabel(x) }))}
                      subject={`Absences de ${fullName(a)} au centre de formation`}
                      body={defaultEmployerMessage({ contact, learner: fullName(a), slots: list.map(slotLabel), center: orgName, sender })} />
                  ) : null}
                  <Link className="btn btn-sm btn-ghost" href={`/app/emargement?vue=absences`}>Justifier</Link>
                </div>
              </div>
            );
          })}
          {toValidate.length + groupedUnjustified.length === 0 ? <p className="small muted">Aucune absence en attente de traitement.</p> : null}
        </section>
      </aside>
    </div>
  );
}

async function Sheet({ orgId, c, learners, rows }: {
  orgId: string;
  c: Awaited<ReturnType<typeof coursesBetween>>[number];
  learners: Awaited<ReturnType<typeof learnersOfSessions>>;
  rows: Array<typeof attendance.$inferSelect>;
}) {
  // Personnes émargées mais plus inscrites à la session (changement de groupe…).
  const extraIds = rows.map((r) => r.learnerId).filter((id) => !learners.some((l) => l.id === id));
  const extra = extraIds.length ? await db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName }).from(learner).where(and(eq(learner.organizationId, orgId), inArray(learner.id, extraIds))) : [];
  const people = [...learners.map((l) => ({ id: l.id, name: l.name, companyName: l.companyName })), ...extra.map((l) => ({ id: l.id, name: fullName(l), companyName: null as string | null }))];
  const byLearner = new Map(rows.map((r) => [r.learnerId, r]));
  const t = totals(rows);
  const cancelled = c.status === "annulee";
  const closed = c.status === "terminee";
  const missing = people.length - rows.length;
  const subtitle = `${fmtYmd(ymdOf(c.startsAt), { weekday: "long", day: "numeric", month: "short" })} · ${heureFr(c.startsAt)} – ${heureFr(c.endsAt)} · ${c.mode === "distanciel" ? "à distance" : [c.siteName, c.roomName].filter(Boolean).join(", ") || "sans salle"} · ${c.trainerName ?? "formateur à définir"}`;
  const fmtTime = (d: Date | null) => (d ? new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", hour: "2-digit", minute: "2-digit" }).format(d) : "—");

  return (
    <section className="card" style={{ flex: "999 1 620px", gap: 16 }} aria-labelledby="sheet-t">
      <div className="card-h">
        <div className="col g2" style={{ minWidth: 0 }}>
          <h2 id="sheet-t" className="h2">{c.sessionName} — {c.title}</h2>
          <span className="small muted">{subtitle}</span>
        </div>
        <div className="row g8 wrap">
          {!cancelled && !closed ? <QrProjector courseId={c.id} title={`${c.sessionName} — ${c.title}`} subtitle={subtitle} expected={people.length} /> : null}
          <a className={buttonClass("default", "sm")} href={`/app/emargement/feuille/${c.id}`} target="_blank" rel="noreferrer"><Download className="i i-sm" />PDF</a>
          {!cancelled && !closed ? (
            <ActionButton action={closeSheet.bind(null, c.id)} variant="primary" icon={<Lock className="i i-sm" />}
              confirm={{ title: "Clôturer la feuille ?", body: missing > 0 ? `${missing} apprenant${missing > 1 ? "s" : ""} sans émargement ${missing > 1 ? "seront comptés absents" : "sera compté absent"}. Vous pourrez rouvrir la feuille si besoin.` : "Tous les apprenants ont émargé. La feuille passe au statut « clôturée ».", label: "Clôturer" }}>
              Clôturer la feuille
            </ActionButton>
          ) : closed ? <ActionButton action={reopenSheet.bind(null, c.id)} icon={<Unlock className="i i-sm" />}>Rouvrir</ActionButton> : null}
        </div>
      </div>

      {cancelled ? <div className="alert alert-roi small">Ce cours est annulé : aucun émargement n&apos;est attendu.</div> : null}

      <div className="row g16 wrap small">
        <span><span className="strong num">{t.present}</span> <span className="muted">présents</span></span>
        <span><span className="strong num">{t.retard}</span> <span className="muted">retards</span></span>
        <span><span className={cn("strong num", t.absent ? "c-rouge" : undefined)}>{t.absent}</span> <span className="muted">absents</span></span>
        <span><span className="strong num">{t.excuse}</span> <span className="muted">excusés</span></span>
        <span><span className="strong num">{missing}</span> <span className="muted">sans émargement</span></span>
        {!cancelled && !closed && missing > 0 ? <span className="grow" /> : null}
        {!cancelled && !closed && missing > 0 ? <ActionButton action={markAllPresent.bind(null, c.id)} variant="ghost" icon={<Check className="i i-sm" />}>Marquer les autres présents</ActionButton> : null}
      </div>

      {people.length === 0 ? (
        <Empty icon={ClipboardCheck} title="Aucun apprenant inscrit dans cette session">Les apprenants à l&apos;étape « Formation » de la session apparaissent ici.</Empty>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Apprenant</th><th>Statut</th><th>Arrivée</th><th>Mode</th><th>Justificatif</th></tr></thead>
            <tbody>
              {people.map((p) => {
                const r = byLearner.get(p.id);
                return (
                  <tr key={p.id}>
                    <td><div className="row g10"><Avatar name={p.name} /><div className="col" style={{ lineHeight: 1.3 }}><span className="strong">{p.name}</span>{p.companyName ? <span className="xs faint">{p.companyName}</span> : null}</div></div></td>
                    <td><StatusPicker courseId={c.id} learnerId={p.id} learnerName={p.name} current={r?.status ?? null} disabled={cancelled} /></td>
                    <td className="mono">{fmtTime(r?.signedAt ?? null)}</td>
                    <td className="muted small">{r?.method ? METHOD_LABEL[r.method] ?? r.method : "—"}{r?.syncedFromOffline ? " · hors ligne" : ""}</td>
                    <td>
                      {r && (r.status === "absent" || r.status === "excuse") ? (
                        r.justificationStatus ? <StatusBadge status={r.justificationStatus === "refusee" ? "refusee_j" : r.justificationStatus} label={JUSTIF_LABEL[r.justificationStatus]} />
                          : <JustifyButton attendanceId={r.id} name={p.name} />
                      ) : <span className="faint small">—</span>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="card-sunk row between wrap g8">
        <span className="small"><span className="strong">Signature du formateur</span> <span className="muted">· apposée à la clôture de la feuille (horodatée dans le PDF)</span></span>
        {closed ? <Badge tone="emeraude" dot>Feuille clôturée</Badge> : <Badge tone="outline">En attente de clôture</Badge>}
      </div>
    </section>
  );
}

function JustifyButton({ attendanceId, name, label = "Justifier" }: { attendanceId: string; name: string; label?: string }) {
  return (
    <FormModal label={label} size="sm" title={`Justifier l'absence de ${name}`} description="Le motif et la pièce sont conservés avec l'émargement." action={saveJustification} submitLabel="Enregistrer">
      <input type="hidden" name="attendanceId" value={attendanceId} />
      <label className="col g6"><span className="label">Motif</span>
        <select name="justification" className="select" defaultValue="Arrêt maladie" required>
          {["Arrêt maladie", "Rendez-vous médical", "Convocation administrative", "Problème de transport", "Raison familiale", "Présent en entreprise (accord de l'employeur)", "Autre motif"].map((m) => <option key={m}>{m}</option>)}
        </select>
      </label>
      <label className="col g6"><span className="label">Lien vers le justificatif</span><input name="justificationUrl" type="url" className="input" placeholder="https://…" /><span className="hint">Facultatif · document déposé par l&apos;apprenant ou scanné</span></label>
      <fieldset className="col g6" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Décision</legend>
        <label className="check small"><input type="radio" name="decision" value="acceptee" defaultChecked /> Accepter : l&apos;absence devient excusée</label>
        <label className="check small"><input type="radio" name="decision" value="en_attente" /> À valider plus tard</label>
      </fieldset>
    </FormModal>
  );
}

/* ---------- Absences ---------- */

function AbsencesView({ absences, filtre, hrefBase, orgName, sender }: { absences: Absence[]; filtre: string; hrefBase: (p: Record<string, string | undefined>) => string; orgName: string; sender: string }) {
  const filters = [
    ["a_justifier", "À justifier", (a: Absence) => a.status === "absent" && !["en_attente", "acceptee"].includes(a.justificationStatus ?? "")],
    ["a_valider", "Justificatifs à valider", (a: Absence) => a.justificationStatus === "en_attente"],
    ["excusees", "Excusées", (a: Absence) => a.status === "excuse"],
    ["toutes", "Toutes", () => true],
  ] as const;
  const current = filters.find((f) => f[0] === filtre) ?? filters[0];
  const list = absences.filter(current[2]);
  const byLearner = absences.reduce((m, a) => m.set(a.learnerId, [...(m.get(a.learnerId) ?? []), a]), new Map<string, Absence[]>());
  return (
    <section className="card card-flush" aria-labelledby="absv-t">
      <div className="row between wrap g10" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
        <div className="col g2"><h2 id="absv-t" className="h3">Absences des 60 derniers jours</h2><span className="xs faint">Justificatifs, décisions et information des employeurs</span></div>
        <nav className="row g6 wrap" aria-label="Filtrer les absences">
          {filters.map(([k, l, fn]) => (
            <Link key={k} href={hrefBase({ filtre: k === "a_justifier" ? undefined : k })} className={cn("chip", current[0] === k && "on")} aria-current={current[0] === k ? "page" : undefined}>
              {l} <span className="num" style={{ opacity: 0.7 }}>{absences.filter(fn).length}</span>
            </Link>
          ))}
        </nav>
      </div>
      {list.length === 0 ? (
        <div style={{ padding: 16 }}><Empty icon={Check} title="Rien à traiter">Aucune absence dans cette catégorie.</Empty></div>
      ) : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Apprenant</th><th>Cours</th><th>Statut</th><th>Justificatif</th><th>Employeur</th><th className="r">Actions</th></tr></thead>
            <tbody>
              {list.slice(0, 150).map((a) => {
                const mine = (byLearner.get(a.learnerId) ?? []).filter((x) => x.status === "absent" && !x.employerNotifiedAt && x.justificationStatus !== "acceptee");
                const contact = a.tutorFirst ? `${a.tutorFirst} ${a.tutorLast}` : a.contact;
                return (
                  <tr key={a.id}>
                    <td><div className="col" style={{ lineHeight: 1.3 }}><span className="strong">{fullName(a)}</span><span className="xs faint">{a.sessionName}</span></div></td>
                    <td className="small"><div className="col" style={{ lineHeight: 1.3 }}><span>{fmtYmd(ymdOf(a.startsAt), { weekday: "short", day: "numeric", month: "short" })} · {heureFr(a.startsAt)}–{heureFr(a.endsAt)}</span><span className="xs faint truncate" style={{ maxWidth: 220 }}>{a.courseTitle}</span></div></td>
                    <td><StatusBadge status={a.status} label={ATT_LABEL[a.status]} /></td>
                    <td className="small" style={{ whiteSpace: "normal", minWidth: 180 }}>
                      {a.justification ? <span>{a.justification}{a.justificationUrl ? <> · <a href={a.justificationUrl} target="_blank" rel="noreferrer">pièce</a></> : null}</span> : <span className="faint">—</span>}
                      {a.justificationStatus ? <div><StatusBadge status={a.justificationStatus === "refusee" ? "refusee_j" : a.justificationStatus} label={JUSTIF_LABEL[a.justificationStatus]} /></div> : null}
                    </td>
                    <td className="small">{a.employerNotifiedAt ? <span className="c-emeraude">Prévenu le {fmtYmd(ymdOf(a.employerNotifiedAt), { day: "2-digit", month: "2-digit" })}</span> : a.companyName ? <span className="muted">{a.companyName}</span> : <span className="faint">Sans entreprise</span>}</td>
                    <td className="r">
                      <div className="row g6" style={{ justifyContent: "flex-end" }}>
                        {a.justificationStatus === "en_attente" ? (
                          <>
                            <ActionButton action={reviewJustification.bind(null, a.id, "acceptee")} variant="emeraude" icon={<Check className="i i-sm" />}>Accepter</ActionButton>
                            <ActionButton action={reviewJustification.bind(null, a.id, "refusee")} variant="danger-ghost" icon={<X className="i i-sm" />}>Refuser</ActionButton>
                          </>
                        ) : a.status === "absent" ? <JustifyButton attendanceId={a.id} name={fullName(a)} /> : (
                          <ActionButton action={reviewJustification.bind(null, a.id, "refusee")} variant="ghost" icon={<RotateCcw className="i i-sm" />} title="Annuler l'excuse">Annuler l&apos;excuse</ActionButton>
                        )}
                        {a.status === "absent" && !a.employerNotifiedAt && a.companyName && mine.length ? (
                          <EmployerNotifyButton label="Employeur" learnerId={a.learnerId} learnerName={fullName(a)} to={a.tutorEmail ?? a.companyEmail ?? ""} absences={mine.map((x) => ({ id: x.id, label: slotLabel(x) }))}
                            subject={`Absences de ${fullName(a)} au centre de formation`} body={defaultEmployerMessage({ contact, learner: fullName(a), slots: mine.map(slotLabel), center: orgName, sender })} />
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {list.length > 150 ? <p className="xs faint" style={{ padding: "10px 16px" }}>150 premières absences affichées sur {list.length}.</p> : null}
        </div>
      )}
    </section>
  );
}

/* ---------- Assiduité ---------- */

async function AssiduiteView({ orgId, since, bySession }: { orgId: string; since: Date; bySession: Map<string, ReturnType<typeof totals>> }) {
  const sessions = (await sessionOptions(orgId)).filter((s) => bySession.has(s.id));
  const learners = await learnersOfSessions(orgId, sessions.map((s) => s.id), ["formation", "examen"]);
  const perLearner = await learnerAttendance(orgId, since, learners.map((l) => l.id));
  const atRisk = learners.map((l) => ({ l, t: perLearner.get(l.id) })).filter((x) => x.t && x.t.total >= 2 && (x.t.rate ?? 1) < 0.85).sort((a, b) => (a.t!.rate ?? 0) - (b.t!.rate ?? 0));
  return (
    <div className="split">
      <Card flush>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }} className="col g2"><h2 className="h3">Assiduité par session · 30 jours</h2><span className="xs faint">Présences et retards rapportés aux demi-journées émargées</span></div>
        {sessions.length === 0 ? <div style={{ padding: 16 }}><Empty icon={CalendarDays} title="Pas encore d'émargement sur la période" /></div> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Session</th><th style={{ width: 200 }}>Assiduité</th><th className="r">Absences</th><th className="r">Retards</th><th className="r">Relevé</th></tr></thead>
              <tbody>
                {sessions.map((s) => {
                  const t = bySession.get(s.id)!;
                  return (
                    <tr key={s.id}>
                      <td style={{ whiteSpace: "normal" }}><span className="strong small">{s.name}</span></td>
                      <td><div className="row g8"><Progress value={(t.rate ?? 0) * 100} tone={(t.rate ?? 0) < 0.85 ? "rouge" : "emeraude"} /><span className="num strong small" style={{ width: 44, textAlign: "right" }}>{t.rate === null ? "—" : pourcent(t.rate)}</span></div></td>
                      <td className="r num">{t.absent}</td>
                      <td className="r num">{t.retard}</td>
                      <td className="r"><a className="btn btn-sm btn-ghost btn-icon" href={`/app/emargement/releve?session=${s.id}`} target="_blank" rel="noreferrer" aria-label={`Relevé mensuel PDF — ${s.name}`} title="Relevé mensuel (PDF)"><Download className="i i-sm" /></a></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card flush>
        <div style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }} className="row between"><div className="col g2"><h2 className="h3">Risques de décrochage</h2><span className="xs faint">Assiduité inférieure à 85 % sur 30 jours (indicateur 12)</span></div><Badge tone={atRisk.length ? "mauve" : "emeraude"}>{atRisk.length}</Badge></div>
        {atRisk.length === 0 ? <div style={{ padding: 16 }}><Empty icon={Check} title="Aucun apprenant sous le seuil" /></div> : (
          <div className="list list-pad">
            {atRisk.slice(0, 12).map(({ l, t }) => (
              <div key={l.id} className="list-item">
                <Avatar name={l.name} />
                <div className="col grow" style={{ minWidth: 0 }}><span className="small strong truncate">{l.name}</span><span className="xs faint truncate">{sessions.find((s) => s.id === l.sessionId)?.name} · {t!.absent} absence{t!.absent > 1 ? "s" : ""}</span></div>
                <span className="num strong small c-rouge">{pourcent(t!.rate ?? 0)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
