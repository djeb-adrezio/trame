"use client";
import { Alert, Button } from "@trame/ui";
import { CheckCircle2, PenLine, Send } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { signLivret, submitEvaluation, type FormState } from "./actions";

/** Formulaire de signature d'une entrée du livret. */
export function LivretSignForm({ entryId, learnerName, defaultComment }: { entryId: string; learnerName: string; defaultComment?: string | null }) {
  const [state, action, pending] = useActionState<FormState, FormData>(signLivret, { ok: false });
  if (state.ok) return <Alert tone="emeraude" icon={CheckCircle2} title="Livret signé">{state.message}</Alert>;
  return (
    <form action={action} className="col g12">
      <input type="hidden" name="entryId" value={entryId} />
      <div className="field">
        <label className="label" htmlFor={`obs-${entryId}`}>Votre appréciation</label>
        <textarea id={`obs-${entryId}`} name="comment" className="textarea" required minLength={3} maxLength={3000} defaultValue={defaultComment ?? ""}
          placeholder={`Progrès, points forts et axes de travail de ${learnerName}…`} />
      </div>
      <label className="card-sunk check" style={{ alignItems: "flex-start" }}>
        <input type="checkbox" name="certify" required style={{ marginTop: 2 }} />
        <span className="small">Je signe électroniquement ce livret en tant que maître d'apprentissage et confirme les missions décrites par {learnerName}.</span>
      </label>
      {state.error ? <span className="hint c-rouge" role="alert">{state.error}</span> : null}
      <div className="row g8 wrap">
        <Button type="submit" variant="primary" icon={PenLine} loading={pending}>Signer et transmettre</Button>
      </div>
    </form>
  );
}

const LEVEL_LABELS = ["Non acquis", "En cours", "Acquis", "Maîtrisé"];

/** Évaluation en entreprise : positionnement sur chaque compétence. */
export function EvaluationForm({ learners, skillsByLearner }: { learners: { id: string; name: string }[]; skillsByLearner: Record<string, string[]> }) {
  const [state, action, pending] = useActionState<FormState, FormData>(submitEvaluation, { ok: false });
  const [learnerId, setLearnerId] = useState(learners[0]?.id ?? "");
  const skills = skillsByLearner[learnerId] ?? [];
  const [levels, setLevels] = useState<Record<string, number>>({});
  const key = (i: number) => `${learnerId}:${i}`;
  useEffect(() => { if (state.ok) setLevels({}); }, [state]);
  const complete = skills.every((_, i) => levels[key(i)]);
  return (
    <form action={action} className="col g16" key={state.at ?? 0}>
      {state.ok ? <Alert tone="emeraude" icon={CheckCircle2} title="Évaluation envoyée">{state.message}</Alert> : null}
      <div className="field" style={{ maxWidth: 420 }}>
        <label className="label" htmlFor="eval-learner">Apprenti évalué</label>
        <select id="eval-learner" name="learnerId" className="select" value={learnerId} onChange={(e) => setLearnerId(e.target.value)}>
          {learners.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </div>
      <div className="col g12">
        {skills.map((s, i) => (
          <div className="col g6" key={`${learnerId}-${i}`}>
            <span className="small strong" id={`sk-${i}`}>{s}</span>
            <input type="hidden" name="skillName" value={s} />
            <input type="hidden" name="skillLevel" value={levels[key(i)] ?? ""} />
            <div className="seg" role="radiogroup" aria-labelledby={`sk-${i}`} style={{ flexWrap: "wrap", alignSelf: "flex-start" }}>
              {LEVEL_LABELS.map((l, j) => {
                const on = levels[key(i)] === j + 1;
                return (
                  <button key={l} type="button" role="radio" aria-checked={on} className={on ? "on" : ""}
                    onClick={() => setLevels((p) => ({ ...p, [key(i)]: j + 1 }))}>{l}</button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
      <div className="field">
        <label className="label" htmlFor="eval-comment">Commentaire (facultatif)</label>
        <textarea id="eval-comment" name="comment" className="textarea" maxLength={3000} placeholder="Points forts, axes de progrès, objectifs pour la prochaine période…" />
      </div>
      {state.error ? <span className="hint c-rouge" role="alert">{state.error}</span> : null}
      <div className="row g8 wrap" style={{ alignItems: "center" }}>
        <Button type="submit" variant="primary" icon={Send} loading={pending} disabled={!complete || !learnerId}>Envoyer l'évaluation</Button>
        {!complete ? <span className="xs muted">Positionnez l'apprenti sur toutes les compétences.</span> : null}
      </div>
    </form>
  );
}
