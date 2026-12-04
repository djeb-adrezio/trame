"use client";

import { buttonClass, cn, Field } from "@trame/ui";
import { Ban, CalendarPlus, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useState, type CSSProperties, type ReactNode } from "react";
import { CreatableSelect } from "../../_components/creatable-select";
import { ActionButton, ActionForm, ModalFooter } from "../_ui/forms";
import { Modal } from "../_ui/modal";
import { cancelCourse, deleteCourse, restoreCourse, saveCourse } from "./actions";

export type EventData = {
  id: string;
  sessionId: string;
  sessionName: string;
  title: string;
  module: string | null;
  trainerUserId: string | null;
  trainerName: string | null;
  roomId: string | null;
  roomLabel: string | null;
  date: string;
  start: string;
  end: string;
  mode: string;
  status: string;
  conflict: boolean;
};

export type PlanningOptions = {
  sessions: { id: string; name: string; group?: string }[];
  trainers: { userId: string | null; name: string }[];
  rooms: { id: string; name: string; siteName: string | null; capacity: number }[];
  defaultDate: string;
  defaultSessionId?: string;
  /** Pour la création à la volée d'une session ou d'une salle depuis la modale. */
  formations?: { id: string; label: string }[];
  sites?: { id: string; label: string }[];
  /** Intervenants extérieurs déjà saisis sur la période affichée. */
  externalTrainers?: string[];
};

type Ctx = { open: (ev: EventData | null, preset?: Partial<EventData>) => void };
const PlanningCtx = createContext<Ctx>({ open: () => {} });

const MODE_LABEL: Record<string, string> = { presentiel: "Présentiel", distanciel: "À distance", entreprise: "En entreprise" };

/** Fournit la modale de création / modification d'un cours à toute la page. */
export function PlanningProvider({ options, children }: { options: PlanningOptions; children: ReactNode }) {
  const [state, setState] = useState<{ ev: EventData | null; preset?: Partial<EventData>; n: number } | null>(null);
  return (
    <PlanningCtx.Provider value={{ open: (ev, preset) => setState((s) => ({ ev, preset, n: (s?.n ?? 0) + 1 })) }}>
      {children}
      <CourseModal options={options} state={state} onClose={() => setState(null)} />
    </PlanningCtx.Provider>
  );
}

function CourseModal({ options, state, onClose }: { options: PlanningOptions; state: { ev: EventData | null; preset?: Partial<EventData>; n: number } | null; onClose: () => void }) {
  const ev = state?.ev ?? null;
  return (
    <Modal
      open={!!state}
      onClose={onClose}
      width={620}
      title={ev ? "Modifier le cours" : "Planifier un cours"}
      description={ev ? `${ev.sessionName} · ${ev.title}` : "Les conflits de salle et de formateur sont vérifiés à l'enregistrement."}
    >
      {state ? <CourseForm key={state.n} options={options} ev={ev} preset={state.preset} onClose={onClose} /> : null}
    </Modal>
  );
}

