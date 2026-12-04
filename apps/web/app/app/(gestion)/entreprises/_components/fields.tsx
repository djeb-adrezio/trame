import { OPCOS } from "@trame/core";
import type { company, jobOffer, tutor } from "@trame/db";
import { OFFER_STATUSES } from "@/lib/app/entreprises";
import { CreatableSelect } from "../../../_components/creatable-select";

const SECTORS = ["Commerce", "Hôtellerie-restauration", "BTP", "Santé", "Numérique", "Transport-logistique", "Services à la personne", "Industrie agroalimentaire", "Banque-assurance", "Administration"];

type Company = typeof company.$inferSelect;
type Tutor = typeof tutor.$inferSelect;
type Offer = typeof jobOffer.$inferSelect;

/** Champs du formulaire entreprise (création / édition). */
export function CompanyFields({ c, prefix = "c" }: { c?: Company | null; prefix?: string }) {
  const id = (k: string) => `${prefix}-${k}`;
  return (
    <>
      {c ? <input type="hidden" name="id" value={c.id} /> : null}
      <div className="field"><label className="label" htmlFor={id("name")}>Raison sociale</label><input id={id("name")} name="name" className="input" required defaultValue={c?.name ?? ""} /></div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 12 }}>
        <div className="field"><label className="label" htmlFor={id("siret")}>SIRET</label><input id={id("siret")} name="siret" className="input mono" inputMode="numeric" placeholder="14 chiffres" defaultValue={c?.siret ?? ""} /></div>
        <div className="field"><label className="label" htmlFor={id("city")}>Commune</label><input id={id("city")} name="city" className="input" placeholder="Saint-Denis" defaultValue={c?.city ?? ""} /></div>
        <div className="field">
          <label className="label" htmlFor={id("sector")}>Secteur</label>
          <input id={id("sector")} name="sector" className="input" list={id("sectors")} defaultValue={c?.sector ?? ""} />
          <datalist id={id("sectors")}>{SECTORS.map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <div className="field">
          <label className="label" htmlFor={id("opco")}>OPCO</label>
          <CreatableSelect id={id("opco")} name="opco" defaultValue={c?.opco ?? ""} emptyLabel="Non renseigné" allowFree
            options={[...OPCOS, ...(c?.opco && !(OPCOS as readonly string[]).includes(c.opco) ? [c.opco] : [])].map((o) => ({ value: o, label: o }))} />
        </div>
        <div className="field"><label className="label" htmlFor={id("contact")}>Contact</label><input id={id("contact")} name="contactName" className="input" placeholder="Nom du contact RH" defaultValue={c?.contactName ?? ""} /></div>
        <div className="field"><label className="label" htmlFor={id("email")}>E-mail</label><input id={id("email")} name="email" type="email" className="input" defaultValue={c?.email ?? ""} /></div>
        <div className="field"><label className="label" htmlFor={id("phone")}>Téléphone</label><input id={id("phone")} name="phone" className="input" placeholder="0262 00 00 00" defaultValue={c?.phone ?? ""} /></div>
      </div>
      <label className="check"><input type="checkbox" name="partner" defaultChecked={c ? c.partner : true} />Entreprise partenaire du centre</label>
    </>
  );
}

/** Champs du formulaire tuteur. */
export function TutorFields({ companyId, t, prefix = "t" }: { companyId: string; t?: Tutor | null; prefix?: string }) {
  const id = (k: string) => `${prefix}-${k}`;
  return (
    <>
      <input type="hidden" name="companyId" value={companyId} />
      {t ? <input type="hidden" name="id" value={t.id} /> : null}
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div className="field"><label className="label" htmlFor={id("first")}>Prénom</label><input id={id("first")} name="firstName" className="input" required defaultValue={t?.firstName ?? ""} /></div>
        <div className="field"><label className="label" htmlFor={id("last")}>Nom</label><input id={id("last")} name="lastName" className="input" required defaultValue={t?.lastName ?? ""} /></div>
        <div className="field"><label className="label" htmlFor={id("email")}>E-mail</label><input id={id("email")} name="email" type="email" className="input" defaultValue={t?.email ?? ""} /></div>
        <div className="field"><label className="label" htmlFor={id("phone")}>Téléphone</label><input id={id("phone")} name="phone" className="input" defaultValue={t?.phone ?? ""} /></div>
      </div>
      <div className="field"><label className="label" htmlFor={id("job")}>Fonction</label><input id={id("job")} name="jobTitle" className="input" placeholder="Responsable de magasin" defaultValue={t?.jobTitle ?? ""} /></div>
    </>
  );
}

/** Champs du formulaire offre d'alternance. */
export function OfferFields({ companyId, o, formations, prefix = "o" }: { companyId: string; o?: Offer | null; formations: { id: string; title: string }[]; prefix?: string }) {
  const id = (k: string) => `${prefix}-${k}`;
  return (
    <>
      <input type="hidden" name="companyId" value={companyId} />
      {o ? <input type="hidden" name="id" value={o.id} /> : null}
      <div className="field"><label className="label" htmlFor={id("title")}>Intitulé du poste</label><input id={id("title")} name="title" className="input" required placeholder="Alternant(e) vendeur conseil" defaultValue={o?.title ?? ""} /></div>
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
        <div className="field">
          <label className="label" htmlFor={id("formation")}>Formation préparée</label>
          <CreatableSelect id={id("formation")} name="formationId" defaultValue={o?.formationId ?? ""} emptyLabel="Toutes formations"
            options={formations.map((f) => ({ value: f.id, label: f.title }))} create={{ kind: "formation" }} />
        </div>
        <div className="field"><label className="label" htmlFor={id("city")}>Commune</label><input id={id("city")} name="city" className="input" defaultValue={o?.city ?? ""} placeholder="Celle de l'entreprise" /></div>
        <div className="field"><label className="label" htmlFor={id("start")}>Début souhaité</label><input id={id("start")} name="startDate" type="date" className="input" defaultValue={o?.startDate ?? ""} /></div>
        <div className="field">
          <label className="label" htmlFor={id("status")}>Statut</label>
          <select id={id("status")} name="status" className="select" defaultValue={o?.status ?? "ouverte"}>
            {Object.entries(OFFER_STATUSES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      </div>
      <div className="field"><label className="label" htmlFor={id("desc")}>Description</label><textarea id={id("desc")} name="description" className="textarea" defaultValue={o?.description ?? ""} placeholder="Missions, horaires, qualités recherchées…" /></div>
    </>
  );
}
