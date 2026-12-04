import { depuis, heure, initiales, nombre, pourcent, type FilStepKey } from "@trame/core";
import { Alert, Badge, Empty, Fil, Progress, StatusBadge } from "@trame/ui";
import { BookOpen, CalendarDays, CalendarPlus, Download, FileText, TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { MessageComposer } from "@/lib/public/message-composer";
import { getThread } from "@/lib/public/messages";
import { getMyLearner } from "@/lib/public/portal-data";
import { addDays, fromYmd, jourAbrege, jourDuMois, jourLong, jourMois, plageSemaine, reunionYmd, weekBounds } from "@/lib/public/time";
import { requireOrg } from "@/lib/session";
import { NoLearner } from "./_lib/blocks";
import {
  aJustifier, attendanceStats, coursesBetween, DOC_KIND, moyenne, myAttendance, myDocuments, myGrades, myLivret, nextCourses, note, sur20,
} from "./_lib/data";

export const metadata: Metadata = { title: { absolute: "Mon parcours · Espace apprenant · trame" } };

export default async function ApprenantHome() {
  const ctx = await requireOrg(["apprenant"]);
  const me = await getMyLearner(ctx);
  if (!me) return <><h1 className="h1">Bonjour {ctx.user.name.split(" ")[0]}</h1><NoLearner /></>;

  const { start, end } = weekBounds(0);
  const [week, next, grades, att, livret, docs, thread] = await Promise.all([
    coursesBetween(ctx, me, start, end), nextCourses(ctx, me, 1), myGrades(ctx, me), myAttendance(ctx, me),
    myLivret(ctx, me), myDocuments(ctx, me), getThread(ctx.org.id, `learner:${me.learner.id}`),
  ]);
  const l = me.learner;
  const stats = attendanceStats(att);
  const avg = moyenne(grades);
  const toJustify = att.filter(aJustifier);
  const nextCourse = next[0];

  // Progression de la session (temps écoulé)
  let progress: number | null = null;
  if (me.session) {
    const s = fromYmd(me.session.startDate).getTime(), e = fromYmd(me.session.endDate).getTime();
    progress = Math.max(0, Math.min(1, (Date.now() - s) / Math.max(1, e - s)));
  }

  // Ma semaine : du lundi au vendredi
  const days = Array.from({ length: 5 }, (_, i) => addDays(start, i));
  const byDay = new Map<string, typeof week>();
  for (const r of week) {
    const k = reunionYmd(r.c.startsAt);
    byDay.set(k, [...(byDay.get(k) ?? []), r]);
  }

  // Notes par évaluation (les 6 plus récentes)
  const lastGrades = grades.slice(0, 6);
  const pendingLivret = livret.find((e) => !e.learnerSignedAt);

  return (
    <>
      <div className="page-h">
        <div className="col g4">
          <span className="eyebrow">{[me.formation?.title, me.session?.name, me.site?.city].filter(Boolean).join(" · ") || ctx.org.name}</span>
          <h1 className="h1">Bonjour {l.firstName}</h1>
        </div>
        <div className="row g8 wrap">
          {me.company ? <span className="badge badge-outline">En alternance chez {me.company.name}</span> : null}
          {l.filAlert ? <Badge tone="rouge" dot>{l.filAlertReason ?? "Point d'attention sur votre parcours"}</Badge> : null}
        </div>
      </div>

      <div className="split">
        <section className="card card-ink" style={{ gap: 16 }} aria-labelledby="prochain-cours">
          <span className="eyebrow" id="prochain-cours" style={{ color: "#A1A1AA" }}>Prochain cours</span>
          {nextCourse ? (
            <>
              <div className="col g4">
                <span className="h2">{nextCourse.c.title}</span>
                <span style={{ opacity: 0.75 }}>
                  {jourLong(nextCourse.c.startsAt)} · {heure(nextCourse.c.startsAt)} – {heure(nextCourse.c.endsAt)}
                  {nextCourse.roomName ? ` · ${nextCourse.roomName}` : ""}
                  {nextCourse.c.trainerName ? ` · avec ${nextCourse.c.trainerName}` : ""}
                  {nextCourse.c.mode === "distanciel" ? " · à distance" : ""}
                </span>
              </div>
              <div className="row g8 wrap">
                <Link className="btn" href="/portail/apprenant/planning" style={{ background: "#fff", color: "#0A0A0B", borderColor: "#fff" }}>
                  <CalendarDays className="i i-sm" aria-hidden="true" />Voir mon planning
                </Link>
                <a className="btn" href="/portail/apprenant/planning/ics" style={{ background: "transparent", color: "#fff", borderColor: "#3F3F46" }}>
                  <CalendarPlus className="i i-sm" aria-hidden="true" />Ajouter à mon agenda
                </a>
              </div>
            </>
          ) : (
            <span style={{ opacity: 0.75 }}>Aucun cours programmé pour le moment. Le planning de votre session apparaîtra ici.</span>
          )}
        </section>
        <section className="card" aria-labelledby="mon-parcours">
          <div className="card-h">
            <h2 className="h3" id="mon-parcours">Mon parcours</h2>
            {me.session ? <span className="xs muted">Fin de formation : {jourMois(fromYmd(me.session.endDate))} {me.session.endDate.slice(0, 4)}</span> : null}
          </div>
          <Fil current={l.filStep as FilStepKey} alert={l.filAlert} compact />
          {progress != null ? (
            <>
              <div className="row g10"><Progress value={progress * 100} tone="mauve" /><span className="xs num muted">{pourcent(progress)}</span></div>
              <span className="xs muted">Formation en cours : {nombre(stats.hSuivies)} h suivies au centre depuis le début de la session</span>
            </>
          ) : null}
        </section>
      </div>

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))" }}>
        <section className="card" aria-labelledby="ma-semaine">
          <div className="card-h">
            <h2 className="h3" id="ma-semaine">Ma semaine</h2>
            <Link className="small" href="/portail/apprenant/planning">{plageSemaine(start)}</Link>
          </div>
          <div className="list">
            {days.map((d) => {
              const k = reunionYmd(d);
              const items = byDay.get(k) ?? [];
              const today = k === reunionYmd();
              return (
                <div key={k} className="list-item" style={{ alignItems: "flex-start" }}>
                  <div className="col" style={{ width: 52 }}>
                    <span className={today ? "xs c-mauve strong" : "xs faint"}>{jourAbrege(d)}</span>
                    <span className="display strong" style={{ fontSize: 20 }}>{jourDuMois(d)}</span>
                  </div>
                  {items.length ? (
                    <>
                      <div className="col grow g2">
                        <span className="small strong">{[...new Set(items.map((i) => i.c.title))].join(" · ")}</span>
                        <span className="xs muted">
                          {heure(items[0]!.c.startsAt)} – {heure(items[items.length - 1]!.c.endsAt)}
                          {items.some((i) => i.roomName) ? ` · ${[...new Set(items.map((i) => i.roomName).filter(Boolean))].join(", ")}` : ""}
                        </span>
                      </div>
                      <span className="badge badge-ink">{items.every((i) => i.c.mode === "distanciel") ? "À distance" : "Centre"}</span>
                    </>
                  ) : (
                    <>
                      <div className="col grow g2">
                        <span className="small strong">{me.company ? "En entreprise" : "Pas de cours"}</span>
                        <span className="xs muted">{me.company ? [me.company.name, me.company.city].filter(Boolean).join(" · ") : "Journée libre"}</span>
                      </div>
                      {me.company ? <span className="badge badge-outline">Entreprise</span> : null}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="card" aria-labelledby="mes-notes">
          <div className="card-h"><h2 className="h3" id="mes-notes">Mes notes</h2><Link className="small" href="/portail/apprenant/notes">Relevé complet</Link></div>
          {grades.length ? (
            <>
              <div className="row g16" style={{ alignItems: "flex-end" }}>
                <span className={avg != null && avg < 10 ? "kpi-value c-rouge" : "kpi-value"}>{note(avg)}</span>
                <span className="small muted" style={{ paddingBottom: 4 }}>moyenne générale pondérée · sur 20</span>
              </div>
              <div className="col g10">
                {lastGrades.map((r) => {
                  const v = sur20(r);
                  return (
                    <div key={r.g.id} className="col g4">
                      <div className="row between g8">
                        <span className="small truncate">{r.e.block ? `${r.e.block} · ` : ""}{r.e.title}</span>
                        <span className="small num strong" style={{ whiteSpace: "nowrap" }}>{r.g.absent ? "Absent" : `${note(v)} / 20`}</span>
                      </div>
                      <Progress value={v == null ? 0 : (v / 20) * 100} tone={v != null && v < 10 ? "rouge" : undefined} />
                    </div>
                  );
                })}
              </div>
            </>
          ) : <Empty title="Pas encore de note">Vos notes apparaîtront ici dès qu'un formateur les aura saisies.</Empty>}
        </section>

        <section className="card" aria-labelledby="mon-assiduite">
          <div className="card-h">
            <h2 className="h3" id="mon-assiduite">Mon assiduité</h2>
            {stats.taux != null ? <Badge tone={stats.taux >= 0.9 ? "emeraude" : stats.taux >= 0.8 ? "neutral" : "rouge"}>{pourcent(stats.taux)}</Badge> : null}
          </div>
          <div className="grid cols-auto-s" style={{ gap: 10 }}>
            <div className="card-sunk col g2"><span className="xs muted">Heures suivies</span><span className="strong num">{nombre(stats.hSuivies)} h</span></div>
            <div className="card-sunk col g2"><span className="xs muted">Absences justifiées</span><span className="strong num">{nombre(stats.hJustifiees)} h</span></div>
            <div className="card-sunk col g2"><span className="xs muted">Retards</span><span className="strong num">{stats.retard}</span></div>
          </div>
          {toJustify[0] ? (
            <Alert
              tone="rouge" icon={TriangleAlert}
              title={toJustify.length > 1 ? `${toJustify.length} absences à justifier` : "Absence à justifier"}
              action={<Link className="btn btn-sm btn-danger" href="/portail/apprenant/assiduite#a-justifier">Justifier</Link>}
            >
              {jourLong(toJustify[0].c.startsAt)}, {heure(toJustify[0].c.startsAt)} – {heure(toJustify[0].c.endsAt)}.
              {me.company ? " Votre employeur est informé des absences non justifiées." : ""}
            </Alert>
          ) : stats.total ? <span className="small muted">Aucune absence à justifier. Continuez ainsi.</span> : <span className="small muted">Aucun émargement enregistré pour l'instant.</span>}
        </section>

        <section className="card" aria-labelledby="mon-livret">
          <div className="card-h">
            <h2 className="h3" id="mon-livret">Livret d'apprentissage</h2>
            {pendingLivret ? <Badge tone="mauve">À signer</Badge> : livret.length ? <Badge tone="emeraude">À jour</Badge> : null}
          </div>
          {livret.length ? (
            <div className="col g8">
              {livret.slice(0, 3).map((e) => {
                const done = !!e.learnerSignedAt && !!e.tutorSignedAt;
                return (
                  <div key={e.id} className="row g10">
                    <span className={done ? "avatar avatar-ink" : "avatar"} style={{ width: 22, height: 22, ...(done ? {} : { background: "var(--mauve-tint)", color: "var(--mauve)" }) }} aria-hidden="true">{done ? "✓" : "…"}</span>
                    <span className="small">
                      <span className="strong">{e.period}</span> — {done ? "signé par vous et votre tuteur" : !e.learnerSignedAt ? "à compléter et signer" : "en attente de la signature du tuteur"}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : <p className="small muted">Décrivez chaque mois vos missions en entreprise : votre maître d'apprentissage{me.tutor ? `, ${me.tutor.firstName} ${me.tutor.lastName},` : ""} les validera ensuite.</p>}
          <div className="row g8 wrap">
            <Link className="btn btn-primary btn-sm" href="/portail/apprenant/livret"><BookOpen className="i i-sm" aria-hidden="true" />{pendingLivret ? "Compléter mon livret" : "Ouvrir mon livret"}</Link>
          </div>
        </section>

        <section className="card" aria-labelledby="mes-documents">
          <div className="card-h"><h2 className="h3" id="mes-documents">Mes documents</h2><Link className="small" href="/portail/apprenant/documents">Tout voir</Link></div>
          {docs.length ? (
            <div className="list">
              {docs.slice(0, 5).map((d) => (
                <div key={d.id} className="list-item">
                  <span className="ic-box ic-soft" style={{ width: 32, height: 32, borderRadius: 8 }}><FileText className="i i-sm" aria-hidden="true" /></span>
                  <div className="col grow" style={{ minWidth: 0 }}><span className="small strong truncate">{d.title}</span><span className="xs muted">{DOC_KIND[d.kind] ?? "Document"} · {depuis(d.createdAt)}</span></div>
                  {d.status === "a_signer" ? <StatusBadge status="a_signer" label="À signer" /> : d.status === "signe" ? <Badge tone="emeraude">Signé</Badge> : null}
                  <a className="btn btn-ghost btn-icon btn-sm" href={`/portail/documents/${d.id}`} aria-label={`Télécharger ${d.title}`}><Download className="i i-sm" aria-hidden="true" /></a>
                </div>
              ))}
            </div>
          ) : <Empty title="Aucun document">Vos convocations, attestations et contrats apparaîtront ici.</Empty>}
        </section>

        <section className="card" aria-labelledby="mes-messages">
          <div className="card-h"><h2 className="h3" id="mes-messages">Messages</h2><Link className="small" href="/portail/apprenant/messages">Tout voir</Link></div>
          {thread.length ? (
            <div className="list">
              {thread.slice(-3).reverse().map((m) => (
                <div key={m.id} className="list-item" style={{ alignItems: "flex-start" }}>
                  <span className="avatar" aria-hidden="true">{initiales(m.fromName)}</span>
                  <div className="col grow g2" style={{ minWidth: 0 }}>
                    <div className="row between g8"><span className="small strong">{m.fromUserId === ctx.user.id ? "Vous" : m.fromName}</span><span className="xs faint">{depuis(m.createdAt)}</span></div>
                    <span className="small muted" style={{ overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{m.body}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : <p className="small muted">Une question sur votre planning, une absence, un document ? Écrivez à l'équipe pédagogique.</p>}
          <MessageComposer threadKey={`learner:${me.learner.id}`} path="/portail/apprenant" placeholder="Écrire à l'équipe pédagogique…" />
        </section>
      </div>
    </>
  );
}
