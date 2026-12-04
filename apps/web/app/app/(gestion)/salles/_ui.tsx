import { asc, db, eq, site } from "@trame/db";
import { Field } from "@trame/ui";
import { Save } from "lucide-react";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { saveSalle } from "./actions";

export type SiteOpt = { id: string; label: string };

export async function siteOptions(orgId: string): Promise<SiteOpt[]> {
  const rows = await db.select({ id: site.id, name: site.name, city: site.city }).from(site).where(eq(site.organizationId, orgId)).orderBy(asc(site.name));
  return rows.map((s) => ({ id: s.id, label: `${s.name} (${s.city})` }));
}

/** Formulaire salle (création / modification). */
export function SalleForm({ id, sites, defaults }: { id: string | null; sites: SiteOpt[]; defaults?: { name?: string; capacity?: number; siteId?: string | null } }) {
  const d = defaults ?? {};
  const p = id ? `sa-${id.slice(0, 8)}` : "sa-new";
  return (
    <ActionForm action={saveSalle.bind(null, id)} className="col g12">
      <Field label="Nom de la salle" htmlFor={`${p}-name`}><input id={`${p}-name`} name="name" className="input" defaultValue={d.name ?? ""} required minLength={2} maxLength={80} placeholder="Salle Vanille" /></Field>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Site" htmlFor={`${p}-site`}>
          <select id={`${p}-site`} name="siteId" className="select" defaultValue={d.siteId ?? sites[0]?.id ?? ""}>
            <option value="">Sans site</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Capacité (places)" htmlFor={`${p}-cap`}><input id={`${p}-cap`} name="capacity" type="number" min={1} max={500} className="input" defaultValue={d.capacity ?? 20} /></Field>
      </div>
      <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…"><Save className="i i-sm" />{id ? "Enregistrer" : "Ajouter la salle"}</SubmitButton></div>
    </ActionForm>
  );
}
