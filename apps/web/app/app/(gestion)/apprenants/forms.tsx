import { COMMUNES_REUNION, FIL_STEPS, FUNDINGS } from "@trame/core";
import type { learner as learnerTable } from "@trame/db";
import { Plus } from "lucide-react";
import { SITUATIONS, SOURCES, type LearnerOptions } from "@/lib/app/apprenants";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { Dialog } from "../../_components/dialog";
import { createLearner, updateIdentity } from "./actions";

type Learner = typeof learnerTable.$inferSelect;

/** Champs d'identité communs (création et modification). */
export function IdentityFields({ l }: { l?: Partial<Learner> }) {
  return (
    <>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="field"><label className="label" htmlFor="firstName">Prénom</label><input id="firstName" name="firstName" className="input" required defaultValue={l?.firstName ?? ""} autoComplete="off" /></div>
        <div className="field"><label className="label" htmlFor="lastName">Nom</label><input id="lastName" name="lastName" className="input" required defaultValue={l?.lastName ?? ""} autoComplete="off" /></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="field"><label className="label" htmlFor="email">E-mail</label><input id="email" name="email" type="email" className="input" required defaultValue={l?.email ?? ""} autoComplete="off" /></div>
        <div className="field"><label className="label" htmlFor="phone">Téléphone</label><input id="phone" name="phone" type="tel" className="input" placeholder="0692 00 00 00" defaultValue={l?.phone ?? ""} /></div>
      </div>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="field"><label className="label" htmlFor="birthDate">Date de naissance</label><input id="birthDate" name="birthDate" type="date" className="input" defaultValue={l?.birthDate ?? ""} /></div>
        <div className="field">
          <label className="label" htmlFor="city">Commune</label>
          <input id="city" name="city" className="input" list="communes-reunion" defaultValue={l?.city ?? ""} />
          <datalist id="communes-reunion">{COMMUNES_REUNION.map((c) => <option key={c.name} value={c.name} />)}</datalist>
        </div>
      </div>
      <div className="field"><label className="label" htmlFor="address">Adresse</label><input id="address" name="address" className="input" defaultValue={l?.address ?? ""} /></div>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="field">
          <label className="label" htmlFor="situation">Situation</label>
          <select id="situation" name="situation" className="select" defaultValue={l?.situation ?? ""}>
            <option value="">Non renseignée</option>
            {SITUATIONS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="field">
          <label className="label" htmlFor="source">Origine du contact</label>
          <select id="source" name="source" className="select" defaultValue={l?.source ?? ""}>
            <option value="">Non renseignée</option>
            {Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>
      <label className="check"><input type="checkbox" name="disability" defaultChecked={!!l?.disability} />Situation de handicap déclarée (accompagnement par le référent handicap)</label>
    </>
  );
}

export function NewLearnerDialog({ options, label = "Ajouter une personne" }: { options: LearnerOptions; label?: string }) {
  return (
    <Dialog
      trigger={<><Plus className="i i-sm" />{label}</>}
      triggerClassName="btn btn-primary"
      title="Nouvelle fiche apprenant"
      description="Une seule fiche suivra cette personne sur tout le Fil, du premier contact au diplôme."
      width={620}
    >
      <ActionForm action={createLearner} className="col g12">
        <IdentityFields />
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div className="field">
            <label className="label" htmlFor="nl-step">Étape du Fil</label>
            <select id="nl-step" name="filStep" className="select" defaultValue="preinscription">
              {FIL_STEPS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="nl-funding">Financement envisagé</label>
            <select id="nl-funding" name="funding" className="select" defaultValue="">
              <option value="">À définir</option>
              {Object.entries(FUNDINGS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
        </div>
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div className="field">
            <label className="label" htmlFor="nl-formation">Formation</label>
            <select id="nl-formation" name="formationId" className="select" defaultValue="">
              <option value="">À définir</option>
              {options.formations.map((f) => <option key={f.id} value={f.id}>{f.title}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="nl-session">Session</label>
            <select id="nl-session" name="sessionId" className="select" defaultValue="">
              <option value="">À définir</option>
              {options.formations.map((f) => {
                const ss = options.sessions.filter((s) => s.formationId === f.id);
                return ss.length ? <optgroup key={f.id} label={f.title}>{ss.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</optgroup> : null;
              })}
            </select>
          </div>
        </div>
        <div className="row g8" style={{ justifyContent: "flex-end" }}>
          <SubmitButton pendingLabel="Création…">Créer la fiche</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}

export function EditIdentityDialog({ l }: { l: Learner }) {
  return (
    <Dialog trigger="Modifier" triggerClassName="btn btn-sm" title="Modifier l'identité" width={620}>
      <ActionForm action={updateIdentity.bind(null, l.id)} className="col g12">
        <IdentityFields l={l} />
        <div className="row g8" style={{ justifyContent: "flex-end" }}>
          <SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
