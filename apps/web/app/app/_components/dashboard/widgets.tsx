import { CONTRACT_STATUSES, dateCourte, depuis, euros, filStep, heure, nombre, pourcent, QUALIOPI_CRITERIA, type FilStepKey } from "@trame/core";
import { Avatar, Badge, cn, StatusBadge } from "@trame/ui";
import {
  AlertTriangle, ArrowRight, Briefcase, CalendarClock, CalendarDays, Clock, Euro, FileWarning, GraduationCap, Hourglass, Inbox, ShieldCheck, UserPlus,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { DashboardData } from "@/lib/app/dashboard-data";
import type { WidgetSize, WidgetType } from "@/lib/app/dashboard";
import { KpiValue } from "@trame/ui/app-motion";

const APP_STATUS: Record<string, string> = {
  nouvelle: "Nouvelle", a_completer: "À compléter", test: "Test", entretien: "Entretien", admise: "Admise",
  refusee: "Refusée", liste_attente: "Liste d'attente", desistement: "Désistement",
};

function Head({ title, sub, href, linkLabel = "Tout voir", badge }: { title: string; sub?: ReactNode; href?: string; linkLabel?: string; badge?: ReactNode }) {
  return (
    <div className="card-h">
      <div className="col g2" style={{ minWidth: 0 }}>
        <h2 className="h3">{title}</h2>
        {sub ? <span className="xs muted">{sub}</span> : null}
      </div>
      <div className="row g8">
        {badge}
        {href ? <Link className="small row g4" href={href}>{linkLabel}<ArrowRight className="i i-sm" /></Link> : null}
      </div>
    </div>
  );
}

function EmptyLine({ icon: Icon, children }: { icon: typeof Inbox; children: ReactNode }) {
  return (
    <div className="row g10 small muted" style={{ padding: "18px 4px" }}>
      <span className="ic-box ic-soft-emeraude" style={{ width: 30, height: 30, borderRadius: 8 }}><Icon className="i i-sm" /></span>
      {children}
    </div>
  );
}

function KpiCard({ label, icon: Icon, value, foot, href, tone, children }: { label: string; icon: typeof Inbox; value: ReactNode; foot?: ReactNode; href?: string; tone?: "rouge" | "emeraude"; children?: ReactNode }) {
  const body = (
    <>
      <span className="kpi-label"><Icon className="i i-sm" />{label}</span>
      <span className={cn("kpi-value", tone && `c-${tone}`)}><KpiValue value={value} /></span>
      {foot ? <span className="kpi-foot">{foot}</span> : null}
      {children}
    </>
  );
  return href ? (
    <Link href={href} className="card card-tight kpi" style={{ color: "var(--text)", height: "100%" }}>{body}</Link>
  ) : (
    <div className="card card-tight kpi" style={{ height: "100%" }}>{body}</div>
  );
}

/** Rendu serveur d'un widget (hors briefing Boost, rendu à part en streaming). */
export function renderWidget(type: Exclude<WidgetType, "boost_briefing">, size: WidgetSize, d: DashboardData): ReactNode {
  switch (type) {
    case "kpi_apprenants":
      return (
        <KpiCard label="Apprenants en formation" icon={GraduationCap} value={nombre(d.enFormation)} href="/app/apprenants?etape=formation"
          foot={<><span className={d.newThisMonth > 0 ? "delta-up ok" : "faint"}>+{nombre(d.newThisMonth)}</span>nouvelle{d.newThisMonth > 1 ? "s" : ""} fiche{d.newThisMonth > 1 ? "s" : ""} ce mois-ci</>}>
          {size !== "s" ? <span className="xs muted">{nombre(d.filTotal)} parcours au total sur le Fil · {nombre(d.sansEntreprise)} admis en recherche d'entreprise</span> : null}
        </KpiCard>
      );
    case "kpi_contrats": {
      const late = d.contrats.lateDeposits.length;
      return (
        <KpiCard label="Contrats à traiter" icon={Briefcase} value={nombre(d.contrats.aTraiter)} href="/app/contrats"
          foot={late ? <><span className="delta-down">{late} hors délai</span>dépôt sous 5 jours</> : <><span className="delta-up ok">Aucun retard</span>de dépôt</>}>
          {size !== "s" ? (
            <div className="row g6 wrap">
              {(["brouillon", "a_signer", "signe", "depose"] as const).map((s) => (
                <Badge key={s} tone="outline">{CONTRACT_STATUSES[s]} · {d.contrats.byStatus[s] ?? 0}</Badge>
              ))}
            </div>
          ) : null}
        </KpiCard>
      );
    }
    case "kpi_assiduite": {
      const r = d.assiduite.rate;
      const delta = r !== null && d.assiduite.previous !== null ? Math.round((r - d.assiduite.previous) * 100) : null;
      return (
        <KpiCard label="Assiduité de la semaine" icon={CalendarClock} value={r === null ? "—" : pourcent(r)} href="/app/emargement" tone={r !== null && r < 0.85 ? "rouge" : undefined}
          foot={r === null ? "Aucun émargement sur 7 jours" : <>{delta !== null ? <span className={delta >= 0 ? "delta-up ok" : "delta-down"}>{delta >= 0 ? "+" : "−"}{Math.abs(delta)} pt</span> : null}{nombre(d.assiduite.absents)} absence{d.assiduite.absents > 1 ? "s" : ""} sur 7 jours</>}>
          {size !== "s" && r !== null ? <div className={cn("progress", r < 0.85 ? "rouge" : "emeraude")}><span style={{ width: `${Math.round(r * 100)}%` }} /></div> : null}
        </KpiCard>
      );
    }
    case "kpi_qualiopi": {
      const q = d.qualiopi;
      const foot = q.nextAuditAt ? <>Audit le {dateCourte(q.nextAuditAt)} · {q.missing.length} sans preuve</> : <>{q.missing.length} indicateur{q.missing.length > 1 ? "s" : ""} sans preuve</>;
      if (size === "s" || size === "m") {
        return (
          <KpiCard label="Préparation Qualiopi" icon={ShieldCheck} value={pourcent(q.rate)} href="/app/qualiopi" foot={foot}>
            {size === "m" ? <div className="progress emeraude"><span style={{ width: `${Math.round(q.rate * 100)}%` }} /></div> : null}
          </KpiCard>
        );
      }
      return (
        <section className="card" style={{ height: "100%" }}>
          <Head title="Préparation Qualiopi" href="/app/qualiopi" badge={q.nextAuditAt ? <Badge tone="outline">Audit · {dateCourte(q.nextAuditAt)}</Badge> : null} />
          <div className="row g16" style={{ alignItems: "flex-end" }}>
            <span className="kpi-value"><KpiValue value={pourcent(q.rate)} /></span>
            <span className="small muted" style={{ paddingBottom: 4 }}>des {q.total} indicateurs applicables ont une preuve validée</span>
          </div>
          <div className="col g8">
            {q.byCriterion.map((c) => {
              const v = c.total ? c.ok / c.total : 1;
              return (
                <div key={c.criterion} className="row g10">
                  <span className="xs muted truncate" style={{ width: 210 }}>{c.criterion} · {QUALIOPI_CRITERIA[c.criterion - 1]?.title}</span>
                  <span className={cn("progress", v < 0.75 ? "rouge" : undefined)}><span style={{ width: `${Math.round(v * 100)}%` }} /></span>
                  <span className="xs num strong" style={{ width: 40, textAlign: "right" }}>{Math.round(v * 100)} %</span>
                </div>
              );
            })}
          </div>
        </section>
      );
    }
    case "kpi_ca":
      return (
        <KpiCard label="Chiffre d'affaires facturé" icon={Euro} value={euros(d.factures.billed)} href="/app/facturation"
          foot={<><span className="delta-up ok">{euros(d.factures.paid)}</span>encaissés depuis janvier</>}>
          {size !== "s" ? <span className="xs muted">{euros(d.factures.pending)} en attente de règlement{d.factures.lateCount ? ` · ${d.factures.lateCount} facture${d.factures.lateCount > 1 ? "s" : ""} en retard` : ""}</span> : null}
        </KpiCard>
      );
    case "fil_entonnoir": {
      const max = Math.max(1, ...d.fil.map((s) => s.n));
      return (
        <section className="card" style={{ height: "100%" }}>
          <Head title={`Le Fil — où en sont vos ${nombre(d.filTotal)} parcours`} sub="Cliquez sur une étape pour ouvrir le Fil filtré" href="/app/fil" linkLabel="Ouvrir le Fil" />
          <div style={{ display: "grid", gridTemplateColumns: `repeat(auto-fit, minmax(min(${size === "l" ? 96 : 120}px, 100%), 1fr))`, gap: 8 }}>
            {d.fil.map((s, i) => (
              <Link key={s.key} href={`/app/fil?etape=${s.key}`} className="card-sunk col g8" style={{ color: "var(--text)", padding: 12 }}>
                <span className="xs muted truncate">{s.label}</span>
                <span className="display num" style={{ fontSize: 24, fontWeight: 600 }}>{nombre(s.n)}</span>
                <span className={cn("progress", i === 4 || i === 5 ? "mauve" : undefined)} style={{ height: 4 }}><span style={{ width: `${Math.max(4, Math.round((s.n / max) * 100))}%` }} /></span>
                {s.alerts ? <span className="badge badge-rouge" style={{ alignSelf: "flex-start" }}>{s.alerts} en alerte</span> : <span className="xs faint">&nbsp;</span>}
              </Link>
            ))}
          </div>
        </section>
      );
    }
    case "alertes": {
      const items: { key: string; icon: typeof Inbox; tone: "rouge" | "roi"; title: string; sub: string; href: string; cta: string }[] = [
        ...d.alerts.map((a) => ({ key: `l-${a.id}`, icon: AlertTriangle, tone: "rouge" as const, title: `${a.name} — ${filStep(a.step as FilStepKey).label}`, sub: a.reason ?? (a.formation ?? "Parcours en alerte"), href: `/app/apprenants/${a.id}`, cta: "Ouvrir la fiche" })),
        ...d.contrats.trialEnding.map((c) => ({ key: `t-${c.id}`, icon: Hourglass, tone: "rouge" as const, title: `Fin de période d'essai — ${c.firstName} ${c.lastName}`, sub: `Le ${dateCourte(c.trialEndDate)} : planifiez l'entretien de suivi`, href: `/app/contrats/${c.id}`, cta: "Voir le contrat" })),
        ...(d.sansEntreprise > 0 ? [{ key: "sans-ent", icon: Briefcase, tone: "roi" as const, title: `${d.sansEntreprise} admis sans entreprise`, sub: "Rapprochez-les des offres d'alternance ouvertes", href: "/app/entreprises?onglet=rapprochement", cta: "Rapprocher" }] : []),
      ];
      const shown = items.slice(0, size === "l" ? 10 : 6);
      const urgent = items.filter((i) => i.tone === "rouge").length;
      return (
        <section className="card" style={{ height: "100%" }}>
          <Head title="Alertes de parcours" href="/app/fil" badge={urgent ? <Badge tone="rouge">{urgent} urgente{urgent > 1 ? "s" : ""}</Badge> : null} />
          {shown.length === 0 ? <EmptyLine icon={ShieldCheck}>Aucune alerte : tous les parcours avancent normalement.</EmptyLine> : (
            <div className="col">
              {shown.map((a) => (
                <div key={a.key} className="row g10" style={{ alignItems: "flex-start", padding: "9px 0", borderBottom: "1px solid var(--line-2)" }}>
                  <span className={cn("ic-box", a.tone === "rouge" ? "ic-soft-rouge" : "ic-soft-roi")} style={{ width: 28, height: 28, borderRadius: 8 }}><a.icon className="i i-sm" /></span>
                  <div className="col grow" style={{ minWidth: 0 }}><span className="small strong truncate">{a.title}</span><span className="xs muted">{a.sub}</span></div>
                  <Link className="btn btn-sm" href={a.href}>{a.cta}</Link>
                </div>
              ))}
            </div>
          )}
        </section>
      );
    }
    case "agenda":
      return (
        <section className="card" style={{ height: "100%" }}>
          <Head title="Agenda du jour" sub={`${d.agenda.length} rendez-vous`} href="/app/planning" linkLabel="Tout l'agenda" />
          {d.agenda.length === 0 ? <EmptyLine icon={CalendarDays}>Aucun cours ni entretien aujourd'hui.</EmptyLine> : (
            <div className="list">
              {d.agenda.slice(0, size === "l" ? 12 : 6).map((a) => (
                <div key={`${a.kind}-${a.id}`} className="list-item" style={{ alignItems: "flex-start" }}>
                  <span className="mono" style={{ width: 46, paddingTop: 2 }}>{heure(a.at)}</span>
                  <div className="col grow" style={{ minWidth: 0 }}>
                    <span className="small strong truncate">{a.title}</span>
                    <span className="xs muted truncate">{a.sub}{a.end ? ` · jusqu'à ${heure(a.end)}` : ""}</span>
                  </div>
                  {a.kind === "entretien" ? <Badge tone="mauve">Entretien</Badge> : a.mode === "distanciel" ? <Badge tone="roi">Distanciel</Badge> : a.mode === "entreprise" ? <Badge tone="outline">Entreprise</Badge> : <Badge>Sur site</Badge>}
                </div>
              ))}
            </div>
          )}
        </section>
      );
    case "candidatures":
      return (
        <section className="card" style={{ height: "100%" }}>
          <Head title="Candidatures récentes" sub={`${d.candidatures.pending} en cours d'étude`} href="/app/recrutement" />
          {d.candidatures.recent.length === 0 ? <EmptyLine icon={UserPlus}>Aucune candidature pour le moment.</EmptyLine> : (
            <div className="list">
              {d.candidatures.recent.map((a) => (
                <Link key={a.id} href={`/app/recrutement/${a.id}`} className="list-item" style={{ color: "var(--text)" }}>
                  <Avatar name={a.name} />
                  <div className="col grow" style={{ minWidth: 0 }}>
                    <span className="small strong truncate">{a.name}</span>
                    <span className="xs muted truncate">{a.formation} · {depuis(a.createdAt)}{a.missing.length ? ` · ${a.missing.length} pièce${a.missing.length > 1 ? "s" : ""} manquante${a.missing.length > 1 ? "s" : ""}` : ""}</span>
                  </div>
                  {a.score !== null ? <span className="badge badge-mauve" title="Score Boost">{a.score}</span> : null}
                  <StatusBadge status={a.status} label={APP_STATUS[a.status]} />
                </Link>
              ))}
            </div>
          )}
        </section>
      );
    case "factures_retard":
      return (
        <section className="card" style={{ height: "100%" }}>
          <Head title="Factures en retard" sub={d.factures.lateCount ? `${d.factures.lateCount} facture${d.factures.lateCount > 1 ? "s" : ""} · ${euros(d.factures.lateTotal)}` : undefined} href="/app/facturation?statut=en_retard" />
          {d.factures.late.length === 0 ? <EmptyLine icon={Euro}>Aucune facture en retard. Bravo !</EmptyLine> : (
            <div className="list">
              {d.factures.late.map((f) => {
                const days = f.dueAt ? Math.max(0, Math.round((Date.now() - new Date(`${f.dueAt}T12:00:00+04:00`).getTime()) / 86_400_000)) : 0;
                return (
                  <div key={f.id} className="list-item">
                    <span className="ic-box ic-soft-rouge" style={{ width: 28, height: 28, borderRadius: 8 }}><FileWarning className="i i-sm" /></span>
                    <div className="col grow" style={{ minWidth: 0 }}>
                      <span className="small strong truncate">{f.payerName}</span>
                      <span className="xs muted"><span className="mono">{f.number}</span> · échue le {dateCourte(f.dueAt)}</span>
                    </div>
                    <div className="col" style={{ alignItems: "flex-end" }}>
                      <span className="small strong num">{euros(f.amountCents)}</span>
                      <span className="xs c-rouge">{days} j de retard</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      );
    case "echeances_opco": {
      const rows = [
        ...d.contrats.lateDeposits.map((c) => ({ key: `d-${c.id}`, href: `/app/contrats/${c.id}`, title: `${c.firstName} ${c.lastName}`, sub: `Dépôt attendu (début le ${dateCourte(c.startDate)})${c.funder ? ` · ${c.funder}` : ""}`, badge: <Badge tone="rouge">Hors délai</Badge>, sort: c.startDate ?? "" })),
        ...d.contrats.trialEnding.map((c) => ({ key: `e-${c.id}`, href: `/app/contrats/${c.id}`, title: `${c.firstName} ${c.lastName}`, sub: `Fin de période d'essai le ${dateCourte(c.trialEndDate)}`, badge: <Badge tone="rouge">Essai</Badge>, sort: c.trialEndDate ?? "" })),
        ...d.contrats.awaitingOpco.map((c) => ({ key: `o-${c.id}`, href: `/app/contrats/${c.id}`, title: `${c.firstName} ${c.lastName}`, sub: `Déposé ${c.depositedAt ? depuis(c.depositedAt) : ""}${c.funder ? ` chez ${c.funder}` : ""}${c.npecCents ? ` · NPEC ${euros(c.npecCents)}` : ""}`, badge: <Badge tone="mauve">En attente OPCO</Badge>, sort: "9" })),
      ];
      return (
        <section className="card" style={{ height: "100%" }}>
          <Head title="Échéances OPCO" sub="Dépôts, prises en charge et fins de période d'essai" href="/app/contrats" />
          {rows.length === 0 ? <EmptyLine icon={Clock}>Aucune échéance à surveiller.</EmptyLine> : (
            <div className="list">
              {rows.slice(0, size === "l" ? 12 : 6).map((r) => (
                <Link key={r.key} href={r.href} className="list-item" style={{ color: "var(--text)" }}>
                  <div className="col grow" style={{ minWidth: 0 }}><span className="small strong truncate">{r.title}</span><span className="xs muted truncate">{r.sub}</span></div>
                  {r.badge}
                </Link>
              ))}
            </div>
          )}
        </section>
      );
    }
  }
}