export function CourseForm({ options, ev, preset, onClose }: { options: PlanningOptions; ev: EventData | null; preset?: Partial<EventData>; onClose: () => void }) {
  const router = useRouter();
  const v: Partial<EventData> = ev ?? { date: options.defaultDate, start: "08:00", end: "12:00", mode: "presentiel", sessionId: options.defaultSessionId, ...preset };
  // Formateur : « user:<id> » (membre de l'équipe) ou « ext:<nom> » (intervenant extérieur, nom libre).
  const [trainer, setTrainer] = useState(v.trainerUserId ? `user:${v.trainerUserId}` : v.trainerName ? `ext:${v.trainerName}` : "");
  const externals = [...new Set([...(options.externalTrainers ?? []), ...(!v.trainerUserId && v.trainerName ? [v.trainerName] : [])])];
  const trainerOpts = [
    ...options.trainers.filter((t) => t.userId).map((t) => ({ value: `user:${t.userId}`, label: t.name, group: "Équipe" })),
    ...externals.map((n) => ({ value: `ext:${n}`, label: n, group: "Intervenants extérieurs" })),
  ];
  return (
      <ActionForm action={saveCourse} onSuccess={() => { onClose(); router.refresh(); }}>
        {ev ? <input type="hidden" name="id" value={ev.id} /> : null}
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 14 }}>
          <Field label="Session" htmlFor="c-session">
            <CreatableSelect id="c-session" name="sessionId" defaultValue={v.sessionId ?? ""} required placeholder="Choisir une session…"
              options={options.sessions.map((s) => ({ value: s.id, label: s.name, group: s.group }))}
              create={{ kind: "session", formations: options.formations, sites: options.sites }} />
          </Field>
          <Field label="Intitulé du cours" htmlFor="c-title">
            <input id="c-title" name="title" className="input" defaultValue={v.title ?? ""} placeholder="Ex. Gestion des stocks" required maxLength={140} />
          </Field>
          <Field label="Module / bloc" htmlFor="c-module" hint="Facultatif">
            <input id="c-module" name="module" className="input" defaultValue={v.module ?? ""} placeholder="Ex. Bloc 3" maxLength={80} />
          </Field>
          <Field label="Modalité" htmlFor="c-mode">
            <select id="c-mode" name="mode" className="select" defaultValue={v.mode ?? "presentiel"}>
              {Object.entries(MODE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </Field>
          <Field label="Date" htmlFor="c-date">
            <input id="c-date" name="date" type="date" className="input" defaultValue={v.date} required />
          </Field>
          <div className="row g10">
            <Field label="Début" htmlFor="c-start"><input id="c-start" name="start" type="time" step={900} className="input" defaultValue={v.start} required /></Field>
            <Field label="Fin" htmlFor="c-end"><input id="c-end" name="end" type="time" step={900} className="input" defaultValue={v.end} required /></Field>
          </div>
          <Field label="Formateur" htmlFor="c-trainer">
            <CreatableSelect id="c-trainer" value={trainer} onChange={(val) => setTrainer(val)} emptyLabel="À définir"
              options={trainerOpts} create={{ kind: "intervenant", label: "Intervenant extérieur…" }} />
          </Field>
          <input type="hidden" name="trainer" value={trainer.startsWith("ext:") ? "externe" : trainer} />
          {trainer.startsWith("ext:") ? <input type="hidden" name="trainerName" value={trainer.slice(4)} /> : null}
          <Field label="Salle" htmlFor="c-room" hint="Ignorée pour un cours à distance ou en entreprise">
            <CreatableSelect id="c-room" name="roomId" defaultValue={v.roomId ?? ""} emptyLabel="Sans salle"
              options={options.rooms.map((r) => ({ value: r.id, label: `${r.name} · ${r.capacity} places`, group: r.siteName ?? "Autres salles" }))}
              create={{ kind: "salle", sites: options.sites }} />
          </Field>
          {ev ? (
            <Field label="Statut" htmlFor="c-status">
              <select id="c-status" name="status" className="select" defaultValue={ev.status}>
                <option value="prevue">Prévu</option>
                <option value="terminee">Terminé</option>
                <option value="annulee">Annulé</option>
              </select>
            </Field>
          ) : (
            <Field label="Répéter chaque semaine" htmlFor="c-repeat" hint="Nombre de semaines supplémentaires (0 à 30)">
              <input id="c-repeat" name="repeat" type="number" min={0} max={30} defaultValue={0} className="input" />
            </Field>
          )}
        </div>
        <ModalFooter
          onCancel={onClose}
          submitLabel={ev ? "Enregistrer" : "Planifier"}
          extra={ev ? (
            <>
              {ev.status === "annulee"
                ? <ActionButton action={() => restoreCourse(ev.id)} icon={<RotateCcw className="i i-sm" />} onDone={onClose}>Rétablir</ActionButton>
                : <ActionButton action={() => cancelCourse(ev.id)} variant="danger-ghost" icon={<Ban className="i i-sm" />} onDone={onClose} confirm={{ title: "Annuler ce cours ?", body: "Le cours reste visible dans le planning, barré. Vous pourrez le rétablir.", label: "Annuler le cours", danger: true }}>Annuler le cours</ActionButton>}
              <ActionButton action={() => deleteCourse(ev.id)} variant="ghost" iconOnly title="Supprimer le cours" icon={<Trash2 className="i i-sm" />} onDone={onClose} confirm={{ title: "Supprimer définitivement ce cours ?", body: "La suppression est impossible si des émargements existent déjà.", label: "Supprimer", danger: true }} />
            </>
          ) : null}
        />
      </ActionForm>
  );
}

