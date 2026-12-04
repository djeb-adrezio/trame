import { CONTRACT_STATUSES, CONTRACT_TYPES, dateCourte, euros, fullName, pourcent } from "@trame/core";
import { Alert, Avatar, Badge, Card, Kpi, StatusBadge, type Tone } from "@trame/ui";
import { ClipboardCheck, Clock, Euro, Info, MessageSquare, PenLine, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { requireOrg } from "@/lib/session";
import { fromYmd, jourLong } from "@/lib/public/time";
import {
  attendanceStats, contractsFor, EVAL_PREFIX, INVOICE_LABEL, invoicesFor, loadTutorSpace, pendingLivrets, sessionsWithCourseToday, signedLivrets,
} from "./_lib/data";
import { LivretSignForm } from "./_lib/forms";
import { NoApprentice, NoTutor } from "./_lib/ui";

export const metadata: Metadata = { title: "Mes apprentis" };

export default async function EntrepriseHome() {
  const ctx = await requireOrg(["tuteur"]);
  const { tutors, apprentices, learnerIds, companyNames } = await loadTutorSpace(ctx);
  const company = tutors[0]?.c;

  const header = (
    <div className="page-h">
      <div className="col g4">
        <span className="eyebrow">{company ? `${company.name}${company.city ? ` · ${company.city}` : ""}` : ctx.org.name}</span>
        <h1 className="h1">Vos apprentis</h1>
      </div>
      <div className="row g8 wrap">
        <Link className="btn" href="/portail/entreprise/evaluations"><ClipboardCheck className="i i-sm" aria-hidden="true" />Évaluer un apprenti</Link>
        <Link className="btn btn-primary" href="/portail/entreprise/messages"><MessageSquare className="i i-sm" aria-hidden="true" />Contacter le CFA</Link>
      </div>
    </div>
  );

  if (!tutors.length) return <>{header}<NoTutor orgName={ctx.org.name} /></>;
  if (!apprentices.length) return <>{header}<NoApprentice /></>;

  const sessionIds = [...new Set(apprentices.map((a) => a.l.sessionId).filter((x): x is string => !!x))];
  const [stats, todaySessions, pending, history, contracts] = await Promise.all([
    attendanceStats(ctx.org.id, learnerIds),
    sessionsWithCourseToday(ctx.org.id, sessionIds),
    pendingLivrets(ctx.org.id, learnerIds),
    signedLivrets(ctx.org.id, learnerIds),
    contractsFor(ctx.org.id, learnerIds),
  ]);
  const invoices = await invoicesFor(ctx.org.id, contracts.map((c) => c.id), companyNames);
  const now = new Date();

  const byFormation = new Map<string, number>();
  for (const a of apprentices) if (a.f) byFormation.set(a.f.title, (byFormation.get(a.f.title) ?? 0) + 1);
  const topFormation = [...byFormation.entries()].sort((a, b) => b[1] - a[1])[0];
  const oldestPending = pending[0];
  const oldestDays = oldestPending ? Math.max(0, Math.floor((now.getTime() - new Date(oldestPending.e.createdAt).getTime()) / 86_400_000)) : 0;
  const unjustified = [...stats.values()].reduce((s, x) => s + x.unjustified, 0);
  const toPay = invoices.filter((i) => i.payerType === "entreprise" && (i.status === "emise" || i.status === "en_retard"));
  const toPayCents = toPay.reduce((s, i) => s + i.amountCents, 0);
  const lastEval = history.find((h) => h.e.period.startsWith(EVAL_PREFIX));

  const rows = apprentices.map((a) => {
    const st = stats.get(a.l.id);
    const c = contracts.find((x) => x.learnerId === a.l.id);
    const pend = pending.find((p) => p.e.learnerId === a.l.id);
    let end = "—";
    if (c?.trialEndDate && fromYmd(c.trialEndDate) > now) end = `Fin de période d'essai le ${dateCourte(fromYmd(c.trialEndDate))}`;
    else if (c?.endDate) end = `Contrat jusqu'au ${dateCourte(fromYmd(c.endDate))}`;
    let todo: { label: string; tone: Tone; href: string };
    if (pend) todo = { label: `Livret — ${pend.e.period}`, tone: "mauve", href: "/portail/entreprise/livret" };
    else if (st && st.unjustified > 0) todo = { label: `${st.unjustified} absence${st.unjustified > 1 ? "s" : ""} à suivre`, tone: "rouge", href: `/portail/entreprise/assiduite?apprenti=${a.l.id}` };
    else if (c?.status === "a_signer") todo = { label: "Contrat à signer", tone: "roi", href: "/portail/entreprise/contrats" };
    else todo = { label: "À jour", tone: "emeraude", href: `/portail/entreprise/assiduite?apprenti=${a.l.id}` };
    const atCfa = a.l.sessionId ? todaySessions.has(a.l.sessionId) : false;
    return { a, st, end, todo, atCfa };
  });

  return (
    <>
      {header}
      <div className="grid cols-auto-s">
        <Kpi icon={Users} label="Apprentis suivis" value={apprentices.length} foot={topFormation ? `dont ${topFormation[1]} en ${topFormation[0]}` : undefined} />
        <Kpi icon={PenLine} label="Livrets à signer" value={pending.length} tone={pending.length ? "mauve" : undefined}
          foot={pending.length ? `le plus ancien : ${oldestDays} jour${oldestDays > 1 ? "s" : ""}` : "tout est signé"} />
        <Kpi icon={Clock} label="Absences non justifiées" value={unjustified} tone={unjustified ? "rouge" : undefined} foot="signalées par le centre" />
        <Kpi icon={Euro} label="Factures à régler" value={euros(toPayCents)} foot={toPay.length ? `${toPay.length} facture${toPay.length > 1 ? "s" : ""} en attente` : "aucune facture en attente"} />
      </div>

      <Card flush>
        <div className="card-h" style={{ padding: "18px 20px" }}>
          <h2 className="h3">Apprentis suivis</h2>
          <span className="xs muted">Aujourd'hui, {jourLong(now)}</span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Apprenti</th><th>Formation</th><th>Aujourd'hui</th><th>Assiduité</th><th>Fin d'essai / contrat</th><th>À faire</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {rows.map(({ a, st, end, todo, atCfa }) => (
                <tr key={a.l.id}>
                  <td>
                    <div className="row g10">
                      <Avatar name={fullName(a.l)} />
                      <div className="col"><span className="strong">{fullName(a.l)}</span><span className="xs muted">{a.s?.name ?? "Session à venir"}</span></div>
                    </div>
                  </td>
                  <td>{a.f?.title ?? "—"}</td>
                  <td>{atCfa ? <Badge tone="ink">Au CFA</Badge> : <Badge tone="outline">En entreprise</Badge>}</td>
                  <td>
                    {st?.rate != null ? (
                      <div className="row g8">
                        <span className={`progress${st.rate < 0.9 ? " rouge" : " emeraude"}`} style={{ width: 70 }}><span style={{ width: `${Math.round(st.rate * 100)}%` }} /></span>
                        <span className="small num">{pourcent(st.rate)}</span>
                      </div>
                    ) : <span className="small muted">Pas encore de cours</span>}
                  </td>
                  <td className="small muted">{end}</td>
                  <td><Badge tone={todo.tone}>{todo.label}</Badge></td>
                  <td className="r"><Link className="btn btn-sm" href={todo.href}>Ouvrir</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(380px, 100%), 1fr))" }}>
        <Card>
          {oldestPending ? (
            <>
              <div className="card-h">
                <h2 className="h3">Livret à signer — {oldestPending.firstName} {oldestPending.lastName}</h2>
                <Badge tone="mauve">{oldestPending.e.period}</Badge>
              </div>
              <div className="card-sunk col g6">
                <span className="xs muted">Missions décrites par l'apprenti</span>
                <p className="small" style={{ whiteSpace: "pre-wrap" }}>{oldestPending.e.activities ? `« ${oldestPending.e.activities} »` : "L'apprenti n'a pas encore décrit ses missions."}</p>
              </div>
              <LivretSignForm entryId={oldestPending.e.id} learnerName={oldestPending.firstName} defaultComment={oldestPending.e.tutorComment} />
              {pending.length > 1 ? <Link className="small" href="/portail/entreprise/livret">Voir les {pending.length} livrets à signer</Link> : null}
            </>
          ) : (
            <>
              <div className="card-h"><h2 className="h3">Livret d'apprentissage</h2><Badge tone="emeraude">À jour</Badge></div>
              <p className="small muted">Tous les livrets de vos apprentis sont signés. Vous serez prévenu(e) dès qu'une nouvelle période sera à valider.</p>
              <Link className="btn btn-sm" style={{ alignSelf: "flex-start" }} href="/portail/entreprise/livret">Historique des livrets</Link>
            </>
          )}
        </Card>

        <Card>
          <div className="card-h"><h2 className="h3">Évaluation en entreprise</h2>{lastEval ? <Badge tone="outline">Dernière : {dateCourte(lastEval.e.createdAt)}</Badge> : <Badge tone="roi">À faire</Badge>}</div>
          <p className="small muted">Positionnez vos apprentis sur les compétences travaillées en entreprise ce trimestre : Non acquis, En cours, Acquis ou Maîtrisé. Le centre s'en sert pour adapter les cours et préparer les épreuves.</p>
          <Link className="btn btn-primary" style={{ alignSelf: "flex-start" }} href="/portail/entreprise/evaluations"><ClipboardCheck className="i i-sm" aria-hidden="true" />Évaluer un apprenti</Link>
        </Card>

        <Card>
          <div className="card-h"><h2 className="h3">Contrats &amp; aides</h2><Link className="small" href="/portail/entreprise/contrats">Tous les documents</Link></div>
          {contracts.length ? (
            <div className="list">
              {contracts.slice(0, 3).map((c) => {
                const a = apprentices.find((x) => x.l.id === c.learnerId);
                return (
                  <div className="list-item wrap" key={c.id}>
                    <div className="col grow" style={{ minWidth: 200 }}>
                      <span className="small strong">{CONTRACT_TYPES[c.type as keyof typeof CONTRACT_TYPES] ?? "Contrat"} — {a ? fullName(a.l) : ""}</span>
                      <span className="xs muted">{c.depositedAt ? `Déposé le ${dateCourte(c.depositedAt)}${c.funder ? ` · ${c.funder}` : ""}` : c.funder ?? "Financeur à confirmer"}</span>
                    </div>
                    <StatusBadge status={c.status} label={CONTRACT_STATUSES[c.status as keyof typeof CONTRACT_STATUSES]} />
                  </div>
                );
              })}
            </div>
          ) : <p className="small muted">Aucun contrat pour le moment.</p>}
          <Alert tone="roi" icon={Info}>L'aide à l'embauche d'un apprenti est versée chaque mois par l'État, sur la base des déclarations sociales de votre entreprise, selon le barème en vigueur.</Alert>
        </Card>

        <Card>
          <div className="card-h"><h2 className="h3">Factures</h2><span className="xs muted">Reste à charge de l'entreprise</span></div>
          {invoices.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>N°</th><th>Objet</th><th className="r">Montant</th><th>Statut</th></tr></thead>
                <tbody>
                  {invoices.slice(0, 4).map((i) => (
                    <tr key={i.id}>
                      <td className="mono">{i.number}</td>
                      <td>{i.label}</td>
                      <td className="r num">{euros(i.amountCents, { decimals: true })}</td>
                      <td>{i.payerType === "entreprise" ? <StatusBadge status={i.status} label={INVOICE_LABEL[i.status]} /> : <Badge>Pris en charge {i.payerType === "opco" ? "OPCO" : "financeur"}</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="small muted">Aucune facture : les contrats de vos apprentis sont pris en charge par votre OPCO.</p>}
        </Card>
      </div>
      <p className="xs faint">Les informations affichées concernent uniquement les apprentis rattachés à votre compte chez {ctx.org.name}.</p>
    </>
  );
}
