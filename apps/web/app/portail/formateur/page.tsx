import { dateLongue, heure } from "@trame/core";
import { Badge, Card, Empty } from "@trame/ui";
import { Award, CalendarX2, ChevronLeft, ChevronRight, ClipboardCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireOrg } from "@/lib/session";
import { dayBounds, jourAbrege, jourDuMois, plageSemaine, reunionYmd, weekBounds } from "@/lib/public/time";
import { attendanceCounts, courseState, coursesToSign, MODE_LABEL, rosterSizes, trainerCourses, trainerEvaluations } from "./_lib/data";

export const metadata: Metadata = { title: "Mes cours" };

export default async function FormateurHome({ searchParams }: { searchParams: Promise<{ semaine?: string }> }) {
  const ctx = await requireOrg(["formateur"]);
  const offset = Math.max(-26, Math.min(26, Number.parseInt((await searchParams).semaine ?? "0", 10) || 0));
  const now = new Date();
  const day = dayBounds(now);
  const week = weekBounds(offset, now);
  const [today, weekCourses, toSign, evs] = await Promise.all([
    trainerCourses(ctx, day.start, day.end), trainerCourses(ctx, week.start, week.end), coursesToSign(ctx, now), trainerEvaluations(ctx),
  ]);
  const [signed, sizes] = await Promise.all([
    attendanceCounts(ctx.org.id, today.map((r) => r.c.id)),
    rosterSizes(ctx.org.id, [...new Set([...today, ...weekCourses].map((r) => r.c.sessionId))]),
  ]);
  const pendingSheets = toSign.filter((r) => r.size > 0 && r.signed < r.size && r.c.startsAt < now);
  const pendingGrades = evs.filter((e) => e.size > 0 && e.graded < e.size).slice(0, 4);

  const days = new Map<string, typeof weekCourses>();
  for (const r of weekCourses) {
    const k = reunionYmd(r.c.startsAt);
    days.set(k, [...(days.get(k) ?? []), r]);
  }
  const todayLabel = dateLongue(now);

  return (
    <>
      <div className="page-h">
        <div className="col g4">
          <span className="eyebrow">{todayLabel.charAt(0).toUpperCase() + todayLabel.slice(1)}</span>
          <h1 className="h1">Mes cours du jour</h1>
        </div>
        <Link className="btn" href="/portail/formateur/emargement"><ClipboardCheck className="i i-sm" aria-hidden="true" />Émargement</Link>
      </div>

      {today.length ? (
        <div className="grid cols-auto">
          {today.map((r) => {
            const st = courseState(r.c, now);
            const size = sizes.get(r.c.sessionId) ?? 0;
            const n = signed.get(r.c.id) ?? 0;
            return (
              <Link key={r.c.id} href={`/portail/formateur/emargement/${r.c.id}`} className="card card-tight"
                style={{ color: "inherit", outline: st.key === "en_cours" ? "2px solid var(--ink)" : "none", outlineOffset: -1 }}>
                <div className="row between"><span className="mono">{heure(r.c.startsAt)} – {heure(r.c.endsAt)}</span><Badge tone={st.tone}>{st.label}</Badge></div>
                <span className="strong">{r.c.title}</span>
                <span className="xs muted">{r.s.name} · {r.room?.name ?? MODE_LABEL[r.c.mode] ?? "Salle à définir"}</span>
                <div className="row g8">
                  <span className={`progress${n >= size && size > 0 ? " emeraude" : ""}`}><span style={{ width: `${size ? Math.round((n / size) * 100) : 0}%` }} /></span>
                  <span className="xs num muted" style={{ whiteSpace: "nowrap" }}>{n}/{size} émargés</span>
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <Empty icon={CalendarX2} title="Pas de cours aujourd'hui">Consultez votre semaine ci-dessous pour préparer vos prochains cours.</Empty>
      )}

      <div className="split-2-1">
        <Card>
          <div className="card-h">
            <h2 className="h3">Ma semaine</h2>
            <div className="row g4">
              <Link className="btn btn-sm btn-icon" href={`/portail/formateur?semaine=${offset - 1}`} aria-label="Semaine précédente"><ChevronLeft className="i i-sm" aria-hidden="true" /></Link>
              <span className="small strong" style={{ padding: "0 6px" }}>{plageSemaine(week.start)}</span>
              <Link className="btn btn-sm btn-icon" href={`/portail/formateur?semaine=${offset + 1}`} aria-label="Semaine suivante"><ChevronRight className="i i-sm" aria-hidden="true" /></Link>
              {offset !== 0 ? <Link className="btn btn-sm btn-ghost" href="/portail/formateur">Cette semaine</Link> : null}
            </div>
          </div>
          {days.size ? (
            <div className="list">
              {[...days.entries()].map(([k, list]) => (
                <div className="list-item" key={k} style={{ alignItems: "flex-start" }}>
                  <div className="col" style={{ width: 52 }}>
                    <span className="xs faint">{jourAbrege(list[0]!.c.startsAt)}</span>
                    <span className="display strong" style={{ fontSize: 20 }}>{jourDuMois(list[0]!.c.startsAt)}</span>
                  </div>
                  <div className="col grow g8">
                    {list.map((r) => {
                      const st = courseState(r.c, now);
                      return (
                        <div className="row between g8 wrap" key={r.c.id}>
                          <div className="col g2" style={{ minWidth: 200 }}>
                            <span className="small strong">{r.c.title}</span>
                            <span className="xs muted">{heure(r.c.startsAt)} – {heure(r.c.endsAt)} · {r.s.name} · {r.room?.name ?? MODE_LABEL[r.c.mode]}</span>
                          </div>
                          {st.key === "a_venir" ? <Badge tone={r.c.mode === "distanciel" ? "roi" : "outline"}>{MODE_LABEL[r.c.mode] ?? "Présentiel"}</Badge>
                            : <Link className="btn btn-sm" href={`/portail/formateur/emargement/${r.c.id}`}>{st.key === "annule" ? "Annulé" : "Appel"}</Link>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : <Empty icon={CalendarX2} title="Aucun cours cette semaine" />}
        </Card>

        <div className="col g16">
          <Card>
            <div className="card-h"><h2 className="h3">Appels à compléter</h2>{pendingSheets.length ? <Badge tone="rouge">{pendingSheets.length}</Badge> : <Badge tone="emeraude">À jour</Badge>}</div>
            {pendingSheets.length ? (
              <div className="list">
                {pendingSheets.slice(0, 4).map((r) => (
                  <Link key={r.c.id} className="list-item" href={`/portail/formateur/emargement/${r.c.id}`} style={{ color: "inherit" }}>
                    <div className="col grow"><span className="small strong">{r.c.title}</span><span className="xs muted">{jourAbrege(r.c.startsAt)} {jourDuMois(r.c.startsAt)} · {heure(r.c.startsAt)} · {r.s.name}</span></div>
                    <span className="xs num muted">{r.signed}/{r.size}</span>
                  </Link>
                ))}
              </div>
            ) : <p className="small muted">Toutes vos feuilles d'émargement sont complètes.</p>}
          </Card>
          <Card>
            <div className="card-h"><h2 className="h3">Notes à saisir</h2><Link className="small" href="/portail/formateur/notes">Toutes les évaluations</Link></div>
            {pendingGrades.length ? (
              <div className="list">
                {pendingGrades.map((e) => (
                  <Link key={e.e.id} className="list-item" href={`/portail/formateur/notes/${e.e.id}`} style={{ color: "inherit" }}>
                    <span className="ic-box ic-soft" style={{ width: 30, height: 30, borderRadius: 8 }}><Award className="i i-sm" aria-hidden="true" /></span>
                    <div className="col grow"><span className="small strong">{e.e.title}</span><span className="xs muted">{e.s.name} · coef. {Number(e.e.coefficient).toLocaleString("fr-FR")}</span></div>
                    <span className="xs num muted">{e.graded}/{e.size}</span>
                  </Link>
                ))}
              </div>
            ) : <p className="small muted">Toutes les notes de vos évaluations sont saisies.</p>}
          </Card>
        </div>
      </div>
    </>
  );
}
