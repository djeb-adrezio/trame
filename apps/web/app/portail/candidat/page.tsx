import { dateCourte, depuis, heure, initiales, type FilStepKey } from "@trame/core";
import { Badge, Empty, Fil } from "@trame/ui";
import { Briefcase, CalendarClock, CalendarPlus, CircleCheck, ClipboardList, FileUp, MessageSquare, PartyPopper } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { getThread } from "@/lib/public/messages";
import { getMyLearner } from "@/lib/public/portal-data";
import { jourLong, jourMoisAnnee } from "@/lib/public/time";
import { requireOrg } from "@/lib/session";
import { Flash, NoLearner, sp } from "../apprenant/_lib/blocks";
import { SubmitButton } from "../apprenant/_lib/ui";
import { requestFromCentre } from "./actions";
import { APP_STATUS, dossierNumber, myApplications, myFilEvents, openOffers, STEP_DONE_LABEL } from "./_lib/data";

export const metadata: Metadata = { title: { absolute: "Ma candidature · Espace candidat · trame" } };

export default async function CandidatHome({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrg(["candidat"]);
  const me = await getMyLearner(ctx);
  if (!me) return <><h1 className="h1">Ma candidature</h1><NoLearner what="candidat" /></>;
  const q = await searchParams;
  const [apps, events, thread, offers] = await Promise.all([
    myApplications(ctx, me), myFilEvents(ctx, me), getThread(ctx.org.id, `learner:${me.learner.id}`), openOffers(ctx),
  ]);
  const app = apps[0];
  const l = me.learner;

  // Dates du Fil
  const dates: Partial<Record<FilStepKey, string>> = { decouverte: dateCourte(l.createdAt) };
  for (const e of events) dates[e.toStep as FilStepKey] = dateCourte(e.createdAt);

  const status = app ? APP_STATUS[app.a.status] ?? { label: app.a.status, tone: "neutral" as const } : null;
  const missing = app?.a.missingDocuments ?? [];
  const interview = app?.a.interviewAt && new Date(app.a.interviewAt).getTime() > Date.now() - 3600_000 ? app.a.interviewAt : null;
  const fresh = app && Date.now() - new Date(app.a.createdAt).getTime() < 3 * 86_400_000;
  const staffMsgs = thread.filter((m) => m.fromUserId !== ctx.user.id);
  const lastStaff = staffMsgs[staffMsgs.length - 1];
  const myOffers = offers.filter((o) => o.o.formationId && o.o.formationId === app?.a.formationId);
  const shownOffers = (myOffers.length ? myOffers : offers).slice(0, 3);

  type Todo = { key: string; node: ReactNode };
  const todos: Todo[] = [];
  if (missing.length) todos.push({
    key: "pieces",
    node: (
      <article className="card" style={{ flexDirection: "row", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
        <span className="ic-box ic-soft-rouge"><FileUp className="i" aria-hidden="true" /></span>
        <div className="col g2 grow" style={{ minWidth: 220 }}><span className="strong">Compléter mes pièces</span><span className="small muted">Il manque : {missing.join(", ")}.</span></div>
        <Link className="btn" href="/portail/candidat/pieces">Déposer {missing.length > 1 ? "les documents" : "le document"}</Link>
      </article>
    ),
  });
  if (app?.a.status === "test") todos.push({
    key: "test",
    node: (
      <article className="card" style={{ flexDirection: "row", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
        <span className="ic-box ic-soft-mauve"><ClipboardList className="i" aria-hidden="true" /></span>
        <div className="col g2 grow" style={{ minWidth: 220 }}><span className="strong">Passer le test de positionnement</span><span className="small muted">Français, logique et culture du métier · environ 30 minutes. L'équipe d'admission vous transmet le lien.</span></div>
        <form action={requestFromCentre.bind(null, "test")}><SubmitButton className="btn btn-primary">Recevoir le lien du test</SubmitButton></form>
      </article>
    ),
  });
  if (interview) todos.push({
    key: "entretien",
    node: (
      <article className="card">
        <div className="row g16 wrap" style={{ alignItems: "center" }}>
          <span className="ic-box ic-soft-roi"><CalendarClock className="i" aria-hidden="true" /></span>
          <div className="col g2 grow" style={{ minWidth: 220 }}>
            <span className="strong">Entretien de motivation prévu</span>
            <span className="small muted">{jourLong(interview)} à {heure(interview)}{me.site?.name ? ` · ${me.site.name}` : app?.site?.name ? ` · ${app.site.name}` : ""} · environ 30 minutes</span>
          </div>
        </div>
        <div className="row g8 wrap">
          <a className="btn btn-primary btn-sm" href="/portail/candidat/entretien/ics"><CalendarPlus className="i i-sm" aria-hidden="true" />Ajouter à mon agenda</a>
          <form action={requestFromCentre.bind(null, "entretien")}><SubmitButton className="btn btn-sm">Demander un autre créneau</SubmitButton></form>
        </div>
      </article>
    ),
  });
  if (app?.a.status === "admise") todos.push({
    key: "admise",
    node: (
      <article className="card" style={{ flexDirection: "row", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
        <span className="ic-box ic-soft-emeraude"><PartyPopper className="i" aria-hidden="true" /></span>
        <div className="col g2 grow" style={{ minWidth: 220 }}><span className="strong">Vous êtes admis·e : trouvez votre entreprise</span><span className="small muted">Consultez les offres d'alternance des entreprises partenaires du centre.</span></div>
        <Link className="btn btn-primary" href="/portail/candidat/offres">Voir les offres</Link>
      </article>
    ),
  });

  return (
    <>
      <Flash ok={sp(q.ok)} erreur={sp(q.erreur)} messages={{
        test: "Demande envoyée : l'équipe d'admission vous transmet le lien du test.",
        entretien: "Demande envoyée : l'équipe d'admission vous proposera un autre créneau.",
        rappel: "Demande de rappel envoyée.",
      }} />
      {fresh && !sp(q.ok) ? (
        <div className="alert alert-ink" role="status">
          <span className="ic-box" style={{ background: "#fff", color: "#0A0A0B", width: 26, height: 26, borderRadius: 8 }}><CircleCheck className="i i-sm" aria-hidden="true" /></span>
          <div className="col g2 grow">
            <span className="alert-t">Pré-inscription bien reçue, {l.firstName}.</span>
            <span className="small" style={{ opacity: 0.8 }}>Votre dossier porte le numéro <span className="mono">{dossierNumber(app!.a.id, app!.a.createdAt)}</span>. Suivez ici chaque étape de votre candidature.</span>
          </div>
        </div>
      ) : null}

      <div className="page-h">
        <div className="col g4">
          <span className="eyebrow">{app ? [app.f.title, app.s?.name, app.site?.city].filter(Boolean).join(" · ") : ctx.org.name}</span>
          <h1 className="h1">Suivi de ma candidature</h1>
        </div>
        {status ? <Badge tone={status.tone} dot>{status.label}</Badge> : null}
      </div>

      <div className="card">
        <Fil current={l.filStep as FilStepKey} alert={l.filAlert} dates={dates} />
        {l.filAlert && l.filAlertReason ? <span className="small c-rouge">{l.filAlertReason}</span> : null}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "flex-start" }}>
        <div style={{ flex: "999 1 560px", minWidth: 0, display: "flex", flexDirection: "column", gap: 16 }}>
          <h2 className="h3">À faire maintenant <span className="faint" style={{ fontWeight: 500 }}>· {todos.length} action{todos.length > 1 ? "s" : ""}</span></h2>
          {todos.length ? todos.map((t) => <div key={t.key}>{t.node}</div>) : (
            <div className="alert alert-emeraude" role="status">
              <CircleCheck className="i" aria-hidden="true" />
              <div className="col g2"><span className="alert-t">Rien à faire pour l'instant</span><span className="small">Votre dossier est complet : l'équipe d'admission l'étudie et revient vers vous rapidement.</span></div>
            </div>
          )}

          {!app ? <Empty icon={ClipboardList} title="Aucune candidature en cours">Pré-inscrivez-vous depuis le catalogue de formations du centre pour démarrer votre dossier.</Empty> : null}

          <section className="card" aria-labelledby="offres-titre">
            <div className="card-h"><h2 className="h3" id="offres-titre">Offres d'alternance {myOffers.length ? "pour votre formation" : "du centre"}</h2><Link className="small" href="/portail/candidat/offres">Voir toutes les offres</Link></div>
            {shownOffers.length ? (
              <div className="list">
                {shownOffers.map((o) => (
                  <div key={o.o.id} className="list-item wrap">
                    <span className="avatar avatar-sq" aria-hidden="true">{initiales(o.c.name)}</span>
                    <div className="col grow" style={{ minWidth: 200 }}><span className="strong small">{o.o.title}</span><span className="xs muted">{o.c.name}{o.o.city ? ` · ${o.o.city}` : ""}{o.o.startDate ? ` · dès le ${jourMoisAnnee(o.o.startDate)}` : ""}</span></div>
                    {o.o.formationId && o.o.formationId === app?.a.formationId ? <Badge tone="mauve">Votre formation</Badge> : null}
                    <Link className="btn btn-sm" href={`/portail/candidat/offres#offre-${o.o.id}`}>Voir l'offre</Link>
                  </div>
                ))}
              </div>
            ) : <Empty icon={Briefcase} title="Pas d'offre ouverte">Les offres des entreprises partenaires apparaîtront ici.</Empty>}
          </section>
        </div>

        <aside style={{ flex: "1 1 300px", maxWidth: 380, display: "flex", flexDirection: "column", gap: 16 }} aria-label="Informations complémentaires">
          {app ? (
            <div className="card">
              <span className="eyebrow">Mon dossier</span>
              <div className="col g6 small">
                <div className="row between g8"><span className="muted">Numéro</span><span className="mono">{dossierNumber(app.a.id, app.a.createdAt)}</span></div>
                <div className="row between g8"><span className="muted">Formation</span><span className="strong" style={{ textAlign: "right" }}>{app.f.title}</span></div>
                {app.s ? <div className="row between g8"><span className="muted">Rentrée</span><span>{jourMoisAnnee(app.s.startDate)}</span></div> : null}
                <div className="row between g8"><span className="muted">Déposé le</span><span>{dateCourte(app.a.createdAt)}</span></div>
              </div>
            </div>
          ) : null}
          <div className="card">
            <span className="eyebrow">Historique</span>
            <ol className="col" style={{ margin: 0, padding: 0, listStyle: "none" }}>
              {[...events].reverse().map((e) => (
                <li key={e.id} className="row g10" style={{ alignItems: "flex-start", padding: "8px 0" }}>
                  <span className="dot dot-ink" style={{ marginTop: 7 }} aria-hidden="true" />
                  <div className="col"><span className="small">{STEP_DONE_LABEL[e.toStep] ?? e.toStep}{e.note ? ` — ${e.note}` : ""}</span><span className="xs faint">{dateCourte(e.createdAt)}{e.actorLabel ? ` · ${e.actorLabel}` : ""}</span></div>
                </li>
              ))}
              {missing.length ? (
                <li className="row g10" style={{ alignItems: "flex-start", padding: "8px 0" }}>
                  <span className="dot dot-rouge" style={{ marginTop: 7 }} aria-hidden="true" />
                  <div className="col"><span className="small">Pièce{missing.length > 1 ? "s" : ""} manquante{missing.length > 1 ? "s" : ""} : {missing.join(", ")}</span><span className="xs faint">À déposer</span></div>
                </li>
              ) : null}
              <li className="row g10" style={{ alignItems: "flex-start", padding: "8px 0" }}>
                <span className="dot dot-mute" style={{ marginTop: 7 }} aria-hidden="true" />
                <div className="col"><span className="small">Fiche créée</span><span className="xs faint">{dateCourte(l.createdAt)}</span></div>
              </li>
            </ol>
          </div>
          <div className="card">
            <span className="eyebrow">Votre interlocuteur</span>
            {lastStaff ? (
              <>
                <div className="row g12"><span className="avatar avatar-lg" aria-hidden="true">{initiales(lastStaff.fromName)}</span><div className="col"><span className="strong">{lastStaff.fromName}</span><span className="small muted">Équipe d'admission · {depuis(lastStaff.createdAt)}</span></div></div>
                <div className="card-sunk small" style={{ whiteSpace: "pre-wrap" }}>« {lastStaff.body} »</div>
              </>
            ) : (
              <div className="row g12"><span className="avatar avatar-lg avatar-ink" aria-hidden="true">{initiales(ctx.org.name)}</span><div className="col"><span className="strong">Équipe d'admission</span><span className="small muted">{ctx.org.name}</span></div></div>
            )}
            <Link className="btn btn-block" href="/portail/candidat/messages"><MessageSquare className="i i-sm" aria-hidden="true" />{lastStaff ? "Répondre" : "Écrire à l'équipe"}</Link>
            <form action={requestFromCentre.bind(null, "rappel")}><SubmitButton className="btn btn-ghost btn-block btn-sm">Être rappelé·e</SubmitButton></form>
          </div>
        </aside>
      </div>
    </>
  );
}
