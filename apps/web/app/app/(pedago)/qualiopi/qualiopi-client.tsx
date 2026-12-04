"use client";

import { BoostMark, buttonClass, Spinner } from "@trame/ui";
import { Check, MessageSquarePlus, Plus, Reply, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { FormModal } from "../_ui/forms";
import { useToast } from "../_ui/toaster";
import { addProof, answerComplaint, createComplaint, suggestProofs } from "./actions";

/** Ajout d'une preuve manuelle sur un indicateur. */
export function ProofButton({ indicator, title }: { indicator: number; title: string }) {
  return (
    <FormModal
      label="Ajouter une preuve"
      icon={<Plus className="i i-sm" />}
      variant="ghost"
      size="sm"
      title={`Indicateur ${indicator}`}
      description={title}
      action={addProof}
      submitLabel="Ajouter"
      width={540}
    >
      <input type="hidden" name="indicator" value={indicator} />
      <label className="field">
        <span className="label">Preuve</span>
        <input name="title" className="input" required minLength={3} maxLength={200} placeholder="Compte rendu du conseil de perfectionnement 2026" data-autofocus />
      </label>
      <label className="field">
        <span className="label">Lien (facultatif)</span>
        <input name="url" className="input" placeholder="https://… ou /app/documents" />
        <span className="hint xs faint">Lien vers le document (espace de stockage, page de trame…).</span>
      </label>
      <fieldset className="row g12 wrap" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>État</legend>
        <label className="check small"><input type="radio" name="status" value="ok" defaultChecked /> Validée</label>
        <label className="check small"><input type="radio" name="status" value="a_revoir" /> À revoir</label>
        <label className="check small"><input type="radio" name="status" value="manquant" /> À produire</label>
      </fieldset>
    </FormModal>
  );
}

type Suggestion = { title: string; why: string };

/** Suggestions de preuves par Boost, ajoutables en un clic comme « à produire ». */
export function BoostSuggest({ indicator }: { indicator: number }) {
  const [items, setItems] = useState<Suggestion[] | null>(null);
  const [boost, setBoost] = useState(false);
  const [added, setAdded] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const push = useToast();
  const router = useRouter();
  const ask = () => start(async () => {
    const res = await suggestProofs(indicator);
    if (!res?.ok) { push({ tone: "error", title: res?.message ?? "Suggestions indisponibles." }); return; }
    const data = res.data as { suggestions: Suggestion[]; boost: boolean };
    setItems(data.suggestions);
    setBoost(data.boost);
  });
  const keep = (s: Suggestion) => start(async () => {
    const fd = new FormData();
    fd.set("indicator", String(indicator));
    fd.set("title", s.title);
    fd.set("status", "manquant");
    fd.set("sourceRef", boost ? "boost" : "suggestion");
    const res = await addProof(null, fd);
    push({ tone: res?.ok ? "success" : "error", title: res?.message ?? "Erreur." });
    if (res?.ok) { setAdded((a) => [...a, s.title]); router.refresh(); }
  });
  if (!items) {
    return (
      <button type="button" className={buttonClass("soft-mauve", "sm")} onClick={ask} disabled={pending} aria-busy={pending}>
        {pending ? <Spinner /> : <Sparkles className="i i-sm" />}Suggérer des preuves
      </button>
    );
  }
  return (
    <div className="col g6" style={{ width: "100%" }}>
      <span className="row g6 xs c-mauve strong"><BoostMark />{boost ? "Suggestions de Boost" : "Pistes standard"}</span>
      {items.length === 0 ? <span className="xs faint">Aucune nouvelle piste : les preuves usuelles sont déjà listées.</span> : null}
      {items.map((s) => (
        <div key={s.title} className="row between g8 card-sunk" style={{ padding: "8px 10px" }}>
          <div className="col" style={{ minWidth: 0 }}>
            <span className="small strong">{s.title}</span>
            {s.why ? <span className="xs faint">{s.why}</span> : null}
          </div>
          {added.includes(s.title) ? <Check className="i i-sm c-emeraude" aria-label="Ajoutée" /> : (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => keep(s)} disabled={pending}>Ajouter</button>
          )}
        </div>
      ))}
    </div>
  );
}

/** Saisie d'une nouvelle réclamation. */
export function ComplaintButton() {
  return (
    <FormModal label="Nouvelle réclamation" icon={<MessageSquarePlus className="i i-sm" />} variant="primary" title="Nouvelle réclamation" description="Toute réclamation, orale ou écrite, est enregistrée et suivie jusqu'à sa clôture (indicateur 31)." action={createComplaint} submitLabel="Enregistrer" width={560}>
      <label className="field"><span className="label">Auteur</span><input name="authorName" className="input" required maxLength={120} placeholder="Nom de l'apprenant, de l'entreprise…" data-autofocus /></label>
      <label className="field"><span className="label">Objet</span><input name="subject" className="input" required maxLength={200} /></label>
      <label className="field"><span className="label">Description</span><textarea name="body" className="textarea" rows={5} required /></label>
    </FormModal>
  );
}

/** Traitement d'une réclamation : réponse apportée et statut. */
export function AnswerButton({ c }: { c: { id: string; subject: string; status: string; response: string | null } }) {
  return (
    <FormModal label={c.status === "traitee" ? "Modifier" : "Traiter"} icon={<Reply className="i i-sm" />} variant={c.status === "traitee" ? "ghost" : "default"} size="sm" title="Traitement de la réclamation" description={c.subject} action={answerComplaint} submitLabel="Enregistrer" width={560}>
      <input type="hidden" name="id" value={c.id} />
      <label className="field">
        <span className="label">Réponse apportée et mesure d&apos;amélioration</span>
        <textarea name="response" className="textarea" rows={5} defaultValue={c.response ?? ""} data-autofocus placeholder="Réponse envoyée, action corrective, délai…" />
        <span className="hint xs faint">Les mesures prises alimentent l&apos;indicateur 32 (amélioration continue).</span>
      </label>
      <label className="field">
        <span className="label">Statut</span>
        <select name="status" className="select" defaultValue={c.status === "ouverte" ? "en_cours" : c.status}>
          <option value="ouverte">Ouverte</option>
          <option value="en_cours">En cours de traitement</option>
          <option value="traitee">Traitée (clôturée)</option>
        </select>
      </label>
    </FormModal>
  );
}
