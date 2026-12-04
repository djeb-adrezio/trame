import { PageHeader } from "@/app/app/_components/page-header";
import { param, roomOptions, sessionOptions, trainerOptions } from "@/lib/pedago/data";
import { coursesBetween, detectConflicts, lanes, type PlanCourse } from "@/lib/pedago/planning";
import { addDaysYmd, addMonthsYmd, atReunion, dowOf, firstOfMonth, fmtYmd, hhmmOf, hourDecimal, hoursBetween, isYmd, mondayOf, todayYmd, ymdOf } from "@/lib/pedago/time";
import { requireOrg } from "@/lib/session";
import { nombre } from "@trame/core";
import { asc, cycloneAlert, db, desc, eq, formation, site } from "@trame/db";
import { Badge, buttonClass, cn, Empty, Progress } from "@trame/ui";
import { CalendarDays, ChevronLeft, ChevronRight, CloudLightning, MonitorSmartphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { CSSProperties } from "react";
import { FormModal, ActionButton } from "../_ui/forms";
import { switchAlertRemote, switchDayRemote } from "./actions";
import { CourseBlock, CourseChip, EditCourseButton, NewCourseButton, OverflowBlock, PlanningProvider, type EventData } from "./planning-client";

export const metadata: Metadata = { title: "Planning & sessions" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const VIEWS = ["semaine", "mois", "alternance"] as const;
type View = (typeof VIEWS)[number];
const HOUR_H = 52;
const MAX_LANES = 3;

export default async function PlanningPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireOrg("staff");
  const sp = await searchParams;
  const view: View = (VIEWS as readonly string[]).includes(param(sp, "vue") ?? "") ? (param(sp, "vue") as View) : "semaine";
  const today = todayYmd();
  const date = isYmd(param(sp, "date")) ? param(sp, "date")! : today;
  const filters = { session: param(sp, "session"), formateur: param(sp, "formateur"), salle: param(sp, "salle"), site: param(sp, "site") };

  // Plage affichée.
  let from: string, to: string;
  if (view === "mois") {
    from = mondayOf(firstOfMonth(date));
    to = addDaysYmd(mondayOf(addDaysYmd(addMonthsYmd(date, 1), -1)), 7);
  } else if (view === "alternance") {
    from = mondayOf(date);
    to = addDaysYmd(from, 28);
  } else {
    from = mondayOf(date);
    to = addDaysYmd(from, 7);
  }

  const [all, sessions, trainers, rooms, [alert], formationList, siteList] = await Promise.all([
    coursesBetween(ctx.org.id, atReunion(from), atReunion(to)),
    sessionOptions(ctx.org.id),
    trainerOptions(ctx.org.id),
    roomOptions(ctx.org.id),
    db.select().from(cycloneAlert).where(eq(cycloneAlert.active, true)).orderBy(desc(cycloneAlert.startsAt)).limit(1),
    // Choix proposés par la création à la volée (session, salle) depuis la modale de cours.
    db.select({ id: formation.id, label: formation.title }).from(formation).where(eq(formation.organizationId, ctx.org.id)).orderBy(asc(formation.title)),
    db.select({ id: site.id, name: site.name, city: site.city }).from(site).where(eq(site.organizationId, ctx.org.id)).orderBy(asc(site.name)),
  ]);

  const conflicts = detectConflicts(all);
  const conflictIds = new Set(conflicts.flatMap((c) => [c.a.id, c.b.id]));
  const shown = all.filter((c) =>
    (!filters.session || c.sessionId === filters.session) &&
    (!filters.salle || c.roomId === filters.salle) &&
    (!filters.site || c.siteId === filters.site) &&
    (!filters.formateur || (filters.formateur.startsWith("nom:") ? c.trainerName === filters.formateur.slice(4) : c.trainerUserId === filters.formateur)),
  );
  const toEv = (c: PlanCourse): EventData => ({
    id: c.id, sessionId: c.sessionId, sessionName: c.sessionName, title: c.title, module: c.module, trainerUserId: c.trainerUserId, trainerName: c.trainerName,
    roomId: c.roomId, roomLabel: c.roomName, date: ymdOf(c.startsAt), start: hhmmOf(c.startsAt), end: hhmmOf(c.endsAt), mode: c.mode, status: c.status, conflict: conflictIds.has(c.id),
  });

  const base = { vue: view === "semaine" ? undefined : view, date: date === today ? undefined : date, ...filters };
  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
    const q = p.toString();
    return `/app/planning${q ? `?${q}` : ""}`;
  };
  const step = view === "mois" ? (n: number) => addMonthsYmd(date, n) : (n: number) => addDaysYmd(date, n * (view === "alternance" ? 28 : 7));
  const rangeLabel = view === "mois"
    ? fmtYmd(firstOfMonth(date), { month: "long", year: "numeric" })
    : `${fmtYmd(from, { day: "numeric", month: "short" })} — ${fmtYmd(addDaysYmd(to, view === "alternance" ? -3 : -1), { day: "numeric", month: "short", year: "numeric" })}`;

  // Alerte cyclonique : jours couverts.
  const alertDays = new Set<string>();
  if (alert) {
    const start = ymdOf(alert.startsAt) < today ? today : ymdOf(alert.startsAt);
    const end = alert.endsAt ? ymdOf(alert.endsAt) : addDaysYmd(today, 1);
    for (let d = start; d <= end && alertDays.size < 14; d = addDaysYmd(d, 1)) alertDays.add(d);
  }
  const alertCourses = alert ? all.filter((c) => alertDays.has(ymdOf(c.startsAt)) && c.status === "prevue" && c.mode === "presentiel") : [];

  const options = {
    sessions: sessions.filter((s) => s.status !== "terminee").map((s) => ({ id: s.id, name: s.name, group: s.formationTitle })),
    trainers, rooms: rooms.map((r) => ({ id: r.id, name: r.name, siteName: r.siteName, capacity: r.capacity })),
    defaultDate: date < today ? today : date,
    defaultSessionId: filters.session,
    formations: formationList,
    sites: siteList.map((s) => ({ id: s.id, label: `${s.name} (${s.city})` })),
    externalTrainers: [...new Set(all.filter((c) => !c.trainerUserId && c.trainerName).map((c) => c.trainerName!))],
  };
  const sites = [...new Map(rooms.filter((r) => r.siteId).map((r) => [r.siteId!, { id: r.siteId!, name: r.siteName ?? "Site", city: r.city }])).values()];
  const trainerNames = [...new Set(all.filter((c) => !c.trainerUserId && c.trainerName).map((c) => c.trainerName!))];

  return (
    <PlanningProvider options={options}>
      <div className="col g20">
        <PageHeader
          title="Planning & sessions"
          breadcrumb={[{ label: "Pédagogie" }, { label: "Planning & sessions" }]}
          subtitle={<>Étape 7 du Fil · <span className="strong" style={{ color: "var(--text)" }}>{rangeLabel}</span></>}
          actions={
            <>
              <div className="row g4">
                <Link className={buttonClass("default", "sm", "btn-icon")} href={href({ date: step(-1) })} aria-label="Période précédente"><ChevronLeft className="i i-sm" /></Link>
                <Link className={buttonClass("default", "sm")} href={href({ date: undefined })}>Aujourd&apos;hui</Link>
                <Link className={buttonClass("default", "sm", "btn-icon")} href={href({ date: step(1) })} aria-label="Période suivante"><ChevronRight className="i i-sm" /></Link>
              </div>
              <nav className="seg" aria-label="Vue du planning">
                {VIEWS.map((v) => (
                  <Link key={v} href={href({ vue: v === "semaine" ? undefined : v })} className={cn("seg-link", view === v && "on")} aria-current={view === v ? "page" : undefined}
                    style={{ height: 28, padding: "0 11px", borderRadius: 7, display: "inline-flex", alignItems: "center", fontSize: 12.5, fontWeight: 500, color: view === v ? "var(--text)" : "var(--text-3)", background: view === v ? "var(--bg)" : "transparent", boxShadow: view === v ? "var(--sh-1)" : "none" }}>
                    {v === "semaine" ? "Semaine" : v === "mois" ? "Mois" : "Alternance"}
                  </Link>
                ))}
              </nav>
              <NewCourseButton />
            </>
          }
        />

        {alert ? (
          <div className="alert alert-rouge" style={{ alignItems: "center" }} role="alert">
            <CloudLightning className="i" />
            <div className="col g2 grow">
              <span className="alert-t">
                {alert.level === "pre_alerte" ? "Pré-alerte" : alert.level === "orange" ? "Alerte orange" : "Alerte rouge"} cyclonique{alert.name ? ` — ${alert.name}` : ""}
              </span>
              <span className="small">{alert.message} {alertCourses.length ? `${alertCourses.length} cours en présentiel concernés sur la période affichée.` : "Aucun cours en présentiel concerné sur la période affichée."}</span>
            </div>
            <ActionButton action={switchAlertRemote} variant="roi" icon={<MonitorSmartphone className="i i-sm" />}
              confirm={{ title: "Basculer les cours à distance ?", body: "Tous les cours en présentiel prévus jusqu'à la fin de l'alerte passent en classe virtuelle. Les apprenants sont prévenus par notification.", label: "Basculer à distance" }}>
              Basculer à distance
            </ActionButton>
          </div>
        ) : null}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
          <div style={{ flex: "999 1 720px", minWidth: 0 }}>
            {view === "semaine" ? <WeekGrid from={from} today={today} events={shown.map(toEv)} raw={shown} alertDays={alertDays} /> : null}
            {view === "mois" ? <MonthGrid from={from} to={to} month={date.slice(0, 7)} today={today} events={shown.map(toEv)} href={href} /> : null}
            {view === "alternance" ? <AlternanceGrid from={from} today={today} courses={shown} sessions={sessions} filterSession={filters.session} /> : null}
          </div>

          <aside className="col g16" style={{ flex: "1 1 300px", minWidth: 0 }}>
            <section className="card" style={{ gap: 12 }} aria-labelledby="conflits-t">
              <div className="card-h"><h2 id="conflits-t" className="h3">Conflits détectés</h2><Badge tone={conflicts.length ? "rouge" : "emeraude"}>{conflicts.length}</Badge></div>
              {conflicts.length === 0 ? (
                <p className="small muted">Aucun conflit de salle ni de formateur sur la période.</p>
              ) : conflicts.slice(0, 6).map((c, i) => (
                <div key={i} className="card-sunk col g6" style={{ borderColor: "var(--rouge-line)" }}>
                  <span className="small strong c-rouge">
                    {c.kind === "salle" ? `${c.a.roomName ?? "Salle"} réservée deux fois` : `${c.a.trainerName ?? "Formateur"} sur deux cours`}
                  </span>
                  <span className="xs muted">
                    {fmtYmd(ymdOf(c.a.startsAt), { weekday: "long", day: "numeric", month: "short" })} · {c.a.sessionName} ({hhmmOf(c.a.startsAt)}–{hhmmOf(c.a.endsAt)}) et {c.b.sessionName} ({hhmmOf(c.b.startsAt)}–{hhmmOf(c.b.endsAt)})
                  </span>
                  <div className="row g6 wrap">
                    <EditCourseButton ev={toEv(c.b)}>Déplacer « {c.b.title.slice(0, 24)}{c.b.title.length > 24 ? "…" : ""} »</EditCourseButton>
                  </div>
                </div>
              ))}
              {conflicts.length > 6 ? <span className="xs faint">et {conflicts.length - 6} autres conflits…</span> : null}
            </section>

            <section className="card" style={{ gap: 10 }} aria-labelledby="filtres-t">
              <h2 id="filtres-t" className="h3">Filtres</h2>
              <form method="get" action="/app/planning" className="col g10">
                {view !== "semaine" ? <input type="hidden" name="vue" value={view} /> : null}
                {date !== today ? <input type="hidden" name="date" value={date} /> : null}
                <label className="col g6"><span className="label">Session</span>
                  <select name="session" className="select" defaultValue={filters.session ?? ""}>
                    <option value="">Toutes les sessions</option>
                    {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label className="col g6"><span className="label">Formateur</span>
                  <select name="formateur" className="select" defaultValue={filters.formateur ?? ""}>
                    <option value="">Tous les formateurs</option>
                    {trainers.map((t) => <option key={t.userId} value={t.userId ?? ""}>{t.name}</option>)}
                    {trainerNames.map((n) => <option key={n} value={`nom:${n}`}>{n}</option>)}
                  </select>
                </label>
                <label className="col g6"><span className="label">Site</span>
                  <select name="site" className="select" defaultValue={filters.site ?? ""}>
                    <option value="">Tous les sites</option>
                    {sites.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label className="col g6"><span className="label">Salle</span>
                  <select name="salle" className="select" defaultValue={filters.salle ?? ""}>
                    <option value="">Toutes les salles</option>
                    {rooms.map((r) => <option key={r.id} value={r.id}>{r.name}{r.siteName ? ` · ${r.siteName}` : ""}</option>)}
                  </select>
                </label>
                <div className="row g8">
                  <button type="submit" className="btn btn-sm btn-primary">Appliquer</button>
                  {Object.values(filters).some(Boolean) ? <Link href={href({ session: undefined, formateur: undefined, salle: undefined, site: undefined })} className="btn btn-sm btn-ghost">Réinitialiser</Link> : null}
                </div>
              </form>
              <div className="legend" style={{ marginTop: 4 }}>
                <span><i className="sw" style={{ background: "var(--ink)" }} />Présentiel</span>
                <span><i className="sw" style={{ background: "var(--roi)" }} />À distance</span>
                <span><i className="sw" style={{ background: "var(--bg-4)" }} />Entreprise</span>
                <span><i className="sw" style={{ background: "var(--rouge)" }} />Conflit</span>
              </div>
            </section>

            <Occupancy sites={sites} rooms={rooms} courses={all} from={from} to={to} />

            <section className="card" style={{ gap: 10 }} aria-labelledby="repli-t">
              <div className="row g10"><span className="ic-box ic-soft-roi"><CloudLightning className="i" /></span>
                <div className="col g2"><h2 id="repli-t" className="h3">Plan de repli cyclonique</h2><span className="xs muted">Bascule à distance et prévient les apprenants.</span></div>
              </div>
              <FormModal
                label="Basculer une période à distance"
                icon={<MonitorSmartphone className="i i-sm" />}
                size="sm"
                title="Basculer des cours à distance"
                description="Tous les cours en présentiel prévus sur la période passent en classe virtuelle. Les apprenants concernés reçoivent une notification."
                action={switchDayRemote}
                submitLabel="Basculer à distance"
                submitVariant="roi"
              >
                <div className="row g10 wrap">
                  <label className="col g6 grow"><span className="label">Du</span><input type="date" name="from" className="input" defaultValue={today} required /></label>
                  <label className="col g6 grow"><span className="label">Au</span><input type="date" name="to" className="input" defaultValue={today} required /></label>
                </div>
              </FormModal>
            </section>
          </aside>
        </div>
      </div>
    </PlanningProvider>
  );
}

/* ---------- Vue semaine ---------- */

function WeekGrid({ from, today, events, raw, alertDays }: { from: string; today: string; events: EventData[]; raw: PlanCourse[]; alertDays: Set<string> }) {
  const weekend = events.some((e) => dowOf(e.date) >= 5);
  const days = Array.from({ length: weekend ? 7 : 5 }, (_, i) => addDaysYmd(from, i));
  const hours = raw.flatMap((c) => [hourDecimal(c.startsAt), hourDecimal(c.endsAt)]);
  const hStart = Math.max(5, Math.min(7, Math.floor(Math.min(...hours, 7))));
  const hEnd = Math.min(23, Math.max(18, Math.ceil(Math.max(...hours, 18))));
  const height = (hEnd - hStart) * HOUR_H;
  const byId = new Map(raw.map((c) => [c.id, c]));
  const now = new Date();
  const nowH = hourDecimal(now);

  return (
    <section className="card card-flush" aria-label="Planning de la semaine">
      <div className="table-wrap">
        <div style={{ minWidth: 64 + days.length * 210 }}>
          <div style={{ display: "grid", gridTemplateColumns: `64px repeat(${days.length}, minmax(0, 1fr))`, borderBottom: "1px solid var(--line)", background: "var(--bg-2)" }}>
            <span />
            {days.map((d) => (
              <div key={d} className="row between" style={{ padding: "8px 8px 8px 12px", borderLeft: "1px solid var(--line-2)" }}>
                <div className="col" style={{ lineHeight: 1.25 }}>
                  <span className="xs faint" style={{ textTransform: "capitalize" }}>{fmtYmd(d, { weekday: "long" })}</span>
                  <span className="strong" style={{ color: d === today ? "var(--mauve)" : "var(--text)" }}>{fmtYmd(d, { day: "numeric", month: "short" })}</span>
                </div>
                <NewCourseButton compact label={`Planifier un cours le ${fmtYmd(d, { weekday: "long", day: "numeric", month: "long" })}`} preset={{ date: d }} />
              </div>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: `64px repeat(${days.length}, minmax(0, 1fr))` }}>
            <div className="col" aria-hidden="true">
              {Array.from({ length: hEnd - hStart }, (_, i) => (
                <span key={i} className="xs faint mono" style={{ height: HOUR_H, padding: "4px 8px 0 0", textAlign: "right" }}>{String(hStart + i).padStart(2, "0")}:00</span>
              ))}
            </div>
            {days.map((d) => {
              const dayEvents = events.filter((e) => e.date === d);
              const lay = lanes(dayEvents.map((e) => byId.get(e.id)!));
              const cyclone = alertDays.has(d);
              const bg: CSSProperties = cyclone
                ? { background: "repeating-linear-gradient(135deg, var(--rouge-tint) 0 8px, var(--bg) 8px 16px)" }
                : { backgroundImage: `repeating-linear-gradient(to bottom, transparent 0 ${HOUR_H - 1}px, var(--line-2) ${HOUR_H - 1}px ${HOUR_H}px)` };
              return (
                <div key={d} style={{ position: "relative", height, borderLeft: "1px solid var(--line-2)", ...bg }}>
                  {d === today && nowH > hStart && nowH < hEnd ? (
                    <span aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, top: (nowH - hStart) * HOUR_H, height: 2, background: "var(--mauve)", zIndex: 2 }} />
                  ) : null}
                  {dayEvents.map((e) => {
                    const c = byId.get(e.id)!;
                    const l = lay.get(e.id) ?? { lane: 0, of: 1, cluster: 0 };
                    // Au-delà de 3 cours simultanés : 2 colonnes visibles + un regroupement « + N ».
                    if (l.of > MAX_LANES && l.lane >= MAX_LANES - 1) return null;
                    const of = Math.min(l.of, MAX_LANES);
                    const top = Math.max(0, (hourDecimal(c.startsAt) - hStart) * HOUR_H + 2);
                    const h = Math.max(24, hoursBetween(c.startsAt, c.endsAt) * HOUR_H - 4);
                    return (
                      <CourseBlock key={e.id} ev={e} compact={h < 60 || of > 2}
                        style={{ top, height: Math.min(h, height - top), left: `calc(${(l.lane / of) * 100}% + 3px)`, width: `calc(${100 / of}% - 6px)` }} />
                    );
                  })}
                  {[...new Set([...lay.values()].filter((l) => l.of > MAX_LANES).map((l) => l.cluster))].map((cl) => {
                    const hidden = dayEvents.filter((e) => { const l = lay.get(e.id)!; return l.cluster === cl && l.lane >= MAX_LANES - 1; });
                    const group = dayEvents.filter((e) => lay.get(e.id)!.cluster === cl).map((e) => byId.get(e.id)!);
                    const s = Math.min(...group.map((c) => c.startsAt.getTime()));
                    const en = Math.max(...group.map((c) => c.endsAt.getTime()));
                    const top = Math.max(0, (hourDecimal(new Date(s)) - hStart) * HOUR_H + 2);
                    const h = Math.max(40, ((en - s) / 3600_000) * HOUR_H - 4);
                    return (
                      <OverflowBlock key={`o-${cl}`} events={hidden}
                        label={`${hidden.length} autres cours le ${fmtYmd(d, { weekday: "long", day: "numeric", month: "long" })}`}
                        style={{ top, height: Math.min(h, height - top), left: `calc(${((MAX_LANES - 1) / MAX_LANES) * 100}% + 3px)`, width: `calc(${100 / MAX_LANES}% - 6px)` }} />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {events.length === 0 ? (
        <div style={{ padding: 16, borderTop: "1px solid var(--line)" }}>
          <Empty icon={CalendarDays} title="Aucun cours cette semaine" action={<NewCourseButton variant="default" label="Planifier un cours" />}>
            Ajustez les filtres ou planifiez un premier cours.
          </Empty>
        </div>
      ) : null}
    </section>
  );
}

/* ---------- Vue mois ---------- */

function MonthGrid({ from, to, month, today, events, href }: { from: string; to: string; month: string; today: string; events: EventData[]; href: (p: Record<string, string | undefined>) => string }) {
  const days: string[] = [];
  for (let d = from; d < to; d = addDaysYmd(d, 1)) days.push(d);
  return (
    <section className="card card-flush" aria-label="Planning du mois">
      <div className="table-wrap">
        <div style={{ minWidth: 760 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", background: "var(--bg-2)", borderBottom: "1px solid var(--line)" }}>
            {["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"].map((d) => (
              <span key={d} className="xs faint strong" style={{ padding: "8px 10px", textTransform: "uppercase", letterSpacing: ".04em" }}>{d}</span>
            ))}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))" }}>
            {days.map((d, i) => {
              const list = events.filter((e) => e.date === d).sort((a, b) => a.start.localeCompare(b.start));
              const inMonth = d.startsWith(month);
              return (
                <div key={d} className="col g4" style={{ minHeight: 118, padding: 8, borderTop: i >= 7 ? "1px solid var(--line-2)" : undefined, borderLeft: i % 7 ? "1px solid var(--line-2)" : undefined, background: inMonth ? "var(--bg)" : "var(--bg-2)" }}>
                  <Link href={href({ vue: undefined, date: d })} className="small strong" style={{ color: d === today ? "var(--mauve)" : inMonth ? "var(--text)" : "var(--text-4)", alignSelf: "flex-start" }} aria-label={`Voir la semaine du ${fmtYmd(d, { day: "numeric", month: "long" })}`}>
                    {fmtYmd(d, { day: "numeric" })}
                  </Link>
                  {list.slice(0, 3).map((e) => <CourseChip key={e.id} ev={e} />)}
                  {list.length > 3 ? <Link href={href({ vue: undefined, date: d })} className="xs">+ {list.length - 3} autres</Link> : null}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- Vue alternance ---------- */

function AlternanceGrid({ from, today, courses, sessions, filterSession }: { from: string; today: string; courses: PlanCourse[]; sessions: Awaited<ReturnType<typeof sessionOptions>>; filterSession?: string }) {
  const days = Array.from({ length: 28 }, (_, i) => addDaysYmd(from, i)).filter((d) => dowOf(d) < 5);
  const ids = filterSession ? [filterSession] : [...new Set(courses.map((c) => c.sessionId))];
  const rows = sessions.filter((s) => ids.includes(s.id));
  if (!rows.length) {
    return <section className="card"><Empty icon={CalendarDays} title="Aucune session en cours sur ces quatre semaines">Choisissez une autre période ou une session dans les filtres.</Empty></section>;
  }
  return (
    <section className="card card-flush" aria-label="Rythme de l'alternance">
      <div className="row between wrap g10" style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }}>
        <div className="col g2"><span className="h3">Rythme de l&apos;alternance</span><span className="xs faint">Jours au centre (cours planifiés) et jours en entreprise, sur quatre semaines</span></div>
        <div className="legend">
          <span><i className="sw" style={{ background: "var(--ink)" }} />Centre</span>
          <span><i className="sw" style={{ background: "var(--roi)" }} />À distance</span>
          <span><i className="sw" style={{ background: "var(--bg-4)" }} />Entreprise</span>
        </div>
      </div>
      <div className="table-wrap">
        <table className="table" style={{ fontSize: 12 }}>
          <thead>
            <tr>
              <th style={{ minWidth: 220 }}>Session</th>
              {days.map((d) => (
                <th key={d} style={{ padding: "8px 2px", textAlign: "center", color: d === today ? "var(--mauve)" : undefined, borderLeft: dowOf(d) === 0 ? "1px solid var(--line)" : undefined }}>
                  <span style={{ display: "block", fontSize: 10 }}>{fmtYmd(d, { weekday: "narrow" })}</span>{fmtYmd(d, { day: "numeric" })}
                </th>
              ))}
              <th className="r">Centre</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              let centre = 0;
              return (
                <tr key={s.id}>
                  <td style={{ whiteSpace: "normal" }}><span className="strong small">{s.name}</span></td>
                  {days.map((d) => {
                    const list = courses.filter((c) => c.sessionId === s.id && ymdOf(c.startsAt) === d && c.status !== "annulee" && c.mode !== "entreprise");
                    const presentiel = list.some((c) => c.mode === "presentiel");
                    const state = presentiel ? "centre" : list.length ? "distance" : "entreprise";
                    if (state !== "entreprise") centre++;
                    const title = `${fmtYmd(d, { weekday: "long", day: "numeric", month: "long" })} : ${state === "centre" ? "au centre" : state === "distance" ? "à distance" : "en entreprise"}${list.length ? ` (${list.map((c) => c.title).join(", ")})` : ""}`;
                    return (
                      <td key={d} style={{ padding: "8px 2px", textAlign: "center", borderLeft: dowOf(d) === 0 ? "1px solid var(--line)" : undefined }}>
                        <span title={title} aria-label={title} style={{ display: "inline-block", width: 18, height: 18, borderRadius: 5, background: state === "centre" ? "var(--ink)" : state === "distance" ? "var(--roi)" : "var(--bg-4)" }} />
                      </td>
                    );
                  })}
                  <td className="r num strong">{nombre(days.length ? (centre / days.length) * 100 : 0)} %</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/* ---------- Occupation des salles ---------- */

function Occupancy({ sites, rooms, courses, from, to }: { sites: { id: string; name: string }[]; rooms: Awaited<ReturnType<typeof roomOptions>>; courses: PlanCourse[]; from: string; to: string }) {
  let openDays = 0;
  for (let d = from; d < to; d = addDaysYmd(d, 1)) if (dowOf(d) < 5) openDays++;
  const rows = sites.map((s) => {
    const n = rooms.filter((r) => r.siteId === s.id).length;
    const used = courses.filter((c) => c.siteId === s.id && c.mode === "presentiel" && c.status !== "annulee").reduce((a, c) => a + hoursBetween(c.startsAt, c.endsAt), 0);
    const cap = n * openDays * 9;
    return { ...s, pct: cap ? Math.min(100, Math.round((used / cap) * 100)) : 0, used };
  });
  if (!rows.length) return null;
  return (
    <section className="card" style={{ gap: 10 }} aria-labelledby="occ-t">
      <div className="col g2"><h2 id="occ-t" className="h3">Occupation des salles</h2><span className="xs faint">Heures réservées sur la période (base 9 h par jour ouvré)</span></div>
      {rows.map((r) => (
        <div key={r.id} className="row g10 small">
          <span style={{ width: 120 }} className="truncate" title={r.name}>{r.name}</span>
          <Progress value={r.pct} tone={r.pct > 90 ? "rouge" : undefined} />
          <span className="num strong" style={{ width: 44, textAlign: "right" }}>{r.pct} %</span>
        </div>
      ))}
    </section>
  );
}
