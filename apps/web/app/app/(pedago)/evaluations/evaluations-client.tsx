"use client";

import { mention, noteFr, parseGradeInput, weightedAverage } from "@/lib/pedago/grades";
import { Avatar, Badge, buttonClass, Field, Spinner } from "@trame/ui";
import { Pencil, Plus, Trash2, Zap } from "lucide-react";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type KeyboardEvent } from "react";
import { ActionButton, ActionForm, ModalFooter } from "../_ui/forms";
import { Modal } from "../_ui/modal";
import { useToast } from "../_ui/toaster";
import { deleteEvaluation, saveEvaluation, saveGrade, suggestAppreciation, updateAppreciation } from "./actions";

export type GridEval = { id: string; title: string; block: string | null; kind: string; coefficient: number; outOf: number; date: string };
export type GridLearner = { id: string; name: string };
type Cell = { score: number | null; absent: boolean };

const KIND_LABEL: Record<string, string> = { controle: "Contrôle", ccf: "CCF", examen_blanc: "Examen blanc", entreprise: "Évaluation en entreprise" };
const fmtDate = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const cellText = (c: Cell | undefined) => (!c ? "" : c.absent ? "abs" : c.score === null ? "" : String(c.score).replace(".", ","));

/**
 * Grille de saisie des notes : enregistrement automatique à la sortie de cellule,
 * Entrée pour descendre, moyennes recalculées en direct.
 */
