import { PageHeader } from "@/app/app/_components/page-header";
import { param } from "@/lib/pedago/data";
import { PROOF_STATUS_LABEL, qualiopiOverview, SOURCE_HREF, STATE_LABEL, type IndicatorState } from "@/lib/pedago/qualiopi";
import { daysUntil, fmtYmd } from "@/lib/pedago/time";
import { requireOrg } from "@/lib/session";
import { dateCourte, nombre, pourcent } from "@trame/core";
import { complaint, count, db, desc, eq, formation, isNotNull, and, survey, sql } from "@trame/db";
import { Badge, BoostMark, Card, CardHeader, cn, Empty, Kpi, Progress, StatusBadge } from "@trame/ui";
import { CalendarClock, Check, CircleAlert, CircleDashed, Download, ExternalLink, MessageSquareWarning, ShieldCheck, Smile, Trash2, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "../_ui/forms";
import { deleteProof, setProofStatus } from "./actions";
import { AnswerButton, BoostSuggest, ComplaintButton, ProofButton } from "./qualiopi-client";

export const metadata: Metadata = { title: "Qualiopi" };

type SP = Promise<Record<string, string | string[] | undefined>>;

const STATE_TONE: Record<IndicatorState, "emeraude" | "mauve" | "rouge"> = { conforme: "emeraude", a_revoir: "mauve", manquant: "rouge" };
const STATE_ICON = { conforme: Check, a_revoir: CircleDashed, manquant: CircleAlert };
const COMPLAINT_LABEL: Record<string, string> = { ouverte: "Ouverte", en_cours: "En cours", traitee: "Traitée" };
const RESPONDENT: Record<string, string> = { apprenant: "Apprenants", entreprise: "Entreprises", formateur: "Formateurs" };

export default async function QualiopiPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireOrg("staff");
  const sp = await searchParams;
  const vue = ["enquetes", "reclamations"].includes(param(sp, "vue") ?? "") ? param(sp, "vue")! : "indicateurs";
  const etat = (["conforme", "a_revoir", "manquant"] as const).find((s) => s === param(sp, "etat"));
  const ov = await qualiopiOverview(ctx);
  const audit = ctx.tenant.nextAuditAt;
  const auditIn = audit ? daysUntil(audit) : null;
  const expires = ctx.tenant.qualiopiExpiresAt;
  const weakest = ov.views.filter((v) => v.state !== "conforme").sort((a, b) => (a.state === b.state ? a.n - b.n : a.state === "manquant" ? -1 : 1)).slice(0, 3);
  const tabs = [
    { key: "indicateurs", label: "Indicateurs", n: ov.views.length },
    { key: "enquetes", label: "Enquêtes" },
    { key: "reclamations", label: "Réclamations" },
  ];

  return (
    <div className="col g20">
      <PageHeader
        title="Qualiopi"
        breadcrumb={[{ label: "Qualité" }, { label: "Qualiopi" }]}
        subtitle={`Référentiel national qualité · ${ov.views.length} indicateurs applicables (${ov.type === "of" ? "organisme de formation" : ov.type === "cfa" ? "CFA" : "CFA et organisme de formation"})`}
        actions={<a className="btn btn-primary" href="/app/qualiopi/dossier" target="_blank" rel="noreferrer"><Download className="i i-sm" />Dossier d&apos;audit (PDF)</a>}
      />

      <div className="grid cols-auto">
        <Card className="col g8">
          <Kpi icon={ShieldCheck} label="Conformité" value={pourcent(ov.score)} tone={ov.score >= 0.85 ? "emeraude" : ov.score >= 0.6 ? "mauve" : "rouge"} foot={`${ov.conforme} conformes · ${ov.aRevoir} à consolider · ${ov.manquant} sans preuve`} />
          <Progress value={ov.score * 100} tone={ov.score >= 0.85 ? "emeraude" : ov.score >= 0.6 ? "mauve" : "rouge"} />
        </Card>
        <Card>
          <Kpi icon={CalendarClock} label="Prochain audit" value={audit ? (auditIn! >= 0 ? `J−${auditIn}` : "Dépassé") : "—"}
            tone={auditIn !== null && auditIn < 30 ? "rouge" : undefined}
            foot={audit ? `${fmtYmd(audit, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}${expires ? ` · certificat valable jusqu'au ${fmtYmd(expires, { day: "numeric", month: "short", year: "numeric" })}` : ""}` : "Date d'audit à renseigner dans les paramètres"} />
        </Card>
        <section className="boost" aria-labelledby="boost-q" style={{ gridColumn: "span 2" }}>
          <div id="boost-q" className="boost-h"><BoostMark />Priorités avant l&apos;audit</div>
          {weakest.length === 0 ? <span className="small">Tous les indicateurs disposent d&apos;au moins une preuve validée.</span> : (
            <div className="col g8">
              {weakest.map((v) => (
                <div key={v.n} className="col g6" style={{ borderTop: "1px solid var(--mauve-line)", paddingTop: 8 }}>
                  <div className="row between g8">
                    <span className="small"><span className="strong">Indicateur {v.n}</span> · {v.title}</span>
                    <Badge tone={STATE_TONE[v.state]}>{STATE_LABEL[v.state]}</Badge>
                  </div>
                  <BoostSuggest indicator={v.n} />
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <nav className="tabs" aria-label="Vues">
        {tabs.map((t) => (
          <Link key={t.key} href={t.key === "indicateurs" ? "/app/qualiopi" : `/app/qualiopi?vue=${t.key}`} className={cn("tab", vue === t.key && "on")} aria-current={vue === t.key ? "page" : undefined}>
            {t.label}{t.n ? <span className="faint"> {t.n}</span> : null}
          </Link>
        ))}
      </nav>

      {vue === "indicateurs" ? (
        <>
          <div className="grid cols-auto-s">
            {ov.criteria.map((c) => (
              <a key={c.n} href={`#critere-${c.n}`} className="card card-tight col g6" style={{ textDecoration: "none" }}>
                <span className="xs faint strong">Critère {c.n}</span>
                <span className="small strong" style={{ minHeight: 36 }}>{c.title}</span>
                <Progress value={c.score * 100} tone={c.score >= 0.85 ? "emeraude" : c.score >= 0.6 ? "mauve" : "rouge"} />
                <span className="xs muted">{c.conforme} / {c.total} conformes{c.aRevoir ? ` · ${c.aRevoir} à consolider` : ""}</span>
              </a>
            ))}
          </div>

          <div className="row g6 wrap" role="group" aria-label="Filtrer par état">
            <Link href="/app/qualiopi" className={cn("chip", !etat && "on")} aria-current={!etat ? "true" : undefined}>Tous</Link>
            {(["manquant", "a_revoir", "conforme"] as const).map((s) => (
              <Link key={s} href={`/app/qualiopi?etat=${s}`} className={cn("chip", etat === s && "on")} aria-current={etat === s ? "true" : undefined}>
                {STATE_LABEL[s]} <span className="faint">{ov.views.filter((v) => v.state === s).length}</span>
              </Link>
            ))}
          </div>

          {ov.criteria.map((c) => {
            const list = ov.views.filter((v) => v.criterion === c.n && (!etat || v.state === etat));
            if (!list.length) return null;
            return (
              <Card key={c.n} flush id={`critere-${c.n}`}>
                <div style={{ padding: "14px 16px", borderBottom: "1px solid var(--line-2)" }} className="row between g8">
                  <span className="strong">Critère {c.n} · {c.title}</span>
                  <span className="xs faint">{pourcent(c.score)}</span>
                </div>
                {list.map((v) => {
                  const Icon = STATE_ICON[v.state];
                  const src = SOURCE_HREF[v.source];
                  return (
                    <details key={v.n} style={{ borderBottom: "1px solid var(--line-2)" }}>
                      <summary className="row g12" style={{ padding: "12px 16px", cursor: "pointer", listStyle: "none" }}>
                        <span className={`ic-box ic-soft-${STATE_TONE[v.state]}`} style={{ width: 28, height: 28 }}><Icon className="i i-sm" /></span>
                        <span className="num strong" style={{ width: 28 }}>{v.n}</span>
                        <span className="small grow" style={{ minWidth: 0 }}>{v.title}{v.cfa ? <Badge tone="outline" className="xs" >CFA</Badge> : null}</span>
                        <span className="xs faint" style={{ whiteSpace: "nowrap" }}>{v.auto.length + v.manual.length} preuve{v.auto.length + v.manual.length > 1 ? "s" : ""}</span>
                        <Badge tone={STATE_TONE[v.state]} dot>{STATE_LABEL[v.state]}</Badge>
                      </summary>
                      <div className="col g12" style={{ padding: "4px 16px 16px 72px" }}>
                        {v.auto.length ? (
                          <div className="col g6">
                            <span className="xs faint strong">Preuves automatiques (données de trame)</span>
                            {v.auto.map((a) => (
                              <div key={a.title} className="row g8 small">
                                {a.ok ? <Check className="i i-sm c-emeraude" aria-label="Satisfaite" /> : <X className="i i-sm" style={{ color: "var(--rouge)" }} aria-label="Insuffisante" />}
                                <span className="strong">{a.title}</span>
                                <span className="muted grow">{a.detail}</span>
                                {a.href ? <Link href={a.href} className="xs link">Voir</Link> : null}
                              </div>
                            ))}
                          </div>
                        ) : null}
                        <div className="col g6">
                          <span className="xs faint strong">Preuves déposées</span>
                          {v.manual.length === 0 ? <span className="xs faint">Aucune preuve déposée.</span> : v.manual.map((p) => (
                            <div key={p.id} className="row g8 small wrap">
                              <StatusBadge status={p.status} label={PROOF_STATUS_LABEL[p.status] ?? p.status} />
                              <span className="grow" style={{ minWidth: 200 }}>{p.title}<span className="xs faint"> · {p.sourceType === "auto" ? "export" : "manuelle"} · {dateCourte(p.createdAt)}</span></span>
                              {p.url ? <a href={p.url} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm btn-icon" aria-label={`Ouvrir ${p.title}`}><ExternalLink className="i i-sm" /></a> : null}
                              {p.status !== "ok" ? <ActionButton action={setProofStatus.bind(null, p.id, "ok")} variant="ghost" iconOnly title="Valider" icon={<Check className="i i-sm" />} /> : (
                                <ActionButton action={setProofStatus.bind(null, p.id, "a_revoir")} variant="ghost" iconOnly title="Marquer à revoir" icon={<CircleDashed className="i i-sm" />} />
                              )}
                              <ActionButton action={deleteProof.bind(null, p.id)} variant="ghost" iconOnly title="Retirer la preuve" icon={<Trash2 className="i i-sm" />} confirm={{ title: "Retirer cette preuve ?", body: p.title, label: "Retirer", danger: true }} />
                            </div>
                          ))}
                        </div>
                        <div className="row g8 wrap">
                          <ProofButton indicator={v.n} title={v.title} />
                          {src ? <Link href={src.href} className="btn btn-ghost btn-sm">Produire dans {src.label}</Link> : null}
                        </div>
                        {v.state !== "conforme" ? <BoostSuggest indicator={v.n} /> : null}
                      </div>
                    </details>
                  );
                })}
              </Card>
            );
          })}
        </>
      ) : vue === "enquetes" ? <Surveys orgId={ctx.org.id} /> : <Complaints orgId={ctx.org.id} />}
    </div>
  );
}

async function Surveys({ orgId }: { orgId: string }) {
  const [groups, byFormation, comments] = await Promise.all([
    db.select({ respondent: survey.respondent, kind: survey.kind, n: count(), answered: sql<number>`count(${survey.answeredAt})::int`, avg: sql<string | null>`avg(${survey.score})` })
      .from(survey).where(eq(survey.organizationId, orgId)).groupBy(survey.respondent, survey.kind),
    db.select({ title: formation.title, n: sql<number>`count(${survey.answeredAt})::int`, avg: sql<string | null>`avg(${survey.score})` })
      .from(survey).innerJoin(formation, eq(formation.id, survey.formationId)).where(eq(survey.organizationId, orgId)).groupBy(formation.title).orderBy(desc(sql`avg(${survey.score})`)),
    db.select({ comment: survey.comment, score: survey.score, respondent: survey.respondent, kind: survey.kind, at: survey.answeredAt })
      .from(survey).where(and(eq(survey.organizationId, orgId), isNotNull(survey.comment), isNotNull(survey.answeredAt))).orderBy(desc(survey.answeredAt)).limit(8),
  ]);
  const total = groups.reduce((a, g) => a + g.n, 0);
  const answered = groups.reduce((a, g) => a + g.answered, 0);
  const scored = groups.reduce((a, g) => a + (g.avg === null ? 0 : Number(g.avg) * g.answered), 0);
  const mean = answered ? scored / answered : null;
  if (!total) return <Card><Empty icon={Smile} title="Aucune enquête">Les enquêtes de satisfaction à chaud et à froid apparaîtront ici (indicateur 30).</Empty></Card>;
  return (
    <div className="col g16">
      <div className="grid cols-auto">
        <Card><Kpi icon={Smile} label="Satisfaction moyenne" value={mean === null ? "—" : `${nombre(mean, 1)} / 10`} tone={mean !== null && mean >= 7 ? "emeraude" : undefined} foot={`${answered} réponse${answered > 1 ? "s" : ""}`} /></Card>
        <Card><Kpi label="Taux de réponse" value={pourcent(answered / total)} foot={`${answered} sur ${total} enquête${total > 1 ? "s" : ""} envoyée${total > 1 ? "s" : ""}`} /></Card>
        <Card><Kpi label="Enquêtes à froid" value={groups.filter((g) => g.kind === "froid").reduce((a, g) => a + g.answered, 0)} foot="Insertion et utilité perçue (indicateurs 29 et 30)" /></Card>
      </div>
      <div className="split">
        <Card flush>
          <div style={{ padding: "16px 16px 8px" }}><CardHeader title="Par public" /></div>
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Public</th><th>Enquête</th><th className="r">Envoyées</th><th className="r">Réponses</th><th className="r">Taux</th><th className="r">Moyenne</th></tr></thead>
              <tbody>
                {groups.map((g) => (
                  <tr key={`${g.respondent}-${g.kind}`}>
                    <td>{RESPONDENT[g.respondent] ?? g.respondent}</td>
                    <td>{g.kind === "froid" ? "À froid" : "À chaud"}</td>
                    <td className="r num">{g.n}</td>
                    <td className="r num">{g.answered}</td>
                    <td className="r num">{pourcent(g.n ? g.answered / g.n : 0)}</td>
                    <td className="r num strong">{g.avg === null ? "—" : `${nombre(Number(g.avg), 1)} / 10`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHeader title="Par formation" subtitle="Moyenne des réponses" />
          <div className="col g12">
            {byFormation.map((f) => (
              <div key={f.title} className="col g4">
                <div className="row between small"><span className="truncate">{f.title}</span><span className="strong num">{f.avg === null ? "—" : nombre(Number(f.avg), 1)}</span></div>
                <Progress value={f.avg === null ? 0 : Number(f.avg) * 10} tone={f.avg !== null && Number(f.avg) >= 7 ? "emeraude" : "mauve"} />
              </div>
            ))}
          </div>
        </Card>
      </div>
      <Card>
        <CardHeader title="Derniers commentaires" />
        {comments.length === 0 ? <p className="small muted">Aucun commentaire libre.</p> : (
          <div className="list">
            {comments.map((c, i) => (
              <div key={i} className="list-item" style={{ alignItems: "flex-start" }}>
                <Badge tone={c.score !== null && c.score >= 7 ? "emeraude" : c.score !== null && c.score < 5 ? "rouge" : "outline"}>{c.score ?? "—"} / 10</Badge>
                <div className="col grow"><span className="small">{c.comment}</span><span className="xs faint">{RESPONDENT[c.respondent] ?? c.respondent} · {c.kind === "froid" ? "à froid" : "à chaud"} · {dateCourte(c.at)}</span></div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

async function Complaints({ orgId }: { orgId: string }) {
  const list = await db.select().from(complaint).where(eq(complaint.organizationId, orgId)).orderBy(desc(complaint.createdAt));
  const open = list.filter((c) => c.status !== "traitee").length;
  return (
    <div className="col g16">
      <div className="row between wrap g12">
        <div className="row g16 wrap small">
          <span><span className="strong num">{list.length}</span> réclamation{list.length > 1 ? "s" : ""}</span>
          <span><span className="strong num">{open}</span> à traiter</span>
          <span><span className="strong num">{list.filter((c) => c.response).length}</span> avec mesure d&apos;amélioration</span>
        </div>
        <ComplaintButton />
      </div>
      {list.length === 0 ? <Card><Empty icon={MessageSquareWarning} title="Registre vide">Aucune réclamation enregistrée. Le registre reste une preuve attendue par l&apos;auditeur (indicateur 31).</Empty></Card> : (
        <Card flush>
          {list.map((c) => (
            <div key={c.id} className="row g12" style={{ padding: 16, borderBottom: "1px solid var(--line-2)", alignItems: "flex-start" }}>
              <span className={`ic-box ${c.status === "traitee" ? "ic-soft-emeraude" : "ic-soft-rouge"}`}><MessageSquareWarning className="i i-sm" /></span>
              <div className="col g4 grow" style={{ minWidth: 0 }}>
                <div className="row g8 wrap"><span className="strong">{c.subject}</span><StatusBadge status={c.status} label={COMPLAINT_LABEL[c.status] ?? c.status} /></div>
                <span className="xs faint">{c.authorName} · reçue le {dateCourte(c.createdAt)}</span>
                <p className="small" style={{ color: "var(--text-2)" }}>{c.body}</p>
                {c.response ? <div className="card-sunk small"><span className="xs strong faint">Réponse et mesure prise</span><p>{c.response}</p></div> : null}
              </div>
              <AnswerButton c={{ id: c.id, subject: c.subject, status: c.status, response: c.response }} />
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
