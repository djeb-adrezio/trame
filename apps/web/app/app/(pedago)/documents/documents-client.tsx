"use client";

import { DOC_KINDS, SAMPLE_VARS, TEMPLATE_VARIABLES, renderTemplate, unknownVariables } from "@/lib/pedago/templates";
import { Alert } from "@trame/ui";
import { AlertTriangle, FilePlus2, Files, Pencil } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CreatableSelect } from "../../_components/creatable-select";
import { ActionForm, FormModal, SubmitButton } from "../_ui/forms";
import { bulkDocuments, generateDocuments, saveTemplate } from "./actions";

type Tpl = { id: string; kind: string; name: string; body: string };

function TemplateFields({ tpl }: { tpl?: Tpl }) {
  const [body, setBody] = useState(tpl?.body ?? "");
  const ref = useRef<HTMLTextAreaElement>(null);
  const preview = useMemo(() => renderTemplate(body, SAMPLE_VARS), [body]);
  const unknown = useMemo(() => unknownVariables(body), [body]);
  const insert = (key: string) => {
    const el = ref.current;
    const token = `{{${key}}}`;
    if (!el) { setBody((b) => b + token); return; }
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = body.slice(0, start) + token + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(start + token.length, start + token.length); });
  };
  return (
    <>
      {tpl ? <input type="hidden" name="id" value={tpl.id} /> : null}
      <div className="row g12 wrap">
        <label className="field" style={{ flex: "1 1 180px" }}>
          <span className="label">Type</span>
          <select name="kind" className="select" defaultValue={tpl?.kind ?? "attestation"}>
            {DOC_KINDS.filter((k) => !["pv", "releve", "cerfa", "justificatif"].includes(k.key)).map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </label>
        <label className="field" style={{ flex: "2 1 260px" }}>
          <span className="label">Nom du modèle</span>
          <input name="name" className="input" defaultValue={tpl?.name} required maxLength={120} placeholder="Attestation d'assiduité" data-autofocus />
        </label>
      </div>
      <div className="field">
        <span className="label">Variables</span>
        <div className="row g4 wrap" role="group" aria-label="Insérer une variable">
          {TEMPLATE_VARIABLES.map((v) => (
            <button key={v.key} type="button" className="chip xs" title={`${v.label} — ex. ${v.example}`} onClick={() => insert(v.key)}>{`{{${v.key}}}`}</button>
          ))}
        </div>
      </div>
      <label className="field">
        <span className="label">Texte</span>
        <textarea ref={ref} name="body" className="textarea mono" rows={10} value={body} onChange={(e) => setBody(e.target.value)} required style={{ fontSize: 12.5 }} />
        <span className="hint xs faint">Une ligne vide sépare deux paragraphes dans le PDF.</span>
      </label>
      {unknown.length ? (
        <Alert tone="rouge" icon={AlertTriangle} title="Variables inconnues">{unknown.map((u) => `{{${u}}}`).join(", ")} : vérifiez l&apos;orthographe.</Alert>
      ) : null}
      <details className="card-sunk small" open={!!body}>
        <summary className="strong" style={{ cursor: "pointer" }}>Aperçu avec un exemple</summary>
        <p style={{ whiteSpace: "pre-wrap", marginTop: 8, color: "var(--text-2)" }}>{preview || "—"}</p>
      </details>
    </>
  );
}

/** Création / modification d'un modèle (variables insérables, aperçu en direct). */
export function TemplateButton({ tpl, label, variant = "default", iconOnly }: { tpl?: Tpl; label: string; variant?: "primary" | "default" | "ghost"; iconOnly?: boolean }) {
  return (
    <FormModal
      label={iconOnly ? "" : label}
      ariaLabel={iconOnly ? label : undefined}
      icon={tpl ? <Pencil className="i i-sm" /> : <FilePlus2 className="i i-sm" />}
      variant={variant}
      size="sm"
      triggerClassName={iconOnly ? "btn-icon" : undefined}
      title={tpl ? "Modifier le modèle" : "Nouveau modèle"}
      description="Les variables {{…}} sont remplacées par les données de chaque apprenant à la génération."
      action={saveTemplate}
      submitLabel={tpl ? "Enregistrer" : "Créer le modèle"}
      width={720}
    >
      <TemplateFields tpl={tpl} />
    </FormModal>
  );
}

