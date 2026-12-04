"use client";
import { DOMAINES, FUNDINGS, NIVEAUX } from "@trame/core";
import { Field } from "@trame/ui";
import { ArrowDown, ArrowUp, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { ActionResult } from "@/lib/app/result";
import { ActionForm, SubmitButton } from "../../../_components/action-form";

type Block = { title: string; hours?: number; skills: string[] };
export type FormationData = {
  title: string; subtitle: string | null; slug: string; kind: string; domain: string; level: number | null;
  rncpCode: string | null; certifier: string | null; durationHours: number | null; durationLabel: string | null; rhythm: string | null;
  objectives: string[]; prerequisites: string | null; audience: string | null; programme: Block[];
  methods: string | null; evaluationMethods: string | null; accessDelay: string | null; accessibility: string | null; outcomes: string | null;
  priceCents: number | null; priceLabel: string | null; fundings: string[]; siteIds: string[];
  indicators: { reussite?: number; satisfaction?: number; insertion?: number; abandon?: number; annee?: number } | null;
};

const KINDS = { apprentissage: "Apprentissage", continue: "Formation continue", les_deux: "Mixte (alternance et continue)" };
const TABS = [
  { key: "fiche", label: "Fiche" },
  { key: "programme", label: "Objectifs & programme" },
  { key: "acces", label: "Accès & financement" },
  { key: "indicateurs", label: "Indicateurs de résultats" },
] as const;

export function FormationForm({ action, f, sites }: {
  action: (prev: ActionResult<unknown> | null, fd: FormData) => Promise<ActionResult<unknown>>;
  f: FormationData;
  sites: { id: string; label: string }[];
}) {
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("fiche");
  const [objectives, setObjectives] = useState<string[]>(f.objectives.length ? f.objectives : [""]);
  const [blocks, setBlocks] = useState<Block[]>(f.programme);
  const domains = DOMAINES.includes(f.domain as (typeof DOMAINES)[number]) ? [...DOMAINES] : [f.domain, ...DOMAINES];
  const fundingKeys = [...new Set([...Object.keys(FUNDINGS), ...f.fundings])];
  const fundingLabel = (k: string) => (FUNDINGS as Record<string, string>)[k] ?? (k === "apprentissage" ? "Apprentissage (NPEC)" : k);
  const price = f.priceCents != null ? String(f.priceCents / 100).replace(".", ",") : "";
  const ind = f.indicators ?? {};

  const setBlock = (i: number, patch: Partial<Block>) => setBlocks((bs) => bs.map((b, j) => (j === i ? { ...b, ...patch } : b)));
  const move = (i: number, d: -1 | 1) => setBlocks((bs) => {
    const j = i + d;
    if (j < 0 || j >= bs.length) return bs;
    const c = [...bs];
    [c[i], c[j]] = [c[j]!, c[i]!];
    return c;
  });
  const totalHours = blocks.reduce((a, b) => a + (b.hours ?? 0), 0);

  const panel = (key: string) => ({ hidden: tab !== key, role: "tabpanel" as const, id: `panel-${key}`, "aria-labelledby": `tab-${key}` });

  return (
    <ActionForm action={action} className="col g16" closeOnSuccess={false}>
      <input type="hidden" name="objectives" value={JSON.stringify(objectives.map((o) => o.trim()).filter(Boolean))} />
      <input type="hidden" name="programme" value={JSON.stringify(blocks.filter((b) => b.title.trim()).map((b) => ({ title: b.title.trim(), hours: b.hours, skills: b.skills.map((s) => s.trim()).filter(Boolean) })))} />
      <div className="tabs" role="tablist" aria-label="Sections de la fiche">
        {TABS.map((t) => (
          <button key={t.key} id={`tab-${t.key}`} type="button" role="tab" aria-selected={tab === t.key} aria-controls={`panel-${t.key}`} className={`tab${tab === t.key ? " on" : ""}`} onClick={() => setTab(t.key)}>
            {t.label}
            {t.key === "programme" ? <span className="badge">{blocks.length}</span> : null}
          </button>
        ))}
      </div>

      <div {...panel("fiche")} className="col g12">
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 12 }}>
          <Field label="Intitulé" htmlFor="f-title"><input id="f-title" name="title" className="input" defaultValue={f.title} /></Field>
          <Field label="Sous-titre" htmlFor="f-subtitle"><input id="f-subtitle" name="subtitle" className="input" defaultValue={f.subtitle ?? ""} placeholder="En alternance" /></Field>
          <Field label="Adresse (slug)" htmlFor="f-slug" hint="Unique dans votre catalogue. Laissé vide : généré depuis l'intitulé."><input id="f-slug" name="slug" className="input mono" defaultValue={f.slug} /></Field>
          <Field label="Type" htmlFor="f-kind">
            <select id="f-kind" name="kind" className="select" defaultValue={f.kind}>
              {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Domaine" htmlFor="f-domain">
            <select id="f-domain" name="domain" className="select" defaultValue={f.domain}>
              {domains.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </Field>
          <Field label="Niveau de qualification" htmlFor="f-level">
            <select id="f-level" name="level" className="select" defaultValue={f.level ?? ""}>
              <option value="">Sans niveau</option>
              {Object.entries(NIVEAUX).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Field>
          <Field label="Code RNCP / RS" htmlFor="f-rncp"><input id="f-rncp" name="rncpCode" className="input mono" defaultValue={f.rncpCode ?? ""} placeholder="RNCP38368" /></Field>
          <Field label="Certificateur" htmlFor="f-cert"><input id="f-cert" name="certifier" className="input" defaultValue={f.certifier ?? ""} /></Field>
          <Field label="Durée (heures)" htmlFor="f-hours"><input id="f-hours" name="durationHours" type="number" min={1} className="input" defaultValue={f.durationHours ?? ""} /></Field>
          <Field label="Durée affichée" htmlFor="f-dlabel"><input id="f-dlabel" name="durationLabel" className="input" defaultValue={f.durationLabel ?? ""} placeholder="2 ans" /></Field>
          <Field label="Rythme" htmlFor="f-rhythm"><input id="f-rhythm" name="rhythm" className="input" defaultValue={f.rhythm ?? ""} placeholder="2 jours au centre · 3 jours en entreprise" /></Field>
        </div>
        <Field label="Public visé" htmlFor="f-audience"><textarea id="f-audience" name="audience" className="textarea" style={{ minHeight: 64 }} defaultValue={f.audience ?? ""} /></Field>
        <Field label="Prérequis" htmlFor="f-prereq"><textarea id="f-prereq" name="prerequisites" className="textarea" style={{ minHeight: 64 }} defaultValue={f.prerequisites ?? ""} /></Field>
        <fieldset className="col g8" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label" style={{ marginBottom: 6 }}>Sites où la formation est dispensée</legend>
          <div className="row g8 wrap">
            {sites.map((s) => (
              <label key={s.id} className="chip" style={{ cursor: "pointer" }}>
                <input type="checkbox" name="siteIds" value={s.id} defaultChecked={f.siteIds.includes(s.id)} style={{ accentColor: "var(--ink)" }} />{s.label}
              </label>
            ))}
            {sites.length === 0 ? <span className="small muted">Aucun site : ajoutez-en dans l'onglet « Sites et salles » du catalogue.</span> : null}
          </div>
        </fieldset>
      </div>

      <div {...panel("programme")} className="col g16">
        <div className="col g8">
          <span className="label">Objectifs (visibles sur le catalogue)</span>
          {objectives.map((o, i) => (
            <div key={i} className="row g8">
              <input className="input" aria-label={`Objectif ${i + 1}`} value={o} onChange={(e) => setObjectives((xs) => xs.map((x, j) => (j === i ? e.target.value : x)))} placeholder="Être capable de…" />
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Retirer l'objectif ${i + 1}`} onClick={() => setObjectives((xs) => xs.filter((_, j) => j !== i))}><X className="i i-sm" /></button>
            </div>
          ))}
          <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setObjectives((xs) => [...xs, ""])}><Plus className="i i-sm" />Ajouter un objectif</button>
        </div>
        <div className="col g10">
          <div className="row between"><span className="label">Programme — blocs de compétences</span><span className="xs muted num">{totalHours} h au total</span></div>
          {blocks.map((b, i) => (
            <div key={i} className="card-sunk col g8">
              <div className="row g8">
                <span className="badge badge-outline">Bloc {i + 1}</span>
                <input className="input grow" aria-label={`Intitulé du bloc ${i + 1}`} value={b.title} onChange={(e) => setBlock(i, { title: e.target.value })} placeholder="Intitulé du bloc" />
                <input className="input num" style={{ width: 96 }} type="number" min={0} aria-label={`Heures du bloc ${i + 1}`} value={b.hours ?? ""} onChange={(e) => setBlock(i, { hours: e.target.value === "" ? undefined : Number(e.target.value) })} placeholder="Heures" />
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Monter le bloc" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp className="i i-sm" /></button>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Descendre le bloc" disabled={i === blocks.length - 1} onClick={() => move(i, 1)}><ArrowDown className="i i-sm" /></button>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={`Supprimer le bloc ${i + 1}`} onClick={() => setBlocks((bs) => bs.filter((_, j) => j !== i))}><Trash2 className="i i-sm" /></button>
              </div>
              <Field label="Compétences (une par ligne)" htmlFor={`b-skills-${i}`}>
                <textarea id={`b-skills-${i}`} className="textarea" style={{ minHeight: 64 }} value={b.skills.join("\n")} onChange={(e) => setBlock(i, { skills: e.target.value.split("\n") })} />
              </Field>
            </div>
          ))}
          <button type="button" className="btn btn-sm" style={{ alignSelf: "flex-start" }} onClick={() => setBlocks((bs) => [...bs, { title: "", skills: [] }])}><Plus className="i i-sm" />Ajouter un bloc</button>
        </div>
        <Field label="Méthodes mobilisées" htmlFor="f-methods"><textarea id="f-methods" name="methods" className="textarea" style={{ minHeight: 64 }} defaultValue={f.methods ?? ""} /></Field>
        <Field label="Modalités d'évaluation" htmlFor="f-eval"><textarea id="f-eval" name="evaluationMethods" className="textarea" style={{ minHeight: 64 }} defaultValue={f.evaluationMethods ?? ""} /></Field>
        <Field label="Débouchés et suites de parcours" htmlFor="f-outcomes"><textarea id="f-outcomes" name="outcomes" className="textarea" style={{ minHeight: 64 }} defaultValue={f.outcomes ?? ""} /></Field>
      </div>

      <div {...panel("acces")} className="col g12">
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 12 }}>
          <Field label="Délai d'accès" htmlFor="f-delay"><input id="f-delay" name="accessDelay" className="input" defaultValue={f.accessDelay ?? ""} placeholder="Entrée sous 15 jours" /></Field>
          <Field label="Prix (€ TTC)" htmlFor="f-price" hint="Laissez vide si la formation est prise en charge."><input id="f-price" name="price" inputMode="decimal" className="input num" defaultValue={price} placeholder="890" /></Field>
          <Field label="Mention de prix" htmlFor="f-plabel"><input id="f-plabel" name="priceLabel" className="input" defaultValue={f.priceLabel ?? ""} placeholder="Prise en charge à 100 % par l'OPCO" /></Field>
        </div>
        <Field label="Accessibilité handicap" htmlFor="f-access"><textarea id="f-access" name="accessibility" className="textarea" style={{ minHeight: 64 }} defaultValue={f.accessibility ?? ""} /></Field>
        <fieldset className="col g8" style={{ border: 0, padding: 0, margin: 0 }}>
          <legend className="label" style={{ marginBottom: 6 }}>Financements possibles</legend>
          <div className="row g8 wrap">
            {fundingKeys.map((k) => (
              <label key={k} className="chip" style={{ cursor: "pointer" }}>
                <input type="checkbox" name="fundings" value={k} defaultChecked={f.fundings.includes(k)} style={{ accentColor: "var(--ink)" }} />{fundingLabel(k)}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div {...panel("indicateurs")} className="col g12">
        <p className="small muted">Qualiopi, indicateur 2 : publiez les résultats de vos dernières promotions (en %).</p>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: 12 }}>
          <Field label="Taux de réussite (%)" htmlFor="i-r"><input id="i-r" name="ind_reussite" type="number" min={0} max={100} className="input num" defaultValue={ind.reussite ?? ""} /></Field>
          <Field label="Satisfaction (%)" htmlFor="i-s"><input id="i-s" name="ind_satisfaction" type="number" min={0} max={100} className="input num" defaultValue={ind.satisfaction ?? ""} /></Field>
          <Field label="Insertion à 6 mois (%)" htmlFor="i-i"><input id="i-i" name="ind_insertion" type="number" min={0} max={100} className="input num" defaultValue={ind.insertion ?? ""} /></Field>
          <Field label="Abandon / rupture (%)" htmlFor="i-a"><input id="i-a" name="ind_abandon" type="number" min={0} max={100} className="input num" defaultValue={ind.abandon ?? ""} /></Field>
          <Field label="Année de référence" htmlFor="i-y"><input id="i-y" name="ind_annee" type="number" min={2000} max={2100} className="input num" defaultValue={ind.annee ?? ""} /></Field>
        </div>
      </div>

      <div className="row g8" style={{ justifyContent: "flex-end", borderTop: "1px solid var(--line)", paddingTop: 14 }}>
        <SubmitButton pendingLabel="Enregistrement…">Enregistrer la fiche</SubmitButton>
      </div>
    </ActionForm>
  );
}
