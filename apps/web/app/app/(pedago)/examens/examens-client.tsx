"use client";

import { DECISION_LABEL, DECISIONS, PASS_MARK, proposeDecision } from "@/lib/pedago/exams";
import { noteFr } from "@/lib/pedago/grades";
import { SAMPLE_VARS, renderTemplate } from "@/lib/pedago/templates";
import { Badge, cn } from "@trame/ui";
import { Plus, Save, UserPlus, Users, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState } from "react";
import { CreatableSelect } from "../../_components/creatable-select";
import { ActionForm, FormModal, SubmitButton } from "../_ui/forms";
import { registerCandidates, saveExamResult, saveExamSession, sendConvocations } from "./actions";

type Jury = { name: string; role: string };

const ROLES = ["Président·e du jury", "Professionnel du métier", "Formateur", "Représentant du certificateur", "Membre du jury"];

/** Composition du jury : lignes nom + qualité, ajout et retrait. */
export function JuryEditor({ initial }: { initial: Jury[] }) {
  const [rows, setRows] = useState<Array<Jury & { k: number }>>(() => (initial.length ? initial : [{ name: "", role: ROLES[0]! }]).map((j, k) => ({ ...j, k })));
  const [seq, setSeq] = useState(rows.length);
  const listId = useId();
  const set = (k: number, patch: Partial<Jury>) => setRows((r) => r.map((x) => (x.k === k ? { ...x, ...patch } : x)));
  return (
    <fieldset className="col g8" style={{ border: 0, padding: 0, margin: 0 }}>
      <legend className="label" style={{ marginBottom: 6 }}>Composition du jury</legend>
      <datalist id={listId}>{ROLES.map((r) => <option key={r} value={r} />)}</datalist>
      {rows.map((j, i) => (
        <div key={j.k} className="row g8">
          <input name="juryName" className="input" placeholder={i === 0 ? "Président·e du jury" : "Nom et prénom"} aria-label={`Membre ${i + 1} : nom`} value={j.name} onChange={(e) => set(j.k, { name: e.target.value })} required={i === 0} style={{ flex: "1 1 50%" }} />
          <input name="juryRole" className="input" list={listId} aria-label={`Membre ${i + 1} : qualité`} value={j.role} onChange={(e) => set(j.k, { role: e.target.value })} style={{ flex: "1 1 50%" }} />
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Retirer le membre ${i + 1}`} title="Retirer" disabled={rows.length === 1} onClick={() => setRows((r) => r.filter((x) => x.k !== j.k))}>
            <X className="i i-sm" />
          </button>
        </div>
      ))}
      <div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setRows((r) => [...r, { name: "", role: "Membre du jury", k: seq }]); setSeq(seq + 1); }}>
          <Plus className="i i-sm" />Ajouter un membre
        </button>
      </div>
      <span className="hint xs faint">Le premier membre préside le jury et signe le PV en premier.</span>
    </fieldset>
  );
}

/** Création ou modification d'une session d'examen. */
export function ExamSessionButton({ sessions, exam, label, variant = "primary", defaultDate, formations }: {
  sessions: Array<{ id: string; name: string; group?: string }>;
  exam?: { id: string; title: string; date: string; trainingSessionId: string; jury: Jury[] };
  label: string;
  variant?: "primary" | "default" | "ghost";
  defaultDate: string;
  /** Formations proposées si l'on crée la session de formation à la volée. */
  formations?: Array<{ id: string; label: string }>;
}) {
  return (
    <FormModal
      label={label}
      icon={exam ? <Users className="i i-sm" /> : <Plus className="i i-sm" />}
      variant={variant}
      title={exam ? "Modifier la session d'examen" : "Nouvelle session d'examen"}
      description={exam ? "Intitulé, date et composition du jury." : "Un jury de certification pour une session de formation."}
      action={saveExamSession}
      submitLabel={exam ? "Enregistrer" : "Créer la session"}
      width={600}
    >
      {exam ? <input type="hidden" name="id" value={exam.id} /> : null}
      {exam ? null : (
        <div className="field">
          <label className="label" htmlFor="ex-session">Session de formation</label>
          <CreatableSelect id="ex-session" name="trainingSessionId" required placeholder="Choisir une session…"
            options={sessions.map((s) => ({ value: s.id, label: s.name, group: s.group }))}
            create={{ kind: "session", formations }} />
        </div>
      )}
      <label className="field">
        <span className="label">Intitulé</span>
        <input name="title" className="input" defaultValue={exam?.title} placeholder="Jury de certification — …" maxLength={160} data-autofocus />
        <span className="hint xs faint">Laissé vide, l&apos;intitulé reprend le nom de la session.</span>
      </label>
      <label className="field">
        <span className="label">Date du jury</span>
        <input type="date" name="date" className="input" required defaultValue={exam?.date ?? defaultDate} style={{ maxWidth: 200 }} />
      </label>
      <JuryEditor initial={exam?.jury ?? []} />
    </FormModal>
  );
}

/** Inscription des candidats (apprenants de la session). */
export function CandidatesButton({ examId, options }: { examId: string; options: Array<{ id: string; name: string; step: string; registered: boolean }> }) {
  const open = options.filter((o) => !o.registered);
  return (
    <FormModal
      label="Inscrire des candidats"
      icon={<UserPlus className="i i-sm" />}
      title="Inscrire des candidats"
      description="Les apprenants inscrits passent à l'étape « Examen » de leur parcours."
      action={registerCandidates}
      submitLabel="Inscrire"
      width={520}
    >
      <input type="hidden" name="examId" value={examId} />
      {open.length === 0 ? (
        <p className="small muted">Tous les apprenants de la session sont déjà inscrits.</p>
      ) : (
        <div className="col g4" style={{ maxHeight: 320, overflowY: "auto" }}>
          <label className="check small strong" style={{ paddingBottom: 6, borderBottom: "1px solid var(--line-2)" }}>
            <input type="checkbox" onChange={(e) => e.currentTarget.form?.querySelectorAll<HTMLInputElement>('input[name="learnerId"]').forEach((c) => { c.checked = e.currentTarget.checked; })} />
            Tout sélectionner ({open.length})
          </label>
          {open.map((o) => (
            <label key={o.id} className="check small row between" style={{ padding: "6px 0" }}>
              <span className="row g8"><input type="checkbox" name="learnerId" value={o.id} defaultChecked />{o.name}</span>
              <Badge tone="outline">{o.step === "examen" ? "Examen" : "Formation"}</Badge>
            </label>
          ))}
        </div>
      )}
    </FormModal>
  );
}

/** Génération des convocations (PDF par candidat) avec envoi facultatif par e-mail. */
export function ConvocationButton({ examId, defaultBody, count, place }: { examId: string; defaultBody: string; count: number; place: string }) {
  const [body, setBody] = useState(defaultBody);
  const preview = useMemo(() => renderTemplate(body, { ...SAMPLE_VARS, heure: "8 h 30" }), [body]);
  return (
    <FormModal
      label="Convoquer"
      icon={<Users className="i i-sm" />}
      title="Convocations à l'examen"
      description={`${count} candidat${count > 1 ? "s" : ""} : un document PDF par candidat, archivé dans les documents.`}
      action={sendConvocations}
      submitLabel="Générer les convocations"
      width={680}
    >
      <input type="hidden" name="examId" value={examId} />
      <div className="row g12 wrap">
        <label className="field" style={{ width: 140 }}>
          <span className="label">Heure</span>
          <input type="time" name="time" className="input" defaultValue="08:00" required />
        </label>
        <label className="field grow">
          <span className="label">Lieu</span>
          <input name="place" className="input" defaultValue={place} required maxLength={160} />
        </label>
      </div>
      <label className="field">
        <span className="label">Texte de la convocation</span>
        <textarea name="body" className="textarea" rows={8} value={body} onChange={(e) => setBody(e.target.value)} />
        <span className="hint xs faint">Variables : {"{{prenom}} {{nom}} {{formation}} {{date}} {{heure}} {{site}} {{centre}}"}…</span>
      </label>
      <details className="card-sunk small">
        <summary className="strong" style={{ cursor: "pointer" }}>Aperçu avec un exemple</summary>
        <p style={{ whiteSpace: "pre-wrap", marginTop: 8, color: "var(--text-2)" }}>{preview}</p>
      </details>
      <label className="check small"><input type="checkbox" name="email" defaultChecked /> Envoyer aussi chaque convocation par e-mail</label>
    </FormModal>
  );
}

/** Ligne de délibération : notes par bloc, proposition de décision en direct, enregistrement. */
export function ResultRow({ examId, learnerId, name, blocks, initial }: {
  examId: string;
  learnerId: string;
  name: string;
  blocks: string[];
  initial: { scores: Array<number | null>; absent: boolean; decision: string | null };
}) {
  const formId = `res-${learnerId}`;
  const router = useRouter();
  const [raw, setRaw] = useState<string[]>(() => initial.scores.map((s) => (s === null ? "" : noteFr(s, 2))));
  const [absent, setAbsent] = useState(initial.absent);
  const [decision, setDecision] = useState<string>(() => {
    const auto = proposeDecision(initial.scores, initial.absent).decision;
    return initial.decision && initial.decision !== auto ? initial.decision : "auto";
  });
  const [dirty, setDirty] = useState(false);
  const scores = raw.map((r) => {
    if (!r.trim()) return null;
    const n = Number(r.replace(",", "."));
    return Number.isFinite(n) && n >= 0 && n <= 20 ? n : NaN;
  });
  const invalid = scores.some((s) => Number.isNaN(s));
  const prop = proposeDecision(scores.map((s) => (Number.isNaN(s) ? null : s)), absent);
  const effective = decision === "auto" ? prop.decision : decision;
  const tone = effective === "admis" ? "emeraude" : effective === "ajourne" ? "rouge" : effective === "admis_partiel" ? "roi" : "outline";

  return (
    <tr className={cn(dirty && "sel")}>
      <td><span className="strong">{name}</span></td>
      {blocks.map((b, i) => {
        const s = scores[i];
        return (
          <td key={b} className="r">
            <input
              form={formId}
              name={`score_${i}`}
              className="input num"
              inputMode="decimal"
              aria-label={`${name} — ${b}`}
              value={raw[i] ?? ""}
              disabled={absent}
              onChange={(e) => { const v = e.target.value; setRaw((r) => r.map((x, j) => (j === i ? v : x))); setDirty(true); }}
              style={{ width: 68, textAlign: "right", borderColor: Number.isNaN(s) ? "var(--rouge)" : s !== null && s !== undefined && s >= PASS_MARK ? "var(--emeraude)" : undefined }}
              placeholder="—"
            />
          </td>
        );
      })}
      <td className="r"><span className="strong num">{noteFr(prop.average, 2)}</span></td>
      <td>
        <div className="col g4">
          <select form={formId} name="decision" className="select" aria-label={`Décision pour ${name}`} value={decision} onChange={(e) => { setDecision(e.target.value); setDirty(true); }} style={{ minWidth: 190 }}>
            <option value="auto">Proposée : {prop.decision ? DECISION_LABEL[prop.decision] : "en attente"}</option>
            {DECISIONS.map((d) => <option key={d} value={d}>{DECISION_LABEL[d]}</option>)}
          </select>
          <label className="check xs muted">
            <input form={formId} type="checkbox" name="absent" checked={absent} onChange={(e) => { setAbsent(e.target.checked); setDirty(true); }} /> Absent à l&apos;épreuve
          </label>
        </div>
      </td>
      <td>{effective ? <Badge tone={tone} dot>{DECISION_LABEL[effective]}{effective === "admis" && prop.mention ? ` · ${prop.mention}` : ""}</Badge> : <span className="xs faint">En attente</span>}</td>
      <td className="r">
        <ActionForm id={formId} action={saveExamResult} onSuccess={() => { setDirty(false); router.refresh(); }} className="g0">
          <input type="hidden" name="examId" value={examId} />
          <input type="hidden" name="learnerId" value={learnerId} />
          {invalid ? <span className="xs" style={{ color: "var(--rouge)" }}>Note entre 0 et 20</span> : (
            <SubmitButton size="sm" variant={dirty ? "primary" : "ghost"}><Save className="i i-sm" />Enregistrer</SubmitButton>
          )}
        </ActionForm>
      </td>
    </tr>
  );
}