export function GradeGrid({ evals, learners, initial, sessionId, blocks, today }: { evals: GridEval[]; learners: GridLearner[]; initial: Record<string, Cell>; sessionId: string; blocks: string[]; today: string }) {
  const [cells, setCells] = useState<Record<string, Cell>>(initial);
  const [status, setStatus] = useState<Record<string, "saving" | "error" | "saved">>({});
  const push = useToast();
  const refs = useRef<Record<string, HTMLInputElement | null>>({});
  const [, start] = useTransition();
  const key = (e: string, l: string) => `${e}:${l}`;

  const avg = (learnerId: string) => weightedAverage(evals, (id) => cells[key(id, learnerId)]);
  const averages = useMemo(() => learners.map((l) => avg(l.id)).filter((x): x is number => x !== null), [cells, learners, evals]); // eslint-disable-line react-hooks/exhaustive-deps
  const missing = evals.filter((e) => e.date <= today).reduce((n, e) => n + learners.filter((l) => !cells[key(e.id, l.id)]).length, 0);
  const groupAvg = averages.length ? averages.reduce((a, b) => a + b, 0) / averages.length : null;

  const commit = (e: GridEval, l: GridLearner, raw: string) => {
    const k = key(e.id, l.id);
    if (raw.trim() === cellText(cells[k])) return;
    const parsed = parseGradeInput(raw, e.outOf);
    if (!parsed.ok) { setStatus((s) => ({ ...s, [k]: "error" })); push({ tone: "error", title: parsed.message, body: `${l.name} · ${e.title}` }); return; }
    const prev = cells[k];
    setCells((c) => { const n = { ...c }; if (parsed.score === null && !parsed.absent) delete n[k]; else n[k] = { score: parsed.score, absent: parsed.absent }; return n; });
    setStatus((s) => ({ ...s, [k]: "saving" }));
    start(async () => {
      const res = await saveGrade(e.id, l.id, raw);
      if (res?.ok) {
        setStatus((s) => ({ ...s, [k]: "saved" }));
        setTimeout(() => setStatus((s) => { const n = { ...s }; if (n[k] === "saved") delete n[k]; return n; }), 1200);
      } else {
        setStatus((s) => ({ ...s, [k]: "error" }));
        setCells((c) => { const n = { ...c }; if (prev) n[k] = prev; else delete n[k]; return n; });
        push({ tone: "error", title: res?.message ?? "Note non enregistrée." });
      }
    });
  };

  const onKey = (ev: KeyboardEvent<HTMLInputElement>, ei: number, li: number) => {
    const move = (de: number, dl: number) => {
      const e = evals[ei + de], l = learners[li + dl];
      if (e && l) { ev.preventDefault(); refs.current[key(e.id, l.id)]?.focus(); refs.current[key(e.id, l.id)]?.select(); }
    };
    if (ev.key === "Enter" || ev.key === "ArrowDown") move(0, 1);
    else if (ev.key === "ArrowUp") move(0, -1);
    else if (ev.key === "Escape") (ev.target as HTMLInputElement).blur();
  };

  const border = (k: string, c: Cell | undefined, e: GridEval) => {
    const st = status[k];
    if (st === "error") return "var(--rouge)";
    if (st === "saving") return "var(--roi)";
    if (st === "saved") return "var(--emeraude)";
    if (!c && e.date <= today) return "var(--roi-line)";
    return "var(--line)";
  };

  return (
    <section className="card card-flush" style={{ flex: "999 1 640px" }} aria-label="Saisie des notes">
      <div className="row between wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)", gap: 12 }}>
        <span className="small muted">Saisie directe · enregistrement automatique · <span className="kbd">Entrée</span> pour descendre · « abs » pour une absence</span>
        <div className="row g8">
          {missing ? <Badge tone="roi">{missing} note{missing > 1 ? "s" : ""} manquante{missing > 1 ? "s" : ""}</Badge> : <Badge tone="emeraude">Grille complète</Badge>}
          <EvaluationButton sessionId={sessionId} blocks={blocks} defaultDate={today} />
        </div>
      </div>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Apprenant</th>
              {evals.map((e) => (
                <th key={e.id} className="r" style={{ minWidth: 112, verticalAlign: "bottom" }}>
                  <EvaluationButton sessionId={sessionId} blocks={blocks} ev={e} defaultDate={today} />
                  <span style={{ display: "block", textTransform: "none", letterSpacing: 0, fontWeight: 500 }}>coef. {noteFr(e.coefficient, 2)} · {fmtDate(e.date)}{e.outOf !== 20 ? ` · /${e.outOf}` : ""}</span>
                </th>
              ))}
              <th className="r">Moyenne</th>
              <th>Niveau</th>
            </tr>
          </thead>
          <tbody>
            {learners.map((l, li) => {
              const a = avg(l.id);
              const lvl = a === null ? 0 : a >= 14 ? 4 : a >= 12 ? 3 : a >= 10 ? 2 : 1;
              const incomplete = evals.some((e) => e.date <= today && !cells[key(e.id, l.id)]);
              return (
                <tr key={l.id}>
                  <td><div className="row g10"><Avatar name={l.name} /><span className="strong">{l.name}</span></div></td>
                  {evals.map((e, ei) => {
                    const k = key(e.id, l.id);
                    const c = cells[k];
                    const low = c && !c.absent && c.score !== null && (c.score / e.outOf) * 20 < 10;
                    return (
                      <td key={e.id} className="r">
                        <input
                          ref={(el) => { refs.current[k] = el; }}
                          className="input num"
                          inputMode="decimal"
                          aria-label={`${e.title} — ${l.name}`}
                          defaultValue={cellText(c)}
                          key={cellText(initial[k])}
                          onBlur={(ev) => commit(e, l, ev.currentTarget.value)}
                          onKeyDown={(ev) => onKey(ev, ei, li)}
                          onFocus={(ev) => ev.currentTarget.select()}
                          style={{ width: 68, height: 32, textAlign: "right", borderColor: border(k, c, e), color: c?.absent ? "var(--text-4)" : low ? "var(--rouge-ink)" : "var(--text)" }}
                        />
                      </td>
                    );
                  })}
                  <td className="r"><span className="strong num" style={{ color: a !== null && a < 10 ? "var(--rouge-ink)" : "var(--text)" }}>{noteFr(a, 2)}{incomplete && a !== null ? " *" : ""}</span></td>
                  <td>
                    <div className="row g4" aria-label={a === null ? "Pas de note" : `Niveau ${lvl} sur 4`} title={mention(a) ?? undefined}>
                      {[1, 2, 3, 4].map((i) => (
                        <span key={i} style={{ width: 18, height: 6, borderRadius: 3, background: i <= lvl ? (lvl === 1 ? "var(--rouge)" : lvl === 4 ? "var(--emeraude)" : "var(--ink)") : "var(--bg-4)" }} />
                      ))}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="row g24 wrap small" style={{ padding: "14px 16px", borderTop: "1px solid var(--line)", background: "var(--bg-2)" }}>
        <span><span className="muted">Moyenne du groupe</span> <span className="strong num">{noteFr(groupAvg, 2)}</span></span>
        <span><span className="muted">Plus haute</span> <span className="strong num">{noteFr(averages.length ? Math.max(...averages) : null, 2)}</span></span>
        <span><span className="muted">Plus basse</span> <span className="strong num c-rouge">{noteFr(averages.length ? Math.min(...averages) : null, 2)}</span></span>
        <span><span className="muted">Sous 10</span> <span className="strong num c-rouge">{averages.filter((x) => x < 10).length} apprenant{averages.filter((x) => x < 10).length > 1 ? "s" : ""}</span></span>
        <span className="faint">* moyenne provisoire (notes manquantes)</span>
      </div>
    </section>
  );
}

/** Création (sans `ev`) ou modification d'une évaluation. */
export function EvaluationButton({ sessionId, blocks, ev, defaultDate, primary }: { sessionId: string; blocks: string[]; ev?: GridEval; defaultDate: string; primary?: boolean }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      {ev ? (
        <button type="button" onClick={() => setOpen(true)} className="row g4" aria-haspopup="dialog" title={`Modifier « ${ev.title} »`}
          style={{ marginLeft: "auto", background: "none", border: 0, padding: 0, cursor: "pointer", font: "inherit", color: "inherit", textTransform: "inherit", letterSpacing: "inherit", textAlign: "right", whiteSpace: "normal", maxWidth: 160 }}>
          <span>{ev.title.length > 34 ? `${ev.title.slice(0, 34)}…` : ev.title}</span><Pencil className="i" style={{ width: 12, height: 12, flex: "none" }} />
        </button>
      ) : (
        <button type="button" className={buttonClass(primary ? "default" : "default", "sm")} onClick={() => setOpen(true)} aria-haspopup="dialog"><Plus className="i i-sm" />Nouvelle évaluation</button>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={ev ? "Modifier l'évaluation" : "Nouvelle évaluation"} description={ev ? KIND_LABEL[ev.kind] : "Elle apparaît comme une nouvelle colonne de la grille."}>
        <ActionForm action={saveEvaluation} onSuccess={() => { setOpen(false); router.refresh(); }}>
          <input type="hidden" name="sessionId" value={sessionId} />
          {ev ? <input type="hidden" name="id" value={ev.id} /> : null}
          <Field label="Intitulé" htmlFor="ev-title"><input id="ev-title" name="title" className="input" defaultValue={ev?.title ?? ""} placeholder="Ex. Étude de cas — gestion des stocks" required maxLength={140} /></Field>
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))", gap: 12 }}>
            <Field label="Bloc de compétences" htmlFor="ev-block">
              <input id="ev-block" name="block" className="input" list="ev-blocks" defaultValue={ev?.block ?? ""} placeholder="Ex. Bloc 3" />
              <datalist id="ev-blocks">{blocks.map((b) => <option key={b} value={b} />)}</datalist>
            </Field>
            <Field label="Type" htmlFor="ev-kind">
              <select id="ev-kind" name="kind" className="select" defaultValue={ev?.kind ?? "controle"}>{Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
            </Field>
            <Field label="Date" htmlFor="ev-date"><input id="ev-date" name="date" type="date" className="input" defaultValue={ev?.date ?? defaultDate} required /></Field>
            <Field label="Coefficient" htmlFor="ev-coef"><input id="ev-coef" name="coefficient" className="input" inputMode="decimal" defaultValue={ev ? String(ev.coefficient).replace(".", ",") : "1"} required /></Field>
            <Field label="Barème" htmlFor="ev-out" hint="Note maximale"><input id="ev-out" name="outOf" type="number" min={1} max={100} className="input" defaultValue={ev?.outOf ?? 20} required /></Field>
          </div>
          <ModalFooter
            onCancel={() => setOpen(false)}
            submitLabel={ev ? "Enregistrer" : "Créer l'évaluation"}
            extra={ev ? <ActionButton action={() => deleteEvaluation(ev.id)} variant="danger-ghost" icon={<Trash2 className="i i-sm" />} onDone={() => setOpen(false)} confirm={{ title: "Supprimer cette évaluation ?", body: "Toutes les notes saisies pour cette évaluation seront supprimées. Cette action est irréversible.", label: "Supprimer", danger: true }}>Supprimer</ActionButton> : null}
          />
        </ActionForm>
      </Modal>
    </>
  );
}

/** Modification d'une appréciation, avec nouvelle proposition de Boost. */
export function AppreciationEditor({ id, name, average, text, label = "Modifier", variant = "ghost" }: { id: string; name: string; average: string; text: string; label?: string; variant?: "ghost" | "default" }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(text);
  const [pending, start] = useTransition();
  const push = useToast();
  const router = useRouter();
  const suggest = () => start(async () => {
    const res = await suggestAppreciation(id);
    if (res?.ok && typeof res.data === "string") { setValue(res.data); push({ tone: "boost", title: res.message }); }
    else if (res) push({ tone: "error", title: res.message });
  });
  return (
    <>
      <button type="button" className={buttonClass(variant, "sm")} onClick={() => { setValue(text); setOpen(true); }} aria-haspopup="dialog"><Pencil className="i i-sm" />{label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Appréciation — ${name}`} description={`Moyenne de la période : ${average}`}>
        <ActionForm action={updateAppreciation} onSuccess={() => { setOpen(false); router.refresh(); }}>
          <input type="hidden" name="id" value={id} />
          <div className="field">
            <div className="row between">
              <label className="label" htmlFor={`app-${id}`}>Appréciation générale</label>
              <button type="button" className="btn btn-sm btn-soft-mauve" onClick={suggest} disabled={pending}>{pending ? <Spinner /> : <Zap className="i i-sm" />}Nouvelle proposition</button>
            </div>
            <textarea id={`app-${id}`} name="appreciation" className="textarea" rows={5} value={value} onChange={(e) => setValue(e.target.value)} required maxLength={1200} />
            <span className="hint">Rédigée par Boost à partir des notes et de l&apos;assiduité ; l&apos;équipe pédagogique valide chaque appréciation.</span>
          </div>
          <ModalFooter onCancel={() => setOpen(false)} submitLabel="Enregistrer" />
        </ActionForm>
      </Modal>
    </>
  );
}
