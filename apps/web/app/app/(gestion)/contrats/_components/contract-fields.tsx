"use client";
import { CONTRACT_TYPES, OPCOS } from "@trame/core";
import { useMemo, useState } from "react";
import { CreatableSelect } from "../../../_components/creatable-select";

export type CompanyOption = { id: string; name: string; opco: string | null };
export type TutorOption = { id: string; name: string; companyId: string };

/** Champs entreprise / tuteur / type / financeur / dates / montants (création et modification). */
export function ContractFields({ companies, tutors, initial }: {
  companies: CompanyOption[];
  tutors: TutorOption[];
  initial?: { type?: string; companyId?: string | null; tutorId?: string | null; funder?: string | null; startDate?: string | null; endDate?: string | null; trialEndDate?: string | null; npec?: string; total?: string };
}) {
  const [type, setType] = useState(initial?.type ?? "apprentissage");
  const [companyId, setCompanyId] = useState(initial?.companyId ?? "");
  const [tutorId, setTutorId] = useState(initial?.tutorId ?? "");
  const [funder, setFunder] = useState(initial?.funder ?? "");
  // Entreprises et tuteurs créés à la volée depuis les champs (sans recharger le formulaire).
  const [extraCompanies, setExtraCompanies] = useState<CompanyOption[]>([]);
  const [extraTutors, setExtraTutors] = useState<TutorOption[]>([]);
  const allCompanies = useMemo(() => [...companies, ...extraCompanies], [companies, extraCompanies]);
  const companyTutors = useMemo(() => [...tutors, ...extraTutors].filter((t) => t.companyId === companyId), [tutors, extraTutors, companyId]);
  const alternance = type === "apprentissage" || type === "professionnalisation";
  const funderOptions = useMemo(() => {
    const base: string[] = alternance ? [...OPCOS] : type === "cpf" ? ["Caisse des Dépôts (CPF)"] : ["Région Réunion", "France Travail", "Agefiph", "Entreprise", "Financement personnel"];
    return funder && !base.includes(funder) ? [funder, ...base] : base;
  }, [alternance, type, funder]);

  return (
    <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 14 }}>
      <div className="field">
        <label className="label" htmlFor="c-type">Type de contrat</label>
        <select id="c-type" name="type" className="select" value={type} onChange={(e) => { setType(e.target.value); setFunder(""); }}>
          {Object.entries(CONTRACT_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div className="field">
        <label className="label" htmlFor="c-company">Entreprise {alternance ? <span className="c-rouge">*</span> : null}</label>
        <CreatableSelect
          id="c-company" name="companyId" value={companyId} required={alternance}
          options={allCompanies.map((c) => ({ value: c.id, label: c.name }))}
          placeholder="Choisir une entreprise…" emptyLabel={alternance ? undefined : "Aucune"}
          onChange={(id) => {
            setCompanyId(id);
            setTutorId("");
            const co = allCompanies.find((c) => c.id === id);
            if (alternance && co?.opco && !funder) setFunder(co.opco);
          }}
          create={{ kind: "entreprise" }}
          onCreated={(c) => {
            const co = { id: c.id, name: c.label, opco: c.meta?.opco ?? null };
            setExtraCompanies((xs) => [...xs, co]);
            if (alternance && co.opco && !funder) setFunder(co.opco);
          }}
        />
      </div>
      <div className="field">
        <label className="label" htmlFor="c-tutor">Maître d'apprentissage / tuteur</label>
        <CreatableSelect
          id="c-tutor" name="tutorId" value={tutorId} disabled={!companyId}
          options={companyTutors.map((t) => ({ value: t.id, label: t.name }))}
          placeholder={companyId ? "Choisir…" : "Choisissez d'abord l'entreprise"}
          emptyLabel={companyId ? (companyTutors.length ? "Aucun" : "Aucun tuteur enregistré") : "Choisissez d'abord l'entreprise"}
          onChange={(id) => setTutorId(id)}
          create={companyId ? { kind: "tuteur", context: { companyId } } : undefined}
          onCreated={(t) => setExtraTutors((xs) => [...xs, { id: t.id, name: t.label, companyId: t.meta?.companyId ?? companyId }])}
        />
      </div>
      <div className="field">
        <label className="label" htmlFor="c-funder">Financeur</label>
        <CreatableSelect
          id="c-funder" name="funder" value={funder} allowFree
          options={funderOptions.map((o) => ({ value: o, label: o }))}
          placeholder="Choisir un financeur…" emptyLabel="Non renseigné"
          onChange={(v) => setFunder(v)}
        />
        <span className="hint">Un autre financeur ? Saisissez son nom.</span>
      </div>
      <div className="field">
        <label className="label" htmlFor="c-start">Début d'exécution</label>
        <input id="c-start" name="startDate" type="date" className="input" defaultValue={initial?.startDate ?? ""} />
      </div>
      <div className="field">
        <label className="label" htmlFor="c-end">Fin du contrat</label>
        <input id="c-end" name="endDate" type="date" className="input" defaultValue={initial?.endDate ?? ""} />
      </div>
      <div className="field">
        <label className="label" htmlFor="c-trial">Fin de période d'essai</label>
        <input id="c-trial" name="trialEndDate" type="date" className="input" defaultValue={initial?.trialEndDate ?? ""} />
        <span className="hint">Par défaut : 45 jours après le début (apprentissage).</span>
      </div>
      <div className="field">
        <label className="label" htmlFor="c-npec">NPEC annuel (€)</label>
        <input id="c-npec" name="npec" inputMode="decimal" className="input" placeholder="ex. 8 500" defaultValue={initial?.npec ?? ""} />
        <span className="hint">Niveau de prise en charge fixé par la branche.</span>
      </div>
      <div className="field">
        <label className="label" htmlFor="c-total">Coût total du parcours (€)</label>
        <input id="c-total" name="total" inputMode="decimal" className="input" placeholder="ex. 17 000" defaultValue={initial?.total ?? ""} />
      </div>
    </div>
  );
}
