"use client";
import { Alert, Button } from "@trame/ui";
import { CircleAlert, CircleCheck, PenLine } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { addLivretEntry, type LivretState } from "./actions";

export function LivretForm({ periods, tutorName }: { periods: string[]; tutorName?: string | null }) {
  const [state, action, pending] = useActionState<LivretState, FormData>(addLivretEntry, { ok: false });
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="col g14" style={{ gap: 14 }}>
      {state.ok ? <Alert tone="emeraude" icon={CircleCheck} title={state.message} /> : null}
      {state.error ? <Alert tone="rouge" icon={CircleAlert} title={state.error} /> : null}
      <div className="field" style={{ maxWidth: 320 }}>
        <label className="label" htmlFor="period">Période</label>
        <select id="period" name="period" className="select" defaultValue={periods[0]}>
          {periods.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="activities">Missions réalisées en entreprise</label>
        <textarea id="activities" name="activities" className="textarea" rows={6} required minLength={20} maxLength={4000}
          placeholder="Ex. accueil des clients, découverte des besoins, présentation des offres, participation à l'inventaire… Précisez ce que vous avez fait seul·e et ce que vous avez appris." />
        <span className="hint">Votre maître d'apprentissage{tutorName ? `, ${tutorName},` : ""} ajoutera son appréciation puis signera à son tour.</span>
      </div>
      <label className="check"><input type="checkbox" name="sign" required />Je certifie l'exactitude de ces informations et je signe mon livret</label>
      <Button type="submit" variant="primary" icon={PenLine} loading={pending} style={{ alignSelf: "flex-start" }}>Signer et transmettre</Button>
    </form>
  );
}
