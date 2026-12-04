import { dateCourte, fullName, heure, nombre, pourcent } from "@trame/core";
import { and, attendance, course, db, desc, eq, inArray } from "@trame/db";
import { Badge, Card, Empty, type Tone } from "@trame/ui";
import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireOrg } from "@/lib/session";
import { jourAbrege } from "@/lib/public/time";
import { loadTutorSpace } from "../_lib/data";
import { NoApprentice, NoTutor } from "../_lib/ui";

export const metadata: Metadata = { title: "Assiduité" };

const STATUS: Record<string, { label: string; tone: Tone }> = {
  present: { label: "Présent", tone: "emeraude" }, retard: { label: "En retard", tone: "rouge" },
  absent: { label: "Absent", tone: "rouge" }, excuse: { label: "Absence excusée", tone: "neutral" },
};
const JUSTIF: Record<string, { label: string; tone: Tone }> = {
  en_attente: { label: "Justificatif en cours d'examen", tone: "roi" },
  acceptee: { label: "Justifiée", tone: "emeraude" },
  refusee: { label: "Justificatif refusé", tone: "rouge" },
};

export default async function AssiduitePage({ searchParams }: { searchParams: Promise<{ apprenti?: string }> }) {
  const ctx = await requireOrg(["tuteur"]);
  const { tutors, apprentices, learnerIds } = await loadTutorSpace(ctx);
  const { apprenti } = await searchParams;
  const head = (
    <div className="page-h">
      <div className="col g4"><span className="eyebrow">Suivi de l'alternance</span><h1 className="h1">Assiduité de vos apprentis</h1></div>
    </div>
  );
  if (!tutors.length) return <>{head}<NoTutor orgName={ctx.org.name} /></>;
  if (!apprentices.length) return <>{head}<NoApprentice /></>;

  const selected = apprenti && learnerIds.includes(apprenti) ? apprenti : null;
  const rows = await db
    .select({ a: attendance, title: course.title, startsAt: course.startsAt, endsAt: course.endsAt })
    .from(attendance)
    .innerJoin(course, eq(course.id, attendance.courseId))
    .where(and(eq(attendance.organizationId, ctx.org.id), inArray(attendance.learnerId, selected ? [selected] : learnerIds)))
    .orderBy(desc(course.startsAt));

  const summary = apprentices.map((ap) => {
    const mine = rows.filter((r) => r.a.learnerId === ap.l.id);
    const absent = mine.filter((r) => r.a.status === "absent");
    const hours = mine.filter((r) => r.a.status === "present" || r.a.status === "retard")
      .reduce((s, r) => s + (new Date(r.endsAt).getTime() - new Date(r.startsAt).getTime()) / 3_600_000, 0);
    return {
      ap, total: mine.length, hours, retards: mine.filter((r) => r.a.status === "retard").length,
      absents: absent.length, unjustified: absent.filter((r) => r.a.justificationStatus !== "acceptee").length,
      rate: mine.length ? (mine.length - absent.length) / mine.length : null,
    };
  }).filter((s) => !selected || s.ap.l.id === selected);

  const incidents = rows.filter((r) => r.a.status !== "present");
  const nameOf = (id: string) => { const a = apprentices.find((x) => x.l.id === id); return a ? fullName(a.l) : "—"; };

  return (
    <>
      {head}
      <div className="row g8 wrap" role="group" aria-label="Filtrer par apprenti">
        <Link className={selected ? "chip" : "chip on"} href="/portail/entreprise/assiduite" aria-current={!selected ? "true" : undefined}>Tous les apprentis</Link>
        {apprentices.map((a) => (
          <Link key={a.l.id} className={selected === a.l.id ? "chip on" : "chip"} href={`/portail/entreprise/assiduite?apprenti=${a.l.id}`} aria-current={selected === a.l.id ? "true" : undefined}>{fullName(a.l)}</Link>
        ))}
      </div>

      <div className="grid cols-auto">
        {summary.map((s) => (
          <Card key={s.ap.l.id}>
            <div className="card-h">
              <div className="col g2"><h2 className="h3">{fullName(s.ap.l)}</h2><span className="xs muted">{s.ap.f?.title ?? "Formation"}</span></div>
              {s.rate != null ? <Badge tone={s.rate >= 0.9 ? "emeraude" : "rouge"}>{pourcent(s.rate)}</Badge> : <Badge tone="outline">—</Badge>}
            </div>
            <div className="grid cols-auto-s" style={{ gap: 10 }}>
              <div className="card-sunk col g2"><span className="xs muted">Heures suivies</span><span className="strong num">{nombre(s.hours)} h</span></div>
              <div className="card-sunk col g2"><span className="xs muted">Retards</span><span className="strong num">{s.retards}</span></div>
              <div className="card-sunk col g2"><span className="xs muted">Absences</span><span className={`strong num${s.unjustified ? " c-rouge" : ""}`}>{s.absents}{s.unjustified ? ` (${s.unjustified} non justifiée${s.unjustified > 1 ? "s" : ""})` : ""}</span></div>
            </div>
          </Card>
        ))}
      </div>

      <Card flush>
        <div className="card-h" style={{ padding: "18px 20px" }}>
          <h2 className="h3">Absences et retards</h2>
          <span className="xs muted">Vous êtes prévenu(e) automatiquement à chaque absence au centre.</span>
        </div>
        {incidents.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Apprenti</th><th>Cours</th><th>Statut</th><th>Justificatif</th></tr></thead>
              <tbody>
                {incidents.map((r) => {
                  const st = STATUS[r.a.status] ?? { label: r.a.status, tone: "neutral" as Tone };
                  const j = r.a.justificationStatus ? JUSTIF[r.a.justificationStatus] : null;
                  return (
                    <tr key={r.a.id}>
                      <td><span className="strong">{jourAbrege(r.startsAt)} {dateCourte(r.startsAt)}</span><br /><span className="xs muted">{heure(r.startsAt)} – {heure(r.endsAt)}</span></td>
                      <td>{nameOf(r.a.learnerId)}</td>
                      <td className="small" style={{ whiteSpace: "normal", minWidth: 200 }}>{r.title}</td>
                      <td><Badge tone={st.tone} dot>{st.label}</Badge></td>
                      <td>
                        {r.a.status === "retard" ? <span className="small muted">{r.a.signedAt ? `Arrivé(e) à ${heure(r.a.signedAt)}` : "—"}</span>
                          : r.a.status === "excuse" ? <Badge tone="emeraude">Justifiée</Badge>
                          : j ? <Badge tone={j.tone}>{j.label}</Badge> : <Badge tone="rouge">Non justifiée</Badge>}
                        {r.a.justification ? <div className="xs muted" style={{ marginTop: 4, whiteSpace: "normal" }}>{r.a.justification}</div> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="p20"><Empty icon={CheckCircle2} title="Aucune absence ni retard">Vos apprentis ont été présents à tous les cours émargés.</Empty></div>
        )}
      </Card>
    </>
  );
}
