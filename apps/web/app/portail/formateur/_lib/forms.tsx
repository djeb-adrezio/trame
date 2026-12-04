"use client";
import { Alert, Avatar, Button } from "@trame/ui";
import { CheckCircle2, PenLine, Plus, Save } from "lucide-react";
import { useActionState, useMemo, useState } from "react";
import { createEvaluation, saveAttendance, saveGrades, type ActionState } from "./actions";

type Status = "present" | "retard" | "absent" | "excuse";
const OPTS: Array<{ v: Status; t: string }> = [
  { v: "present", t: "Présent" }, { v: "retard", t: "Retard" }, { v: "absent", t: "Absent" }, { v: "excuse", t: "Excusé" },
];
const COLOR: Record<Status, string> = { present: "var(--emeraude-ink)", retard: "var(--rouge-ink)", absent: "var(--rouge-ink)", excuse: "var(--text-2)" };

export type RollRow = { id: string; name: string; sig: string; status: Status | null; qr: boolean };

/** Feuille d'appel d'un cours. */
export function RollCall({ courseId, rows, editable, closed }: { courseId: string; rows: RollRow[]; editable: boolean; closed: boolean }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveAttendance, { ok: false });
  const [st, setSt] = useState<Record<string, Status | null>>(() => Object.fromEntries(rows.map((r) => [r.id, r.status])));
  const counts = useMemo(() => {
    const v = Object.values(st);
    return { p: v.filter((x) => x === "present").length, r: v.filter((x) => x === "retard").length, a: v.filter((x) => x === "absent").length, e: v.filter((x) => x === "excuse").length, todo: v.filter((x) => !x).length };
  }, [st]);
  const entries = JSON.stringify(Object.entries(st).filter(([, s]) => s).map(([learnerId, status]) => ({ learnerId, status })));
  const qr = rows.filter((r) => r.qr).length;

  return (
    <form action={action}>
      <input type="hidden" name="courseId" value={courseId} />
      <input type="hidden" name="entries" value={entries} />
      <div className="row between wrap g12" style={{ padding: "0 20px 14px" }}>
        <div className="row g16 wrap" aria-live="polite">
          <span className="small"><span className="strong num c-emeraude">{counts.p}</span> <span className="muted">présents</span></span>
          <span className="small"><span className="strong num">{counts.r}</span> <span className="muted">en retard</span></span>
          <span className="small"><span className="strong num c-rouge">{counts.a}</span> <span className="muted">absents</span></span>
          {counts.e ? <span className="small"><span className="strong num">{counts.e}</span> <span className="muted">excusés</span></span> : null}
          <span className="small"><span className="strong num">{qr}</span> <span className="muted">signés par QR code</span></span>
          {counts.todo ? <span className="small"><span className="strong num">{counts.todo}</span> <span className="muted">sans statut</span></span> : null}
        </div>
        {editable ? (
          <Button type="button" size="sm" onClick={() => setSt((p) => Object.fromEntries(Object.keys(p).map((k) => [k, p[k] === "excuse" ? "excuse" : "present"])))}>Tous présents</Button>
        ) : null}
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Apprenant</th><th>Signature</th><th>Statut</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><div className="row g10"><Avatar name={r.name} /><span className="strong">{r.name}</span></div></td>
                <td className="small muted">{r.sig}</td>
                <td>
                  <div className="seg" role="radiogroup" aria-label={`Statut de ${r.name}`}>
                    {OPTS.map((o) => {
                      const on = st[r.id] === o.v;
                      return (
                        <button key={o.v} type="button" role="radio" aria-checked={on} className={on ? "on" : ""} disabled={!editable}
                          style={{ color: on ? COLOR[o.v] : undefined }} onClick={() => setSt((p) => ({ ...p, [r.id]: o.v }))}>{o.t}</button>
                      );
                    })}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="col g10" style={{ padding: "14px 20px", borderTop: "1px solid var(--line)", background: "var(--bg-2)" }}>
        {state.ok ? <Alert tone="emeraude" icon={CheckCircle2}>{state.message}</Alert> : null}
        {state.error ? <Alert tone="rouge">{state.error}</Alert> : null}
        <div className="row between wrap g8">
          <span className="xs muted">Les absences sont signalées automatiquement à l'apprenant, à l'employeur et à la scolarité.</span>
          {editable ? (
            <div className="row g8 wrap">
              <Button type="submit" size="sm" icon={Save} loading={pending}>Enregistrer l'appel</Button>
              {!closed ? <Button type="submit" size="sm" variant="primary" icon={PenLine} name="close" value="1" disabled={pending || counts.todo > 0}>Signer et clôturer la feuille</Button> : null}
            </div>
          ) : <span className="xs muted">L'appel s'ouvre le jour du cours.</span>}
        </div>
      </div>
    </form>
  );
}

