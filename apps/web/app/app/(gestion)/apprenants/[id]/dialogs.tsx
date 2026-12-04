import { FIL_STEPS, FUNDINGS, fullName } from "@trame/core";
import type { learner as learnerTable } from "@trame/db";
import { AlertTriangle, ArrowRightLeft, Mail, Pencil, Plus } from "lucide-react";
import type { LearnerOptions } from "@/lib/app/apprenants";
import { ActionForm, SubmitButton } from "../../../_components/action-form";
import { Dialog } from "../../../_components/dialog";
import { CompanyTutorFields, FormationSessionFields } from "../../../_components/ref-fields";
import { addLearnerNote, moveLearnerTo, sendLearnerMessage, setFilAlert, updateParcours } from "../actions";

type Learner = typeof learnerTable.$inferSelect;

export function MessageComposer({ l, compact }: { l: Learner; compact?: boolean }) {
  return (
    <ActionForm action={sendLearnerMessage.bind(null, l.id)} className="col g10" resetOnSuccess>
      <div className="row g8 wrap">
        <div className="field" style={{ flex: "0 0 180px" }}>
          <label className="label" htmlFor={`ch-${compact ? "c" : "f"}`}>Canal</label>
          <select id={`ch-${compact ? "c" : "f"}`} name="channel" className="select" defaultValue="email">
            <option value="email">E-mail ({l.email})</option>
            <option value="app">Messagerie trame</option>
          </select>
        </div>
        <div className="field grow">
          <label className="label" htmlFor={`sub-${compact ? "c" : "f"}`}>Objet</label>
          <input id={`sub-${compact ? "c" : "f"}`} name="subject" className="input" placeholder="Objet du message (facultatif)" />
        </div>
      </div>
      <div className="field">
        <label className="label" htmlFor={`body-${compact ? "c" : "f"}`}>Message</label>
        <textarea id={`body-${compact ? "c" : "f"}`} name="body" className="textarea" required placeholder={`Bonjour ${l.firstName}, …`} style={{ minHeight: compact ? 90 : 120 }} />
      </div>
      <div className="row g8" style={{ justifyContent: "flex-end" }}>
        <SubmitButton pendingLabel="Envoi…"><Mail className="i i-sm" />Envoyer</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function WriteDialog({ l }: { l: Learner }) {
  return (
    <Dialog trigger={<><Mail className="i i-sm" />Écrire</>} title={`Écrire à ${fullName(l)}`} description="Le message est conservé dans l'historique des échanges de la fiche." width={600}>
      <MessageComposer l={l} compact />
    </Dialog>
  );
}

export function MoveDialog({ l }: { l: Learner }) {
  return (
    <Dialog trigger={<><ArrowRightLeft className="i i-sm" />Changer d'étape</>} title="Changer d'étape sur le Fil" description="Le passage est daté et tracé dans l'historique (preuve Qualiopi)." width={480}>
      <ActionForm action={moveLearnerTo.bind(null, l.id)} className="col g12">
        <div className="field">
          <label className="label" htmlFor="mv-to">Nouvelle étape</label>
          <select id="mv-to" name="to" className="select" defaultValue={l.filStep}>
            {FIL_STEPS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="mv-note">Commentaire (facultatif)</label>
          <input id="mv-note" name="note" className="input" placeholder="Ex. : contrat signé par l'employeur" />
        </div>
        <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…">Enregistrer l'étape</SubmitButton></div>
      </ActionForm>
    </Dialog>
  );
}

export function AlertDialog({ l }: { l: Learner }) {
  return (
    <Dialog
      trigger={<><AlertTriangle className="i i-sm" />{l.filAlert ? "Modifier l'alerte" : "Signaler une alerte"}</>}
      triggerClassName={l.filAlert ? "btn btn-sm btn-danger-ghost" : "btn btn-sm"}
      title={l.filAlert ? "Alerte sur le parcours" : "Signaler une alerte"}
      description="Les parcours en alerte apparaissent en rouge dans Le Fil et sur le tableau de bord."
      width={480}
    >
      <ActionForm action={setFilAlert.bind(null, l.id)} className="col g12">
        <div className="field">
          <label className="label" htmlFor="al-reason">Motif</label>
          <input id="al-reason" name="reason" className="input" defaultValue={l.filAlertReason ?? ""} placeholder="Ex. : 3 absences non justifiées ce mois-ci" maxLength={200} />
        </div>
        <div className="row g8" style={{ justifyContent: "flex-end" }}>
          {l.filAlert ? <SubmitButton className="btn" name="mode" value="lever" pendingLabel="…">Lever l'alerte</SubmitButton> : null}
          <SubmitButton className="btn btn-danger" name="mode" value="poser" pendingLabel="Enregistrement…">{l.filAlert ? "Mettre à jour" : "Poser l'alerte"}</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function ParcoursDialog({ l, options }: { l: Learner; options: LearnerOptions }) {
  return (
    <Dialog trigger={<><Pencil className="i i-sm" />Modifier</>} triggerClassName="btn btn-sm" title="Formation, entreprise et financement" width={620}>
      <ActionForm action={updateParcours.bind(null, l.id)} className="col g12">
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <FormationSessionFields
            prefix="pc" formations={options.formations} sessions={options.sessions} formationId={l.formationId} sessionId={l.sessionId}
            labels={{ session: "Session / promotion" }} sessionHint="La session doit appartenir à la formation choisie."
          />
        </div>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <CompanyTutorFields
            prefix="pc" companies={options.companies} tutors={options.tutors.map((t) => ({ id: t.id, name: fullName(t), companyId: t.companyId }))}
            companyId={l.companyId} tutorId={l.tutorId} labels={{ company: "Entreprise d'accueil" }}
          />
        </div>
        <div className="field">
          <label className="label" htmlFor="pc-funding">Financement</label>
          <select id="pc-funding" name="funding" className="select" defaultValue={l.funding ?? ""}>
            <option value="">À définir</option>
            {Object.entries(FUNDINGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton></div>
      </ActionForm>
    </Dialog>
  );
}

export function NoteForm({ learnerId }: { learnerId: string }) {
  return (
    <ActionForm action={addLearnerNote.bind(null, learnerId)} className="col g8" resetOnSuccess>
      <label className="label" htmlFor="note-new" style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)" }}>Nouvelle note interne</label>
      <textarea id="note-new" name="note" className="textarea" placeholder="Ajouter une note interne (visible par l'équipe uniquement)…" style={{ minHeight: 70 }} maxLength={1000} required />
      <div className="row" style={{ justifyContent: "flex-end" }}><SubmitButton className="btn btn-sm btn-primary" pendingLabel="Ajout…"><Plus className="i i-sm" />Ajouter la note</SubmitButton></div>
    </ActionForm>
  );
}

export function AmenagementDialog({ learnerId }: { learnerId: string }) {
  return (
    <Dialog trigger={<><Plus className="i i-sm" />Aménagement</>} triggerClassName="btn btn-sm" title="Ajouter un aménagement" description="Tiers-temps, poste adapté, supports agrandis… Visible par l'équipe uniquement." width={480}>
      <ActionForm action={addLearnerNote.bind(null, learnerId)} className="col g12">
        <input type="hidden" name="kind" value="amenagement" />
        <div className="field">
          <label className="label" htmlFor="am-note">Aménagement</label>
          <input id="am-note" name="note" className="input" required maxLength={300} placeholder="Ex. : tiers-temps aux évaluations écrites" />
        </div>
        <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton></div>
      </ActionForm>
    </Dialog>
  );
}
