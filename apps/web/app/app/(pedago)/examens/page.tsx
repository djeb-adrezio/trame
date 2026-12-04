import { PageHeader } from "@/app/app/_components/page-header";
import { param, sessionOptions } from "@/lib/pedago/data";
import { EXAM_STATUS_LABEL, EXAM_STATUSES } from "@/lib/pedago/exams";
import { addDaysYmd, daysUntil, fmtYmd, todayYmd } from "@/lib/pedago/time";
import { requireOrg } from "@/lib/session";
import { pourcent } from "@trame/core";
import { db, desc, eq, examResult, examSession, formation, sql, trainingSession } from "@trame/db";
import { Card, cn, Empty, Kpi, StatusBadge } from "@trame/ui";
import { Award, CalendarClock, ChevronRight, FileSignature, Gavel } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ExamSessionButton } from "./examens-client";

export const metadata: Metadata = { title: "Examens & certifications" };

type SP = Promise<Record<string, string | string[] | undefined>>;

export default async function ExamensPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireOrg("staff");
  const sp = await searchParams;
  const today = todayYmd();
  const filtre = EXAM_STATUSES.find((s) => s === param(sp, "statut"));

  const [exams, stats, sessions] = await Promise.all([
    db.select({ exam: examSession, sessionName: trainingSession.name, formationTitle: formation.title, certifier: formation.certifier })
      .from(examSession)
      .innerJoin(trainingSession, eq(trainingSession.id, examSession.trainingSessionId))
      .innerJoin(formation, eq(formation.id, trainingSession.formationId))
      .where(eq(examSession.organizationId, ctx.org.id))
      .orderBy(desc(examSession.date)),
    db.select({
      id: examResult.examSessionId,
      n: sql<number>`count(*)::int`,
      admis: sql<number>`count(*) filter (where ${examResult.decision} = 'admis')::int`,
      decided: sql<number>`count(${examResult.decision})::int`,
      present: sql<number>`count(*) filter (where ${examResult.decision} is distinct from 'absent')::int`,
    }).from(examResult).where(eq(examResult.organizationId, ctx.org.id)).groupBy(examResult.examSessionId),
    sessionOptions(ctx.org.id),
  ]);
  const st = new Map(stats.map((s) => [s.id, s]));

  const upcoming = exams.filter((e) => e.exam.date >= today && e.exam.status === "preparation");
  const inDelib = exams.filter((e) => e.exam.status === "deliberation");
  const toPublish = exams.filter((e) => e.exam.status === "pv_signe");
  const published = exams.filter((e) => e.exam.status === "publie");
  const pubStats = published.reduce((acc, e) => {
    const s = st.get(e.exam.id);
    return { present: acc.present + (s?.present ?? 0), admis: acc.admis + (s?.admis ?? 0) };
  }, { present: 0, admis: 0 });
  const next = [...upcoming].sort((a, b) => a.exam.date.localeCompare(b.exam.date))[0];
  const shown = filtre ? exams.filter((e) => e.exam.status === filtre) : exams;
  const counts = Object.fromEntries(EXAM_STATUSES.map((s) => [s, exams.filter((e) => e.exam.status === s).length]));

  return (
    <div className="col g20">
      <PageHeader
        title="Examens & certifications"
        breadcrumb={[{ label: "Pédagogie" }, { label: "Examens" }]}
        subtitle="Sessions d'examen, délibérations, PV de jury et publication des résultats."
        actions={<ExamSessionButton sessions={sessions.filter((s) => s.status !== "terminee").map((s) => ({ id: s.id, name: s.name, group: s.formationTitle }))} label="Nouvelle session d'examen" defaultDate={addDaysYmd(today, 30)}
          formations={[...new Map(sessions.map((s) => [s.formationId, { id: s.formationId, label: s.formationTitle }])).values()]} />}
      />

      <div className="grid cols-auto">
        <Card><Kpi icon={CalendarClock} label="Prochain jury" value={next ? fmtYmd(next.exam.date, { day: "numeric", month: "short" }) : "—"} foot={next ? `${daysUntil(next.exam.date) === 0 ? "aujourd'hui" : `dans ${daysUntil(next.exam.date)} j`} · ${next.sessionName}` : "Aucun jury programmé"} /></Card>
        <Card><Kpi icon={Gavel} label="En délibération" value={inDelib.length} foot={inDelib.length ? "Notes et décisions à saisir" : "Aucune délibération en cours"} tone={inDelib.length ? "mauve" : undefined} /></Card>
        <Card><Kpi icon={FileSignature} label="PV signés à publier" value={toPublish.length} foot="Publication aux candidats" /></Card>
        <Card><Kpi icon={Award} label="Taux de réussite" value={pubStats.present ? pourcent(pubStats.admis / pubStats.present) : "—"} foot={`${pubStats.admis} admis sur ${pubStats.present} présents · résultats publiés`} tone="emeraude" /></Card>
      </div>

      <nav className="tabs" aria-label="Filtrer par statut">
        <Link href="/app/examens" className={cn("tab", !filtre && "on")} aria-current={!filtre ? "page" : undefined}>Toutes <span className="faint">{exams.length}</span></Link>
        {EXAM_STATUSES.map((s) => (
          <Link key={s} href={`/app/examens?statut=${s}`} className={cn("tab", filtre === s && "on")} aria-current={filtre === s ? "page" : undefined}>
            {EXAM_STATUS_LABEL[s]} <span className="faint">{counts[s]}</span>
          </Link>
        ))}
      </nav>

      <Card flush>
        {shown.length === 0 ? (
          <Empty icon={Gavel} title="Aucune session d'examen">Créez une session d&apos;examen pour convoquer les candidats et préparer le jury.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th>Session d&apos;examen</th><th>Date du jury</th><th>Statut</th><th className="r">Candidats</th><th className="r">Admis</th><th>Jury</th><th aria-label="Ouvrir" /></tr>
              </thead>
              <tbody>
                {shown.map(({ exam, sessionName, formationTitle, certifier }) => {
                  const s = st.get(exam.id);
                  const past = exam.date < today && exam.status === "preparation";
                  return (
                    <tr key={exam.id}>
                      <td style={{ whiteSpace: "normal", minWidth: 280 }}>
                        <Link href={`/app/examens/${exam.id}`} className="strong link">{formationTitle}</Link>
                        <div className="xs faint">{sessionName}{certifier ? ` · ${certifier}` : ""}</div>
                      </td>
                      <td>
                        <span className="num">{fmtYmd(exam.date, { day: "numeric", month: "short", year: "numeric" })}</span>
                        {past ? <div className="xs" style={{ color: "var(--rouge)" }}>Date passée · délibération à ouvrir</div> : null}
                      </td>
                      <td><StatusBadge status={exam.status} label={EXAM_STATUS_LABEL[exam.status]} /></td>
                      <td className="r num">{s?.n ?? 0}</td>
                      <td className="r num">{exam.status === "preparation" ? <span className="faint">—</span> : `${s?.admis ?? 0}${s?.decided ? ` / ${s.decided}` : ""}`}</td>
                      <td className="small muted" style={{ whiteSpace: "normal", maxWidth: 260 }}>{exam.jury.map((j) => j.name).join(", ") || "À composer"}</td>
                      <td className="r"><Link href={`/app/examens/${exam.id}`} className="btn btn-ghost btn-sm btn-icon" aria-label={`Ouvrir ${exam.title}`}><ChevronRight className="i i-sm" /></Link></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}

