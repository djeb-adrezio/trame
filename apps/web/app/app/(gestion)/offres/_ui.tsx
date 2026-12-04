import { and, asc, company, db, eq, formation } from "@trame/db";
import { Field } from "@trame/ui";
import { Briefcase, Save } from "lucide-react";
import { OFFER_STATUSES } from "@/lib/app/entreprises";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { saveOffer } from "../entreprises/actions";
import { CreatableSelect } from "../../_components/creatable-select";

export type Opt = { id: string; label: string };

/** Entreprises et formations proposées dans le formulaire d'offre (limitées à l'espace). */
export async function offerOptions(orgId: string): Promise<{ companies: Opt[]; formations: Opt[] }> {
  const [cs, fs] = await Promise.all([
    db.select({ id: company.id, name: company.name, city: company.city }).from(company).where(eq(company.organizationId, orgId)).orderBy(asc(company.name)),
    db.select({ id: formation.id, title: formation.title }).from(formation).where(and(eq(formation.organizationId, orgId))).orderBy(asc(formation.title)),
  ]);
  return {
    companies: cs.map((c) => ({ id: c.id, label: c.city ? `${c.name} (${c.city})` : c.name })),
    formations: fs.map((f) => ({ id: f.id, label: f.title })),
  };
}

type Defaults = { id?: string; companyId?: string; formationId?: string | null; title?: string; city?: string | null; startDate?: string | null; description?: string | null; status?: string };

/** Formulaire d'offre d'alternance avec choix de l'entreprise (listes de choix simples). */
export function OfferForm({ options, defaults }: { options: { companies: Opt[]; formations: Opt[] }; defaults?: Defaults }) {
  const d = defaults ?? {};
  const p = d.id ? `of-${d.id.slice(0, 8)}` : "of-new";
  return (
    <ActionForm action={saveOffer} className="col g12">
      {d.id ? <input type="hidden" name="id" value={d.id} /> : null}
      <Field label="Entreprise" htmlFor={`${p}-company`}>
        <CreatableSelect id={`${p}-company`} name="companyId" defaultValue={d.companyId ?? ""} required placeholder="Choisir une entreprise"
          options={options.companies.map((c) => ({ value: c.id, label: c.label }))} create={{ kind: "entreprise" }} />
      </Field>
      <Field label="Intitulé du poste" htmlFor={`${p}-title`}><input id={`${p}-title`} name="title" className="input" required minLength={3} maxLength={140} placeholder="Alternant(e) vendeur conseil" defaultValue={d.title ?? ""} /></Field>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        <Field label="Formation préparée" htmlFor={`${p}-formation`}>
          <CreatableSelect id={`${p}-formation`} name="formationId" defaultValue={d.formationId ?? ""} emptyLabel="Toutes formations"
            options={options.formations.map((f) => ({ value: f.id, label: f.label }))} create={{ kind: "formation" }} />
        </Field>
        <Field label="Commune" htmlFor={`${p}-city`}><input id={`${p}-city`} name="city" className="input" defaultValue={d.city ?? ""} placeholder="Celle de l'entreprise" /></Field>
        <Field label="Début souhaité" htmlFor={`${p}-start`}><input id={`${p}-start`} name="startDate" type="date" className="input" defaultValue={d.startDate ?? ""} /></Field>
        <Field label="Statut" htmlFor={`${p}-status`}>
          <select id={`${p}-status`} name="status" className="select" defaultValue={d.status ?? "ouverte"}>
            {Object.entries(OFFER_STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Description" htmlFor={`${p}-desc`}><textarea id={`${p}-desc`} name="description" className="textarea" defaultValue={d.description ?? ""} placeholder="Missions, horaires, qualités recherchées…" /></Field>
      <div className="row g8" style={{ justifyContent: "flex-end" }}>
        <SubmitButton pendingLabel="Enregistrement…">{d.id ? <><Save className="i i-sm" />Enregistrer l'offre</> : <><Briefcase className="i i-sm" />Publier l'offre</>}</SubmitButton>
      </div>
    </ActionForm>
  );
}
