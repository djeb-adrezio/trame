"use client";
/** Briques interactives de la page Sécurité : filtres, champs des drapeaux, actions. */
import { CloudLightning, Plus, Trash2, X } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { ConfirmButton, FormModal, type Result } from "@/components/ui";

/** Liste déroulante qui soumet son formulaire GET à chaque changement. */
export function AutoSelect({ name, label, value, options, width = 170 }: { name: string; label: string; value: string; options: { value: string; label: string }[]; width?: number }) {
  return (
    <select name={name} aria-label={label} defaultValue={value} className="select" style={{ width, height: 32 }}
      onChange={(e) => e.currentTarget.form?.requestSubmit()}>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

type Org = { id: string; name: string };

/** Champs communs d'un drapeau : description, activation, déploiement, ciblage. */
function FlagFields({ orgs, initial }: { orgs: Org[]; initial?: { description: string; enabled: boolean; rollout: number; orgIds: string[] } }) {
  const id = useId();
  const [rollout, setRollout] = useState(initial?.rollout ?? 0);
  const [selected, setSelected] = useState<string[]>(initial?.orgIds ?? []);
  const [filter, setFilter] = useState("");
  // Champs contrôlés : React 19 réinitialise les formulaires après une action, même en cas d'erreur.
  const [description, setDescription] = useState(initial?.description ?? "");
  const [enabled, setEnabled] = useState(initial?.enabled ?? false);
  const shown = useMemo(() => orgs.filter((o) => o.name.toLowerCase().includes(filter.trim().toLowerCase())), [orgs, filter]);
  const unknown = selected.filter((s) => !orgs.some((o) => o.id === s));
  return (
    <>
      <div className="field">
        <label className="label" htmlFor={`${id}-desc`}>Description</label>
        <input id={`${id}-desc`} name="description" className="input" required minLength={3} maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Ex. Nouveau tableau de bord Qualiopi" />
      </div>
      <label className="check small"><input type="checkbox" name="enabled" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />Drapeau actif</label>
      <div className="field">
        <div className="row between"><label className="label" htmlFor={`${id}-rollout`}>Déploiement progressif</label><span className="small num strong" aria-live="polite">{rollout} %</span></div>
        <input id={`${id}-rollout`} type="range" name="rollout" min={0} max={100} step={5} value={rollout} onChange={(e) => setRollout(Number(e.target.value))} style={{ width: "100%", accentColor: "var(--mauve)" }}
          aria-valuetext={`${rollout} % des espaces`} />
        <span className="hint">0 % avec des espaces ciblés = bêta réservée à ces espaces · 100 % = tous les espaces.</span>
      </div>
      <fieldset className="field" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label row between" style={{ width: "100%" }}><span>Espaces ciblés</span><span className="xs faint">{selected.length} sélectionné{selected.length > 1 ? "s" : ""}</span></legend>
        {orgs.length > 6 ? <input className="input" style={{ height: 32 }} placeholder="Filtrer les espaces…" aria-label="Filtrer les espaces" value={filter} onChange={(e) => setFilter(e.target.value)} /> : null}
        <div className="col g6" style={{ maxHeight: 180, overflowY: "auto", padding: "6px 2px" }}>
          {shown.map((o) => (
            <label key={o.id} className="check small">
              <input type="checkbox" name="orgIds" value={o.id} checked={selected.includes(o.id)}
                onChange={(e) => setSelected((l) => (e.target.checked ? [...l, o.id] : l.filter((x) => x !== o.id)))} />
              {o.name}
            </label>
          ))}
          {!shown.length ? <span className="xs faint">Aucun espace ne correspond.</span> : null}
          {/* Espaces filtrés mais déjà cochés : conservés dans l'envoi */}
          {selected.filter((s) => !shown.some((o) => o.id === s) && !unknown.includes(s)).map((s) => <input key={s} type="hidden" name="orgIds" value={s} />)}
        </div>
        {unknown.length ? <span className="hint c-rouge">{unknown.length} espace(s) ciblé(s) n’existent plus et seront retirés à l’enregistrement.</span> : null}
      </fieldset>
    </>
  );
}

export function NewFlagButton({ action, orgs }: { action: (fd: FormData) => Promise<Result>; orgs: Org[] }) {
  const id = useId();
  const [key, setKey] = useState("");
  return (
    <FormModal trigger="Nouveau drapeau" triggerIcon={Plus} title="Nouveau drapeau de fonctionnalité" description="Les clés « auto_… » sont réservées aux automatisations." action={action} submitLabel="Créer le drapeau">
      <div className="field">
        <label className="label" htmlFor={`${id}-key`}>Clé</label>
        <input id={`${id}-key`} name="key" className="input mono" required value={key} onChange={(e) => setKey(e.target.value.toLowerCase())} pattern="[a-z][a-z0-9_]{2,47}" maxLength={48} placeholder="tableau_qualiopi" autoComplete="off" spellCheck={false}
          title="3 à 48 caractères : lettres minuscules, chiffres et _ ; commence par une lettre." />
        <span className="hint">Utilisée dans le code : lettres minuscules, chiffres et « _ ». Elle ne pourra plus être modifiée.</span>
      </div>
      <FlagFields orgs={orgs} />
    </FormModal>
  );
}

export function EditFlagButton({ action, orgs, flag }: { action: (fd: FormData) => Promise<Result>; orgs: Org[]; flag: { key: string; description: string; enabled: boolean; rollout: number; orgIds: string[] } }) {
  return (
    <FormModal trigger="Modifier" title={<>Modifier <span className="mono">{flag.key}</span></>} action={action} submitLabel="Enregistrer">
      <FlagFields orgs={orgs} initial={flag} />
    </FormModal>
  );
}

export function DeleteFlagButton({ action, flagKey }: { action: () => Promise<Result>; flagKey: string }) {
  return (
    <ConfirmButton action={action} variant="danger-ghost" icon={Trash2} iconOnly ariaLabel={`Supprimer le drapeau ${flagKey}`} title="Supprimer ce drapeau ?"
      body="Le code qui le consulte le considérera comme désactivé. Cette suppression est définitive." typeToConfirm={flagKey} confirmLabel="Supprimer définitivement" />
  );
}

export function RevokeButton({ action, who }: { action: () => Promise<Result>; who: string }) {
  return (
    <ConfirmButton action={action} variant="danger-ghost" icon={X} title="Révoquer cette session ?" body={`${who} sera déconnecté de cet appareil immédiatement.`} confirmLabel="Révoquer">
      Révoquer
    </ConfirmButton>
  );
}

export function TriggerCycloneButton({ action }: { action: (fd: FormData) => Promise<Result> }) {
  const id = useId();
  const [level, setLevel] = useState("pre_alerte");
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  return (
    <FormModal trigger="Déclencher une alerte" triggerIcon={CloudLightning} triggerVariant="danger" title="Déclencher une alerte cyclonique"
      description="Un bandeau rouge sera affiché dans la console et dans tous les espaces jusqu’à la levée de l’alerte." action={action} submitLabel="Déclencher l’alerte" submitVariant="danger">
      <div className="field">
        <label className="label" htmlFor={`${id}-level`}>Niveau</label>
        <select id={`${id}-level`} name="level" className="select" value={level} onChange={(e) => setLevel(e.target.value)} required>
          <option value="pre_alerte">Pré-alerte</option>
          <option value="orange">Alerte orange</option>
          <option value="rouge">Alerte rouge</option>
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor={`${id}-name`}>Nom du cyclone <span className="faint">(facultatif)</span></label>
        <input id={`${id}-name`} name="name" className="input" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex. Belal" autoComplete="off" />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${id}-msg`}>Message affiché</label>
        <textarea id={`${id}-msg`} name="message" className="textarea" required value={message} onChange={(e) => setMessage(e.target.value)} minLength={10} maxLength={300} rows={3}
          placeholder="Ex. Alerte orange : cours en présentiel suspendus, bascule à distance." />
      </div>
      <label className="check small"><input type="checkbox" name="confirm" required />Je confirme l’affichage de ce bandeau dans tous les espaces.</label>
    </FormModal>
  );
}

export function LiftCycloneButton({ action, label }: { action: () => Promise<Result>; label: string }) {
  return (
    <ConfirmButton action={action} variant="default" title="Lever l’alerte cyclonique ?" body={`${label} sera levée et le bandeau disparaîtra de tous les espaces.`} confirmLabel="Lever l’alerte" confirmVariant="primary">
      Lever l’alerte
    </ConfirmButton>
  );
}
