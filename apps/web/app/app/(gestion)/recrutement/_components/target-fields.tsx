"use client";
import { useState } from "react";

export type FormationOpt = { id: string; title: string };
export type SessionOpt = { id: string; name: string; formationId: string; startDate: string };

/** Formation + session dépendante (la liste des sessions suit la formation choisie). */
export function TargetFields({ formations, sessions, formationId, sessionId }: { formations: FormationOpt[]; sessions: SessionOpt[]; formationId?: string; sessionId?: string | null }) {
  const [f, setF] = useState(formationId ?? "");
  const list = sessions.filter((s) => s.formationId === f);
  return (
    <>
      <div className="field">
        <label className="label" htmlFor="t-formation">Formation visée</label>
        <select id="t-formation" name="formationId" className="select" required value={f} onChange={(e) => setF(e.target.value)}>
          <option value="" disabled>Choisir une formation</option>
          {formations.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="t-session">Session</label>
        <select id="t-session" name="sessionId" className="select" defaultValue={sessionId ?? ""} key={f} disabled={!f}>
          <option value="">Pas encore de session</option>
          {list.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
    </>
  );
}
