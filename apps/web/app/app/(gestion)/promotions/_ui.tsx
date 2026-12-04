import { STAFF_ROLES } from "@trame/core";
import { and, asc, db, eq, formation, inArray, member, site, user } from "@trame/db";
import { Field } from "@trame/ui";
import { Save } from "lucide-react";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { SESSION_STATUS_LABEL } from "../catalogue/_ui";
import { savePromotion } from "./actions";

export type Opt = { id: string; label: string };
export type PromotionOptions = { formations: Opt[]; sites: Opt[]; referents: Opt[] };

/** Listes de choix du formulaire promotion (toujours limitées à l'espace). */
export async function promotionOptions(orgId: string): Promise<PromotionOptions> {
  const [formations, sites, team] = await Promise.all([
    db.select({ id: formation.id, title: formation.title }).from(formation).where(eq(formation.organizationId, orgId)).orderBy(asc(formation.title)),
    db.select({ id: site.id, name: site.name, city: site.city }).from(site).where(eq(site.organizationId, orgId)).orderBy(asc(site.name)),
    db.select({ id: user.id, name: user.name }).from(member).innerJoin(user, eq(user.id, member.userId))
      .where(and(eq(member.organizationId, orgId), inArray(member.role, [...STAFF_ROLES, "formateur"]))).orderBy(asc(user.name)),
  ]);
  return {
    formations: formations.map((f) => ({ id: f.id, label: f.title })),
    sites: sites.map((s) => ({ id: s.id, label: `${s.name} (${s.city})` })),
    referents: team.map((u) => ({ id: u.id, label: u.name })),
  };
}

type Defaults = { formationId?: string | null; name?: string; siteId?: string | null; startDate?: string; endDate?: string; capacity?: number; status?: string; referentUserId?: string | null };

/** Formulaire de création / modification d'une promotion (listes de choix simples). */
export function PromotionForm({ id, options, defaults }: { id: string | null; options: PromotionOptions; defaults?: Defaults }) {
  const d = defaults ?? {};
  const p = id ? `pr-${id.slice(0, 8)}` : "pr-new";
  return (
    <ActionForm action={savePromotion.bind(null, id)} className="col g12">
      <Field label="Formation" htmlFor={`${p}-formation`}>
        <select id={`${p}-formation`} name="formationId" className="select" defaultValue={d.formationId ?? ""} required>
          <option value="" disabled>Choisir une formation</option>
          {options.formations.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
        </select>
      </Field>
      <Field label="Nom de la promotion" htmlFor={`${p}-name`} hint="Par exemple « BTS MCO 2027-2029 » ou « SST — mars 2027 ».">
        <input id={`${p}-name`} name="name" className="input" defaultValue={d.name ?? ""} required minLength={3} maxLength={120} />
      </Field>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Début" htmlFor={`${p}-start`}><input id={`${p}-start`} name="startDate" type="date" className="input" defaultValue={d.startDate ?? ""} required /></Field>
        <Field label="Fin" htmlFor={`${p}-end`}><input id={`${p}-end`} name="endDate" type="date" className="input" defaultValue={d.endDate ?? ""} required /></Field>
        <Field label="Site" htmlFor={`${p}-site`}>
          <select id={`${p}-site`} name="siteId" className="select" defaultValue={d.siteId ?? ""}>
            <option value="">Distanciel / non défini</option>
            {options.sites.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Capacité (places)" htmlFor={`${p}-cap`}><input id={`${p}-cap`} name="capacity" type="number" min={1} max={500} className="input" defaultValue={d.capacity ?? 20} /></Field>
        <Field label="Référent pédagogique" htmlFor={`${p}-ref`}>
          <select id={`${p}-ref`} name="referentUserId" className="select" defaultValue={d.referentUserId ?? ""}>
            <option value="">Non désigné</option>
            {options.referents.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </Field>
        <Field label="Statut" htmlFor={`${p}-status`}>
          <select id={`${p}-status`} name="status" className="select" defaultValue={d.status ?? "ouverte"}>
            {Object.entries(SESSION_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </div>
      <div className="row g8" style={{ justifyContent: "flex-end" }}>
        <SubmitButton pendingLabel="Enregistrement…"><Save className="i i-sm" />{id ? "Enregistrer la promotion" : "Créer la promotion"}</SubmitButton>
      </div>
    </ActionForm>
  );
}