export type GradeRow = { id: string; name: string; score: string; absent: boolean; comment: string };

/** Saisie des notes d'une évaluation. */
export function GradesForm({ evaluationId, outOf, rows }: { evaluationId: string; outOf: number; rows: GradeRow[] }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(saveGrades, { ok: false });
  const [absent, setAbsent] = useState<Record<string, boolean>>(() => Object.fromEntries(rows.map((r) => [r.id, r.absent])));
  return (
    <form action={action}>
      <input type="hidden" name="evaluationId" value={evaluationId} />
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Apprenant</th><th className="r">Note / {outOf}</th><th>Absent</th><th>Commentaire</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td><div className="row g10"><Avatar name={r.name} /><span className="strong">{r.name}</span></div></td>
                <td className="r">
                  <label htmlFor={`s-${r.id}`} className="sr-only">Note de {r.name}</label>
                  <input id={`s-${r.id}`} name={`score_${r.id}`} className="input num" inputMode="decimal" defaultValue={r.score}
                    disabled={absent[r.id]} pattern="[0-9]+([.,][0-9]{1,2})?" title={`Nombre entre 0 et ${outOf}`}
                    style={{ width: 80, height: 32, textAlign: "right" }} />
                </td>
                <td>
                  <label className="check"><input type="checkbox" name={`absent_${r.id}`} defaultChecked={r.absent}
                    onChange={(e) => setAbsent((p) => ({ ...p, [r.id]: e.target.checked }))} /><span className="sr-only">Absent : {r.name}</span></label>
                </td>
                <td>
                  <label htmlFor={`c-${r.id}`} className="sr-only">Commentaire pour {r.name}</label>
                  <input id={`c-${r.id}`} name={`comment_${r.id}`} className="input" defaultValue={r.comment} maxLength={500} placeholder="Appréciation (facultatif)" style={{ minWidth: 220, height: 32 }} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="col g10" style={{ padding: "14px 20px", borderTop: "1px solid var(--line)", background: "var(--bg-2)" }}>
        {state.ok ? <Alert tone="emeraude" icon={CheckCircle2}>{state.message}</Alert> : null}
        {state.error ? <Alert tone="rouge">{state.error}</Alert> : null}
        <div className="row between wrap g8">
          <span className="xs muted">Virgule ou point acceptés. Une ligne vide efface la note.</span>
          <Button type="submit" variant="primary" size="sm" icon={Save} loading={pending}>Enregistrer les notes</Button>
        </div>
      </div>
    </form>
  );
}

/** Création d'une évaluation. */
export function NewEvaluationForm({ sessions, today }: { sessions: { id: string; label: string }[]; today: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(createEvaluation, { ok: false });
  return (
    <form action={action} className="col g12">
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(200px, 100%), 1fr))", gap: 12 }}>
        <div className="field" style={{ gridColumn: "1 / -1" }}>
          <label className="label" htmlFor="ev-session">Groupe</label>
          <select id="ev-session" name="sessionId" className="select" required>{sessions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}</select>
        </div>
        <div className="field" style={{ gridColumn: "1 / -1" }}>
          <label className="label" htmlFor="ev-title">Intitulé</label>
          <input id="ev-title" name="title" className="input" required minLength={3} maxLength={160} placeholder="Mise en situation de négociation" />
        </div>
        <div className="field"><label className="label" htmlFor="ev-block">Bloc</label><input id="ev-block" name="block" className="input" maxLength={80} placeholder="Bloc 1" /></div>
        <div className="field">
          <label className="label" htmlFor="ev-kind">Type</label>
          <select id="ev-kind" name="kind" className="select" defaultValue="controle"><option value="controle">Contrôle</option><option value="ccf">CCF</option><option value="examen_blanc">Examen blanc</option></select>
        </div>
        <div className="field"><label className="label" htmlFor="ev-coef">Coefficient</label><input id="ev-coef" name="coefficient" className="input num" inputMode="decimal" defaultValue="1" required /></div>
        <div className="field"><label className="label" htmlFor="ev-out">Noté sur</label><input id="ev-out" name="outOf" type="number" min={1} max={100} className="input num" defaultValue={20} required /></div>
        <div className="field"><label className="label" htmlFor="ev-date">Date</label><input id="ev-date" name="date" type="date" className="input" defaultValue={today} required /></div>
      </div>
      {state.error ? <span className="hint c-rouge" role="alert">{state.error}</span> : null}
      <Button type="submit" variant="primary" icon={Plus} loading={pending} style={{ alignSelf: "flex-start" }}>Créer et saisir les notes</Button>
    </form>
  );
}