/** Génération en masse d'un modèle pour une session. */
export function GenerateButton({ templates, sessions, presetTemplateId, label = "Générer en masse", variant = "primary" }: {
  templates: Array<{ id: string; name: string; kind: string }>;
  sessions: Array<{ id: string; name: string; learners: number }>;
  presetTemplateId?: string;
  label?: string;
  variant?: "primary" | "default" | "ghost";
}) {
  const [tplId, setTplId] = useState(presetTemplateId ?? templates[0]?.id ?? "");
  const [extraTpl, setExtraTpl] = useState<Array<{ id: string; name: string; kind: string }>>([]);
  const allTpl = [...templates, ...extraTpl];
  const kind = allTpl.find((t) => t.id === tplId)?.kind;
  return (
    <FormModal
      label={label}
      icon={<Files className="i i-sm" />}
      variant={variant}
      size={variant === "primary" ? "md" : "sm"}
      title="Génération en masse"
      description="Un PDF par apprenant actif de la session, archivé dans les documents."
      action={generateDocuments}
      submitLabel="Générer"
      width={560}
    >
      <div className="field">
        <label className="label" htmlFor="gen-template">Modèle</label>
        <CreatableSelect id="gen-template" name="templateId" value={tplId} onChange={(v) => setTplId(v)} required placeholder="Choisir un modèle…"
          options={allTpl.map((t) => ({ value: t.id, label: t.name, hint: DOC_KINDS.find((k) => k.key === t.kind)?.label }))}
          create={{ kind: "modele" }}
          onCreated={(c) => setExtraTpl((xs) => [...xs, { id: c.id, name: c.label, kind: c.meta?.kind ?? "attestation" }])} />
      </div>
      <label className="field">
        <span className="label">Session</span>
        <select name="sessionId" className="select" required defaultValue="">
          <option value="" disabled>Choisir une session…</option>
          {sessions.map((s) => <option key={s.id} value={s.id} disabled={!s.learners}>{s.name} · {s.learners} apprenant{s.learners > 1 ? "s" : ""}</option>)}
        </select>
      </label>
      {kind === "convocation" ? (
        <div className="row g12">
          <label className="field" style={{ flex: 1 }}><span className="label">Date ({"{{date}}"})</span><input type="date" name="date" className="input" /></label>
          <label className="field" style={{ width: 140 }}><span className="label">Heure ({"{{heure}}"})</span><input type="time" name="time" className="input" /></label>
        </div>
      ) : null}
      <fieldset className="col g6" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label" style={{ marginBottom: 6 }}>Statut des documents</legend>
        <label className="check small"><input type="radio" name="status" value="genere" defaultChecked={kind !== "certificat_realisation"} /> Remis tel quel (pas de signature attendue)</label>
        <label className="check small"><input type="radio" name="status" value="a_signer" defaultChecked={kind === "certificat_realisation"} /> À signer (suivi de signature)</label>
      </fieldset>
      <label className="check small"><input type="checkbox" name="email" /> Envoyer aussi chaque document par e-mail à l&apos;apprenant</label>
    </FormModal>
  );
}

/** Barre d'actions groupées : les cases du tableau sont rattachées au formulaire `bulk-docs`. */
export function BulkBar() {
  const router = useRouter();
  const [n, setN] = useState(0);
  const all = useRef<HTMLInputElement>(null);
  const boxes = () => document.querySelectorAll<HTMLInputElement>('input[name="ids"][form="bulk-docs"]');
  useEffect(() => {
    const onChange = (e: Event) => {
      const t = e.target as HTMLInputElement | null;
      if (t?.name === "ids" && t.getAttribute("form") === "bulk-docs") setN([...boxes()].filter((c) => c.checked).length);
    };
    document.addEventListener("change", onChange);
    return () => document.removeEventListener("change", onChange);
  }, []);
  const toggleAll = (checked: boolean) => {
    boxes().forEach((c) => { c.checked = checked; });
    if (all.current) all.current.checked = checked;
    setN(checked ? boxes().length : 0);
  };
  return (
    <ActionForm id="bulk-docs" action={bulkDocuments} onSuccess={() => { toggleAll(false); router.refresh(); }} className="row g8 wrap">
      <label className="check small">
        <input ref={all} type="checkbox" aria-label="Tout sélectionner sur cette page" onChange={(e) => toggleAll(e.currentTarget.checked)} />
        Tout sélectionner
      </label>
      <span className="xs faint" aria-live="polite" style={{ minWidth: 90 }}>{n ? `${n} sélectionné${n > 1 ? "s" : ""}` : ""}</span>
      <select name="bulk" className="select" aria-label="Action groupée" defaultValue="archive" style={{ width: 200 }}>
        <option value="a_signer">Demander la signature</option>
        <option value="signe">Marquer signés</option>
        <option value="archive">Archiver</option>
      </select>
      <SubmitButton size="sm" variant="default">Appliquer</SubmitButton>
    </ActionForm>
  );
}