export function NewCourseButton({ label = "Nouveau cours", variant = "primary" as const, preset, compact }: { label?: string; variant?: "primary" | "default"; preset?: Partial<EventData>; compact?: boolean }) {
  const { open } = useContext(PlanningCtx);
  if (compact) {
    return (
      <button type="button" className="btn btn-ghost btn-icon btn-sm" onClick={() => open(null, preset)} aria-label={label} title={label} aria-haspopup="dialog">
        <CalendarPlus className="i i-sm" />
      </button>
    );
  }
  return (
    <button type="button" className={buttonClass(variant)} onClick={() => open(null, preset)} aria-haspopup="dialog">
      <CalendarPlus className="i i-sm" />{label}
    </button>
  );
}

export function EditCourseButton({ ev, children = "Modifier" }: { ev: EventData; children?: ReactNode }) {
  const { open } = useContext(PlanningCtx);
  return (
    <button type="button" className={buttonClass("default", "sm")} onClick={() => open(ev)} aria-haspopup="dialog">
      <Pencil className="i i-sm" />{children}
    </button>
  );
}

const TONES: Record<string, CSSProperties> = {
  presentiel: { background: "var(--ink)", color: "var(--on-ink)", borderColor: "var(--ink)" },
  distanciel: { background: "var(--roi-tint)", color: "var(--roi-2)", borderColor: "var(--roi-line)" },
  entreprise: { background: "var(--bg-3)", color: "var(--text)", borderColor: "var(--line)" },
  conflict: { background: "var(--rouge-tint)", color: "var(--rouge-ink)", borderColor: "var(--rouge)" },
  annulee: { background: "var(--bg)", color: "var(--text-4)", borderColor: "var(--line)", borderStyle: "dashed", textDecoration: "line-through" },
};

export function eventStyle(ev: Pick<EventData, "mode" | "status" | "conflict">): CSSProperties {
  if (ev.status === "annulee") return TONES.annulee!;
  if (ev.conflict) return TONES.conflict!;
  return TONES[ev.mode] ?? TONES.presentiel!;
}

/** Bloc d'un cours dans la grille semaine (positionné par le parent). */
export function CourseBlock({ ev, style, compact }: { ev: EventData; style: CSSProperties; compact?: boolean }) {
  const { open } = useContext(PlanningCtx);
  const label = `${ev.sessionName} · ${ev.title}, ${ev.start} – ${ev.end}${ev.trainerName ? `, ${ev.trainerName}` : ""}${ev.roomLabel ? `, ${ev.roomLabel}` : ""}${ev.status === "annulee" ? " (annulé)" : ev.conflict ? " (conflit)" : ""}`;
  return (
    <button
      type="button"
      onClick={() => open(ev)}
      aria-label={`Modifier : ${label}`}
      title={label}
      className="planning-ev"
      style={{
        position: "absolute", borderRadius: 8, padding: "5px 7px", border: "1px solid", overflow: "hidden",
        display: "flex", flexDirection: "column", gap: 1, fontSize: 11.5, lineHeight: 1.3, textAlign: "left", cursor: "pointer",
        ...eventStyle(ev), ...style,
      }}
    >
      <span className="strong truncate" style={{ width: "100%" }}>{ev.sessionName}</span>
      {!compact ? <span className="truncate" style={{ opacity: 0.85, width: "100%" }}>{ev.title}</span> : null}
      <span className="truncate mono" style={{ opacity: 0.8, fontSize: 10.5, width: "100%" }}>{ev.start}–{ev.end}{ev.roomLabel && ev.mode === "presentiel" ? ` · ${ev.roomLabel}` : ev.mode === "distanciel" ? " · à distance" : ev.mode === "entreprise" ? " · entreprise" : ""}</span>
      {!compact && ev.trainerName ? <span className="truncate" style={{ opacity: 0.8, width: "100%" }}>{ev.trainerName}</span> : null}
    </button>
  );
}

