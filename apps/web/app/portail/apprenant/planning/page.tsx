import { heure } from "@trame/core";
import { Badge, Empty } from "@trame/ui";
import { CalendarPlus, ChevronLeft, ChevronRight, MapPin, User } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getMyLearner } from "@/lib/public/portal-data";
import { addDays, jourAbrege, jourDuMois, jourLong, plageSemaine, reunionYmd, weekBounds } from "@/lib/public/time";
import { requireOrg } from "@/lib/session";
import { NoLearner, sp } from "../_lib/blocks";
import { coursesBetween, heures } from "../_lib/data";

export const metadata: Metadata = { title: "Planning" };

const MODE: Record<string, string> = { presentiel: "Au centre", distanciel: "À distance", entreprise: "En entreprise" };

export default async function PlanningPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrg(["apprenant"]);
  const me = await getMyLearner(ctx);
  if (!me) return <><h1 className="h1">Planning</h1><NoLearner /></>;
  const raw = Number.parseInt(sp((await searchParams).semaine) ?? "0", 10);
  const offset = Number.isFinite(raw) ? Math.max(-52, Math.min(52, raw)) : 0;
  const { start, end } = weekBounds(offset);
  const rows = await coursesBetween(ctx, me, start, end);
  const total = rows.filter((r) => r.c.status !== "annulee").reduce((s, r) => s + heures(r.c), 0);
  const days = Array.from({ length: 6 }, (_, i) => addDays(start, i));
  const today = reunionYmd();

  return (
    <>
      <div className="page-h">
        <div className="col g4">
          <span className="eyebrow">{me.session?.name ?? me.formation?.title ?? "Votre formation"}</span>
          <h1 className="h1">Planning</h1>
        </div>
        <div className="row g8 wrap">
          <nav className="row g4" aria-label="Changer de semaine">
            <Link className="btn btn-icon" href={`/portail/apprenant/planning?semaine=${offset - 1}`} aria-label="Semaine précédente"><ChevronLeft className="i i-sm" aria-hidden="true" /></Link>
            <span className="small strong" style={{ padding: "0 8px" }} aria-live="polite">{plageSemaine(start)}</span>
            <Link className="btn btn-icon" href={`/portail/apprenant/planning?semaine=${offset + 1}`} aria-label="Semaine suivante"><ChevronRight className="i i-sm" aria-hidden="true" /></Link>
          </nav>
          {offset !== 0 ? <Link className="btn" href="/portail/apprenant/planning">Cette semaine</Link> : null}
          <a className="btn" href="/portail/apprenant/planning/ics"><CalendarPlus className="i i-sm" aria-hidden="true" />Ajouter à mon agenda</a>
        </div>
      </div>

      <div className="grid cols-auto-s">
        <div className="card kpi"><span className="kpi-label">Cours cette semaine</span><span className="kpi-value">{rows.length}</span><span className="kpi-foot">{Math.round(total)} h au total</span></div>
        <div className="card kpi"><span className="kpi-label">Jours au centre</span><span className="kpi-value">{new Set(rows.map((r) => reunionYmd(r.c.startsAt))).size}</span><span className="kpi-foot">du lundi au samedi</span></div>
        {me.company ? <div className="card kpi"><span className="kpi-label">Entreprise</span><span className="kpi-value" style={{ fontSize: 20 }}>{me.company.name}</span><span className="kpi-foot">{me.company.city ?? "Les autres jours"}</span></div> : null}
      </div>

      <section className="card card-flush" aria-label={`Semaine du ${plageSemaine(start)}`}>
        {days.map((d, i) => {
          const k = reunionYmd(d);
          const items = rows.filter((r) => reunionYmd(r.c.startsAt) === k);
          if (i === 5 && !items.length) return null; // samedi affiché seulement s'il y a cours
          return (
            <div key={k} className="row g16" style={{ alignItems: "flex-start", padding: "16px 20px", borderBottom: "1px solid var(--line-2)" }}>
              <div className="col" style={{ width: 64, flex: "none" }}>
                <span className={k === today ? "xs c-mauve strong" : "xs faint"}>{jourAbrege(d)}</span>
                <span className="display strong" style={{ fontSize: 24 }}>{jourDuMois(d)}</span>
                {k === today ? <span className="xs c-mauve">Aujourd'hui</span> : null}
              </div>
              <div className="col g10 grow" style={{ minWidth: 0 }}>
                {items.length ? items.map((r) => (
                  <article key={r.c.id} className="card-sunk row g12 wrap" style={{ alignItems: "flex-start", opacity: r.c.status === "annulee" ? 0.6 : 1 }}>
                    <span className="mono" style={{ minWidth: 104 }}>{heure(r.c.startsAt)} – {heure(r.c.endsAt)}</span>
                    <div className="col g4 grow" style={{ minWidth: 200 }}>
                      <span className="strong" style={r.c.status === "annulee" ? { textDecoration: "line-through" } : undefined}>{r.c.title}</span>
                      <span className="xs muted row g10 wrap">
                        {r.c.module ? <span>{r.c.module}</span> : null}
                        {r.c.trainerName ? <span className="row g4"><User className="i i-sm" aria-hidden="true" />{r.c.trainerName}</span> : null}
                        {r.roomName ? <span className="row g4"><MapPin className="i i-sm" aria-hidden="true" />{r.roomName}</span> : null}
                      </span>
                    </div>
                    {r.c.status === "annulee" ? <Badge tone="rouge">Annulé</Badge> : <Badge tone={r.c.mode === "distanciel" ? "roi" : "ink"}>{MODE[r.c.mode] ?? r.c.mode}</Badge>}
                  </article>
                )) : (
                  <span className="small muted" style={{ paddingTop: 6 }}>{me.company ? `En entreprise — ${me.company.name}` : "Pas de cours ce jour-là"}</span>
                )}
              </div>
            </div>
          );
        })}
        {!rows.length ? <div style={{ padding: 20 }}><Empty title="Aucun cours cette semaine">{`Semaine du ${jourLong(start)} : rien n'est programmé au centre.`}</Empty></div> : null}
      </section>
    </>
  );
}
