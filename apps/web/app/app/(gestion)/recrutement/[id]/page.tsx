import { dateCourte, dateHeure, dateLongue, depuis, FIL_STEPS, filStep, fullName, FUNDINGS, heure, type FilStepKey } from "@trame/core";
import { and, asc, db, desc, document, eq, filEvent, formation, message, trainingSession } from "@trame/db";
import { Avatar, Badge, Card, CardHeader, Fil, StatusBadge } from "@trame/ui";
import {
  Accessibility, Ban, CalendarClock, Check, CheckCircle2, ClipboardList, ExternalLink, FileText, GraduationCap, History, Hourglass,
  Mail, MailWarning, MessageSquare, Save, Send, UserRound, X, Zap,
} from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionError, modulePage } from "@/lib/app/ctx";
import { age, applicationOf, APPLICATION_STATUSES, parseBoostSummary, SOURCE_LABELS, USUAL_DOCUMENTS, type ApplicationStatus } from "@/lib/app/recrutement";
import { ActionButton } from "../../../_components/action-button";
import { ActionForm, SubmitButton } from "../../../_components/action-form";
import { Dialog } from "../../../_components/dialog";
import { PageHeader } from "../../../_components/page-header";
import {
  addMissingDocuments, analyzeApplication, remindMissingDocuments, saveInterview, saveMissingDocuments, saveNeeds, saveTarget, saveTest, setApplicationStatus,
} from "../actions";
import { MoveMenu } from "../_components/move-menu";
import { TargetFields } from "../_components/target-fields";

export const metadata: Metadata = { title: "Fiche candidature" };

const MOVE_OPTIONS = (Object.keys(APPLICATION_STATUSES) as ApplicationStatus[]).map((k) => ({ value: k, label: APPLICATION_STATUSES[k].label }));

/** Valeur d'un champ datetime-local à l'heure de La Réunion (UTC+4). */
function localInput(d: Date | null): string {
  return d ? new Date(d.getTime() + 4 * 3_600_000).toISOString().slice(0, 16) : "";
}

