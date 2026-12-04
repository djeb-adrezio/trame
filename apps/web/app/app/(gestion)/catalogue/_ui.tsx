import { Field } from "@trame/ui";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { saveRoom, saveSession, saveSite } from "./actions";

export const KIND_LABEL: Record<string, string> = { apprentissage: "Apprentissage", continue: "Formation continue", les_deux: "Mixte" };
export const SESSION_STATUS_LABEL: Record<string, string> = { planifiee: "Planifiée", ouverte: "Inscriptions ouvertes", en_cours: "En cours", terminee: "Terminée" };
export const SESSION_STATUS_TONE: Record<string, string> = { planifiee: "badge badge-outline", ouverte: "badge badge-roi", en_cours: "badge badge-mauve", terminee: "badge" };

export function levelLabel(level: number | null | undefined): string {
  return level ? `Niveau ${level}` : "—";
}

type Opt = { id: string; label: string };

export function SessionForm({ sessionId, formations, sites, defaults, lockFormation }: {
  sessionId: string | null;
  formations: Opt[];
  sites: Opt[];
  defaults?: { formationId?: string; name?: string; siteId?: string | null; startDate?: string; endDate?: string; capacity?: number; status?: string };
  lockFormation?: boolean;
}) {
  const d = defaults ?? {};
  return (
    <ActionForm action={saveSession.bind(null, sessionId)} className="col g12">
      {lockFormation && d.formationId ? <input type="hidden" name="formationId" value={d.formationId} /> : (
        <Field label="Formation" htmlFor="s-formation">
          <select id="s-formation" name="formationId" className="select" defaultValue={d.formationId ?? ""} required>
            <option value="" disabled>Choisir une formation</option>
            {formations.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </Field>
      )}
      <Field label="Nom de la session" htmlFor="s-name" hint="Par exemple « BTS MCO 2027-2029 » ou « SST — mars 2027 ».">
        <input id="s-name" name="name" className="input" defaultValue={d.name ?? ""} required minLength={3} />
      </Field>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Début" htmlFor="s-start"><input id="s-start" name="startDate" type="date" className="input" defaultValue={d.startDate ?? ""} required /></Field>
        <Field label="Fin" htmlFor="s-end"><input id="s-end" name="endDate" type="date" className="input" defaultValue={d.endDate ?? ""} required /></Field>
        <Field label="Site" htmlFor="s-site">
          <select id="s-site" name="siteId" className="select" defaultValue={d.siteId ?? ""}>
            <option value="">Distanciel / non défini</option>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Capacité" htmlFor="s-cap"><input id="s-cap" name="capacity" type="number" min={1} max={500} className="input" defaultValue={d.capacity ?? 20} /></Field>
      </div>
      <Field label="Statut" htmlFor="s-status">
        <select id="s-status" name="status" className="select" defaultValue={d.status ?? "ouverte"}>
          {Object.entries(SESSION_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <div className="row g8" style={{ justifyContent: "flex-end" }}>
        <SubmitButton pendingLabel="Enregistrement…">{sessionId ? "Enregistrer la session" : "Créer la session"}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function SiteForm({ siteId, defaults }: { siteId: string | null; defaults?: { name?: string; city?: string; address?: string | null; isHeadquarters?: boolean } }) {
  const d = defaults ?? {};
  return (
    <ActionForm action={saveSite.bind(null, siteId)} className="col g12">
      <Field label="Nom du site" htmlFor="site-name"><input id="site-name" name="name" className="input" defaultValue={d.name ?? ""} required placeholder="Antenne Sud" /></Field>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Commune" htmlFor="site-city"><input id="site-city" name="city" className="input" defaultValue={d.city ?? ""} required placeholder="Saint-Pierre" /></Field>
        <Field label="Adresse" htmlFor="site-address"><input id="site-address" name="address" className="input" defaultValue={d.address ?? ""} /></Field>
      </div>
      <label className="check"><input type="checkbox" name="isHeadquarters" defaultChecked={d.isHeadquarters} />Siège de l'organisme</label>
      <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton>{siteId ? "Enregistrer" : "Ajouter le site"}</SubmitButton></div>
    </ActionForm>
  );
}

export function RoomForm({ roomId, siteId, sites, defaults }: { roomId: string | null; siteId: string; sites: Opt[]; defaults?: { name?: string; capacity?: number } }) {
  const d = defaults ?? {};
  return (
    <ActionForm action={saveRoom.bind(null, roomId)} className="col g12">
      <Field label="Nom de la salle" htmlFor="room-name"><input id="room-name" name="name" className="input" defaultValue={d.name ?? ""} required placeholder="Salle Vanille" /></Field>
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Site" htmlFor="room-site">
          <select id="room-site" name="siteId" className="select" defaultValue={siteId}>
            {sites.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </Field>
        <Field label="Capacité (places)" htmlFor="room-cap"><input id="room-cap" name="capacity" type="number" min={1} max={500} className="input" defaultValue={d.capacity ?? 20} /></Field>
      </div>
      <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton>{roomId ? "Enregistrer" : "Ajouter la salle"}</SubmitButton></div>
    </ActionForm>
  );
}