/** Pastille d'un cours dans la vue mois. */
export function CourseChip({ ev }: { ev: EventData }) {
  const { open } = useContext(PlanningCtx);
  const s = eventStyle(ev);
  return (
    <button
      type="button"
      onClick={() => open(ev)}
      className={cn("row g4 truncate")}
      title={`${ev.start} ${ev.sessionName} · ${ev.title}`}
      style={{ ...s, border: "1px solid", borderColor: s.borderColor, borderRadius: 6, padding: "2px 6px", fontSize: 11, width: "100%", textAlign: "left", cursor: "pointer" }}
    >
      <span className="mono" style={{ opacity: 0.8 }}>{ev.start}</span>
      <span className="truncate">{ev.sessionName}</span>
    </button>
  );
}

/** Groupe de cours simultanés trop nombreux pour la grille : « + N cours » ouvre la liste. */
export function OverflowBlock({ events, style, label }: { events: EventData[]; style: CSSProperties; label: string }) {
  const { open } = useContext(PlanningCtx);
  const [show, setShow] = useState(false);
  const conflicts = events.filter((e) => e.conflict && e.status !== "annulee").length;
  return (
    <>
      <button
        type="button"
        onClick={() => setShow(true)}
        aria-haspopup="dialog"
        title={label}
        style={{
          position: "absolute", borderRadius: 8, border: "1px dashed var(--line)", background: "var(--bg-2)", color: "var(--text-2)",
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, fontSize: 11.5, cursor: "pointer", ...style,
        }}
      >
        <span className="strong">+{events.length}</span>
        <span className="xs muted">cours</span>
        {conflicts ? <span className="xs c-rouge strong">{conflicts} ⚠</span> : null}
      </button>
      <Modal open={show} onClose={() => setShow(false)} title={label} description="Cours simultanés sur ce créneau. Sélectionnez-en un pour le modifier." width={620}>
        <div className="list" style={{ maxHeight: "60vh", overflow: "auto" }}>
          {events.map((e) => (
            <button
              key={e.id}
              type="button"
              className="list-item"
              onClick={() => { setShow(false); open(e); }}
              style={{ textAlign: "left", background: "none", border: 0, borderBottom: "1px solid var(--line-2)", cursor: "pointer", width: "100%" }}
            >
              <span aria-hidden="true" style={{ width: 10, height: 34, borderRadius: 4, flex: "none", border: "1px solid", ...eventStyle(e) }} />
              <span className="col grow" style={{ minWidth: 0 }}>
                <span className="small strong truncate" style={{ textDecoration: e.status === "annulee" ? "line-through" : undefined }}>{e.sessionName} · {e.title}</span>
                <span className="xs muted truncate">{e.start}–{e.end} · {e.trainerName ?? "Formateur à définir"} · {e.mode === "presentiel" ? e.roomLabel ?? "Sans salle" : MODE_LABEL[e.mode]}</span>
              </span>
              {e.status === "annulee" ? <span className="badge badge-outline">Annulé</span> : e.conflict ? <span className="badge badge-rouge">Conflit</span> : null}
            </button>
          ))}
        </div>
      </Modal>
    </>
  );
}