export default async function CandidaturePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await modulePage("recrutement");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  let row: Awaited<ReturnType<typeof applicationOf>>;
  try {
    row = await applicationOf(ctx, id);
  } catch (e) {
    if (e instanceof ActionError) notFound();
    throw e;
  }
  const { a, l, f, s } = row;
  const org = ctx.org.id;
  const [events, docs, msgs, formations, sessions] = await Promise.all([
    db.select().from(filEvent).where(and(eq(filEvent.organizationId, org), eq(filEvent.learnerId, l.id))).orderBy(desc(filEvent.createdAt)),
    db.select({ id: document.id, title: document.title, kind: document.kind, status: document.status, createdAt: document.createdAt }).from(document)
      .where(and(eq(document.organizationId, org), eq(document.learnerId, l.id))).orderBy(desc(document.createdAt)),
    db.select().from(message).where(and(eq(message.organizationId, org), eq(message.threadKey, `learner:${l.id}`))).orderBy(desc(message.createdAt)).limit(5),
    db.select({ id: formation.id, title: formation.title }).from(formation).where(eq(formation.organizationId, org)).orderBy(asc(formation.title)),
    db.select({ id: trainingSession.id, name: trainingSession.name, formationId: trainingSession.formationId, startDate: trainingSession.startDate })
      .from(trainingSession).where(eq(trainingSession.organizationId, org)).orderBy(asc(trainingSession.startDate)),
  ]);

  const name = fullName(l);
  const years = age(l.birthDate);
  const status = a.status as ApplicationStatus;
  const boost = parseBoostSummary(a.boostSummary);
  const missing = a.missingDocuments ?? [];
  const boostExtra = boost.missing.filter((m) => !missing.some((x) => x.toLowerCase() === m.toLowerCase()));
  const otherMissing = missing.filter((m) => !USUAL_DOCUMENTS.includes(m));
  const filDates: Partial<Record<FilStepKey, string>> = {};
  for (const e of [...events].reverse()) filDates[e.toStep as FilStepKey] = dateCourte(e.createdAt);
  const upcoming = a.interviewAt && a.interviewAt.getTime() >= Date.now();

  const remindBody = [
    `Bonjour ${l.firstName},`,
    "",
    `Nous avons bien reçu votre candidature pour la formation ${f.title}.`,
    missing.length
      ? `Pour poursuivre l'étude de votre dossier, il nous manque encore :\n${missing.map((m) => `- ${m}`).join("\n")}`
      : "Pour poursuivre l'étude de votre dossier, merci de vérifier que toutes vos pièces justificatives sont bien déposées.",
    "",
    "Vous pouvez les déposer directement depuis votre espace candidat.",
    "",
    "Bien cordialement,",
    ctx.user.name,
    ctx.org.name,
  ].join("\n");

  return (
    <>
      <PageHeader
        title={name}
        subtitle={<span className="row g8 wrap">{[years != null ? `${years} ans` : null, l.city, l.situation].filter(Boolean).join(" · ") || "Candidature"}<StatusBadge status={status} label={APPLICATION_STATUSES[status]?.label} /></span>}
        breadcrumb={[{ label: "Recrutement", href: "/app/recrutement" }, { label: name }]}
        actions={
          <>
            <Link href={`/app/apprenants/${l.id}`} className="btn"><UserRound className="i i-sm" />Fiche apprenant</Link>
            <MoveMenu id={a.id} current={status} name={name} options={MOVE_OPTIONS} compact={false} />
          </>
        }
      />

      <Card>
        <CardHeader title="Le Fil" subtitle={`Étape actuelle : ${filStep(l.filStep as FilStepKey).label}${l.filAlert && l.filAlertReason ? ` — ${l.filAlertReason}` : ""}`} />
        <Fil current={l.filStep as FilStepKey} alert={l.filAlert} compact dates={filDates} />
      </Card>

      <div className="split-2-1">
        <div className="col g16">
          {/* Boost */}
          <section className="boost" aria-label="Analyse Boost">
            <div className="row between g12 wrap">
              <div className="boost-h"><span className="boost-mark"><Zap className="i" /></span>Adéquation à la formation {f.title}</div>
              {a.score != null ? <span className="display c-mauve" style={{ fontSize: 26, fontWeight: 600 }}>{a.score}<span className="small">/100</span></span> : null}
            </div>
            {a.score != null ? <div className="progress mauve"><span style={{ width: `${a.score}%` }} /></div> : null}
            {boost.summary ? <p className="small" style={{ color: "var(--text-2)" }}>{boost.summary}</p> : (
              <p className="small" style={{ color: "var(--text-2)" }}>Boost n'a pas encore analysé ce dossier. L'analyse résume le profil, propose un score d'adéquation et signale les pièces manquantes.</p>
            )}
            {boost.strengths.length || boost.risks.length ? (
              <div className="grid cols-auto" style={{ gap: 12 }}>
                {boost.strengths.length ? (
                  <div className="col g6 small">
                    <span className="strong" style={{ color: "var(--text)" }}>Points forts</span>
                    {boost.strengths.map((x) => <span key={x} className="row g8" style={{ alignItems: "flex-start", color: "var(--text-2)" }}><Check className="i i-sm c-emeraude" style={{ marginTop: 2 }} />{x}</span>)}
                  </div>
                ) : null}
                {boost.risks.length ? (
                  <div className="col g6 small">
                    <span className="strong" style={{ color: "var(--text)" }}>Points de vigilance</span>
                    {boost.risks.map((x) => <span key={x} className="row g8" style={{ alignItems: "flex-start", color: "var(--text-2)" }}><MailWarning className="i i-sm c-rouge" style={{ marginTop: 2 }} />{x}</span>)}
                  </div>
                ) : null}
              </div>
            ) : null}
            {boost.missing.length ? (
              <div className="col g6 small">
                <span className="strong" style={{ color: "var(--text)" }}>Pièces signalées par Boost</span>
                <div className="row g6 wrap">{boost.missing.map((m) => <span key={m} className="boost-chip">{m}</span>)}</div>
              </div>
            ) : null}
            <div className="row g8 wrap">
              <ActionButton action={analyzeApplication.bind(null, a.id)} className="btn btn-sm btn-mauve">
                <Zap className="i i-sm" />{a.boostSummary ? "Relancer l'analyse" : "Analyser avec Boost"}
              </ActionButton>
              {boostExtra.length ? (
                <ActionButton action={addMissingDocuments.bind(null, a.id, boostExtra)} className="btn btn-sm btn-soft-mauve">
                  Ajouter {boostExtra.length} pièce{boostExtra.length > 1 ? "s" : ""} aux manquants
                </ActionButton>
              ) : null}
            </div>
            <span className="xs faint">Score indicatif calculé à partir du dossier. La décision reste humaine.</span>
          </section>

          {/* Test & entretien */}
          <div className="grid cols-auto" style={{ alignItems: "start" }}>
            <Card>
              <CardHeader title="Test de positionnement" icon={ClipboardList} actions={a.testScore != null ? <Badge tone="ink">{a.testScore} / 20</Badge> : <Badge tone="outline">Non passé</Badge>} />
              {a.testScore != null ? <div className="progress"><span style={{ width: `${(a.testScore / 20) * 100}%` }} /></div> : null}
              <ActionForm action={saveTest} className="row g8" closeOnSuccess={false}>
                <input type="hidden" name="id" value={a.id} />
                <div className="field grow">
                  <label className="label" htmlFor="testScore">Note obtenue (sur 20)</label>
                  <input id="testScore" name="testScore" type="number" min={0} max={20} step={1} className="input" defaultValue={a.testScore ?? ""} />
                </div>
                <SubmitButton className="btn" pendingLabel="…"><Save className="i i-sm" />Enregistrer</SubmitButton>
              </ActionForm>
              {status === "test" ? <span className="xs faint">Une fois la note saisie, la candidature passe à l'étape Entretien.</span> : null}
            </Card>

            <Card>
              <CardHeader title="Entretien" icon={CalendarClock} actions={upcoming ? <Badge tone="roi">À venir</Badge> : a.interviewAt ? <Badge tone="outline">Passé</Badge> : null} />
              {a.interviewAt ? (
                <div className="card-sunk row g12">
                  <span className="ic-box ic-soft-roi"><CalendarClock className="i" /></span>
                  <div className="col g2 grow"><span className="small strong" style={{ textTransform: "capitalize" }}>{dateLongue(a.interviewAt)}, {heure(a.interviewAt)}</span><span className="xs muted">{depuis(a.interviewAt).startsWith("il y a") && !upcoming ? `Entretien passé (${depuis(a.interviewAt)})` : "Heure de La Réunion"}</span></div>
                </div>
              ) : null}
              <ActionForm action={saveInterview} className="col g10" closeOnSuccess={false}>
                <input type="hidden" name="id" value={a.id} />
                <div className="field">
                  <label className="label" htmlFor="interviewAt">{a.interviewAt ? "Déplacer l'entretien" : "Planifier l'entretien"}</label>
                  <input id="interviewAt" name="interviewAt" type="datetime-local" className="input" defaultValue={localInput(a.interviewAt)} />
                </div>
                <div className="field">
                  <label className="label" htmlFor="interviewNote">Compte rendu</label>
                  <textarea id="interviewNote" name="interviewNote" className="textarea" defaultValue={a.interviewNote ?? ""} placeholder="Motivation, projet professionnel, disponibilités…" />
                </div>
                <SubmitButton className="btn" pendingLabel="Enregistrement…"><Save className="i i-sm" />Enregistrer</SubmitButton>
              </ActionForm>
            </Card>
          </div>

          {/* Pièces */}
          <Card>
            <CardHeader
              title="Pièces du dossier"
              icon={FileText}
              subtitle={missing.length ? `${missing.length} pièce${missing.length > 1 ? "s" : ""} manquante${missing.length > 1 ? "s" : ""}` : "Aucune pièce manquante signalée"}
              actions={
                <Dialog title="Relancer par e-mail" description={`Le message est envoyé à ${l.email} et conservé dans la messagerie.`} triggerClassName={missing.length ? "btn btn-sm btn-danger-ghost" : "btn btn-sm"} trigger={<><Send className="i i-sm" />Relancer par e-mail</>}>
                  <ActionForm action={remindMissingDocuments} className="col g12">
                    <input type="hidden" name="id" value={a.id} />
                    <div className="field"><label className="label" htmlFor="r-subject">Objet</label><input id="r-subject" name="subject" className="input" defaultValue={`Votre candidature ${f.title} : pièces à fournir`} /></div>
                    <div className="field"><label className="label" htmlFor="r-body">Message</label><textarea id="r-body" name="body" className="textarea" rows={12} defaultValue={remindBody} /></div>
                    <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Envoi…"><Send className="i i-sm" />Envoyer la relance</SubmitButton></div>
                  </ActionForm>
                </Dialog>
              }
            />
            {docs.length ? (
              <div className="col g6">
                {docs.map((d) => (
                  <div key={d.id} className="row between small g8">
                    <span className="row g8"><CheckCircle2 className="i i-sm c-emeraude" />{d.title}</span>
                    <span className="faint xs">{dateCourte(d.createdAt)}</span>
                  </div>
                ))}
              </div>
            ) : null}
            <ActionForm action={saveMissingDocuments} className="col g10" closeOnSuccess={false}>
              <input type="hidden" name="id" value={a.id} />
              <fieldset className="col g6" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="label" style={{ marginBottom: 6 }}>Pièces manquantes</legend>
                <div className="grid cols-auto" style={{ gap: 6 }}>
                  {USUAL_DOCUMENTS.map((d) => (
                    <label key={d} className="check small" style={missing.includes(d) ? { color: "var(--rouge-ink)" } : undefined}>
                      <input type="checkbox" name="doc" value={d} defaultChecked={missing.includes(d)} />{d}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="field">
                <label className="label" htmlFor="docs">Autres pièces manquantes (une par ligne)</label>
                <textarea id="docs" name="docs" className="textarea" style={{ minHeight: 64 }} defaultValue={otherMissing.join("\n")} />
              </div>
              <div><SubmitButton className="btn" pendingLabel="Enregistrement…"><Save className="i i-sm" />Mettre à jour les pièces</SubmitButton></div>
            </ActionForm>
          </Card>

          {/* Besoins */}
          <Card>
            <CardHeader title="Besoins particuliers" icon={Accessibility} subtitle="Aménagements, mobilité, hébergement, financement…" actions={l.disability ? <Badge tone="mauve">Situation de handicap signalée</Badge> : null} />
            <ActionForm action={saveNeeds} className="col g10" closeOnSuccess={false}>
              <input type="hidden" name="id" value={a.id} />
              <label className="sr-only" htmlFor="needs" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Besoins particuliers</label>
              <textarea id="needs" name="needs" className="textarea" defaultValue={a.needs ?? ""} placeholder="Ex. : tiers-temps aux évaluations, pas de permis (vient en bus depuis Saint-André)…" />
              <div><SubmitButton className="btn" pendingLabel="Enregistrement…"><Save className="i i-sm" />Enregistrer</SubmitButton></div>
            </ActionForm>
            {l.disability ? <span className="xs muted">Le référent handicap de l'espace peut être sollicité pour définir les aménagements.</span> : null}
          </Card>
        </div>

        <div className="col g16">
          {/* Décision */}
          <Card>
            <CardHeader title="Décision" subtitle={status === "admise" ? "Candidature admise." : ["refusee", "desistement"].includes(status) ? "Candidature clôturée." : "Après le test et l'entretien."} />
            <div className="col g8">
              <ActionButton action={setApplicationStatus.bind(null, a.id, "admise")} className="btn btn-emeraude btn-block" disabled={status === "admise"}>
                <Check className="i i-sm" />Admettre
              </ActionButton>
              <div className="row g8">
                <ActionButton action={setApplicationStatus.bind(null, a.id, "liste_attente")} className="btn grow" disabled={status === "liste_attente"}>
                  <Hourglass className="i i-sm" />Liste d'attente
                </ActionButton>
                <ActionButton action={setApplicationStatus.bind(null, a.id, "refusee")} className="btn btn-danger-ghost grow" disabled={status === "refusee"} confirm={`Refuser la candidature de ${name} ?`}>
                  <X className="i i-sm" />Refuser
                </ActionButton>
              </div>
              <ActionButton action={setApplicationStatus.bind(null, a.id, "desistement")} className="btn btn-ghost btn-sm" disabled={status === "desistement"} confirm={`Enregistrer le désistement de ${name} ?`}>
                <Ban className="i i-sm" />Enregistrer un désistement
              </ActionButton>
            </div>
            <span className="xs faint">L'admission fait passer {l.firstName} à l'étape Admission du Fil (preuve Qualiopi).</span>
          </Card>

          {/* Identité */}
          <Card>
            <CardHeader title="Identité" icon={UserRound} />
            <dl className="col g8 small" style={{ margin: 0 }}>
              <Info label="E-mail"><a href={`mailto:${l.email}`}>{l.email}</a></Info>
              <Info label="Téléphone">{l.phone ? <a href={`tel:${l.phone.replace(/\s/g, "")}`}>{l.phone}</a> : "—"}</Info>
              <Info label="Naissance">{l.birthDate ? `${dateCourte(l.birthDate)}${years != null ? ` (${years} ans)` : ""}` : "—"}</Info>
              <Info label="Commune">{l.city ?? "—"}</Info>
              <Info label="Situation">{l.situation ?? "—"}</Info>
              <Info label="Origine">{l.source ? SOURCE_LABELS[l.source] ?? l.source : "—"}</Info>
              <Info label="Financement">{l.funding ? (FUNDINGS as Record<string, string>)[l.funding] ?? l.funding : "—"}</Info>
              <Info label="Reçue le">{dateHeure(a.createdAt)}</Info>
            </dl>
          </Card>

          {/* Formation visée */}
          <Card>
            <CardHeader title="Formation visée" icon={GraduationCap} actions={<Link className="btn btn-ghost btn-sm" href={`/app/catalogue/${f.id}`}><ExternalLink className="i i-sm" />Fiche</Link>} />
            <div className="col g2"><span className="small strong">{f.title}</span><span className="xs muted">{s ? `${s.name} · du ${dateCourte(s.startDate)} au ${dateCourte(s.endDate)}` : "Session non choisie"}</span></div>
            <ActionForm action={saveTarget} className="col g10" closeOnSuccess={false}>
              <input type="hidden" name="id" value={a.id} />
              <TargetFields formations={formations} sessions={sessions} formationId={f.id} sessionId={s?.id ?? null} />
              <div><SubmitButton className="btn btn-sm" pendingLabel="…">Modifier</SubmitButton></div>
            </ActionForm>
          </Card>

          {/* Échanges */}
          <Card>
            <CardHeader title="Échanges" icon={MessageSquare} actions={<Link className="btn btn-ghost btn-sm" href={`/app/messagerie?fil=${encodeURIComponent(`learner:${l.id}`)}`}>Messagerie</Link>} />
            {msgs.length === 0 ? <span className="small muted">Aucun message échangé.</span> : (
              <div className="list">
                {msgs.map((m) => (
                  <div key={m.id} className="list-item" style={{ alignItems: "flex-start" }}>
                    <Avatar name={m.fromName} />
                    <div className="col g2 grow" style={{ minWidth: 0 }}>
                      <span className="row g6 small"><span className="strong truncate">{m.subject ?? m.fromName}</span>{m.channel === "email" ? <Mail className="i i-sm faint" aria-label="E-mail" /> : null}</span>
                      <span className="xs muted" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{m.body}</span>
                      <span className="xs faint">{m.fromName} · {depuis(m.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Historique */}
          <Card>
            <CardHeader title="Historique du Fil" icon={History} />
            {events.length === 0 ? <span className="small muted">Aucun passage d'étape enregistré.</span> : (
              <ol className="col g10" style={{ listStyle: "none", margin: 0, padding: 0 }}>
                {events.slice(0, 8).map((e) => (
                  <li key={e.id} className="row g10" style={{ alignItems: "flex-start" }}>
                    <span className="dot dot-ink" style={{ marginTop: 7 }} />
                    <span className="col g2">
                      <span className="small strong">{FIL_STEPS.find((x) => x.key === e.toStep)?.label ?? e.toStep}</span>
                      <span className="xs muted">{e.note ?? "Passage d'étape"}</span>
                      <span className="xs faint">{dateHeure(e.createdAt)}{e.actorLabel ? ` · ${e.actorLabel}` : ""}</span>
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="row g12" style={{ alignItems: "flex-start" }}>
      <dt className="muted" style={{ width: 96, flex: "none" }}>{label}</dt>
      <dd style={{ margin: 0, minWidth: 0, overflowWrap: "anywhere" }}>{children}</dd>
    </div>
  );
}
