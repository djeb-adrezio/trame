"use client";
import { DOMAINES, NIVEAUX, OPCOS } from "@trame/core";
import { Spinner } from "@trame/ui";
import { AlertTriangle } from "lucide-react";
import { useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { DOC_KINDS } from "@/lib/pedago/templates";
import type { ActionResult } from "@/lib/app/result";
import {
  quickCreateCompany, quickCreateFormation, quickCreateLearner, quickCreateRoom, quickCreateSession, quickCreateSite, quickCreateTemplate, quickCreateTutor,
  type Created,
} from "./creatable-actions";
import { Dialog, useDialog } from "./dialog";
import { useToast } from "./toaster";

export type { Created };

/** Types d'éléments qu'un champ peut créer à la volée. */
export type QuickKind = "entreprise" | "tuteur" | "formation" | "session" | "site" | "salle" | "apprenant" | "modele" | "intervenant";

type Opt = { id: string; label: string };

/** Configuration (sérialisable) de la création à la volée d'un champ. */
export type QuickCreateSpec = {
  kind: QuickKind;
  /** Valeurs imposées au nouvel élément (entreprise du tuteur, formation de la session…). */
  context?: Record<string, string | null | undefined>;
  /** Choix proposés dans la modale de création (formation d'une session, site d'une salle…). */
  formations?: Opt[];
  sites?: Opt[];
  /** Libellé de l'option quand rien n'est saisi (« Nouvelle entreprise… »). */
  label?: string;
  /** Préfixe ajouté à l'identifiant créé quand le champ attend une valeur typée (« learner:<id> »). */
  valuePrefix?: string;
};

export const QUICK_META: Record<QuickKind, { title: string; option: string; description?: string; submit: string }> = {
  entreprise: { title: "Nouvelle entreprise", option: "Nouvelle entreprise…", description: "Vous pourrez compléter sa fiche plus tard depuis la rubrique Entreprises.", submit: "Créer l'entreprise" },
  tuteur: { title: "Nouveau tuteur", option: "Nouveau tuteur…", description: "Maître d'apprentissage ou tuteur de l'entreprise choisie.", submit: "Ajouter le tuteur" },
  formation: { title: "Nouvelle formation", option: "Nouvelle formation…", description: "La fiche est créée en brouillon : vous la compléterez avant de la publier.", submit: "Créer la formation" },
  session: { title: "Nouvelle session", option: "Nouvelle session…", description: "Session ou promotion d'une formation, inscriptions ouvertes.", submit: "Créer la session" },
  site: { title: "Nouveau site", option: "Nouveau site…", description: "Lieu d'accueil de vos formations.", submit: "Ajouter le site" },
  salle: { title: "Nouvelle salle", option: "Nouvelle salle…", description: "Utilisée par le planning et l'émargement par QR code.", submit: "Ajouter la salle" },
  apprenant: { title: "Nouvelle fiche apprenant", option: "Nouvel apprenant…", description: "Une seule fiche suivra cette personne sur tout le Fil.", submit: "Créer la fiche" },
  modele: { title: "Nouveau modèle de document", option: "Nouveau modèle…", description: "Vous pourrez enrichir le texte depuis Documents › Modèles.", submit: "Créer le modèle" },
  intervenant: { title: "Intervenant extérieur", option: "Intervenant extérieur…", description: "Personne hors de l'équipe : son nom est enregistré sur le cours.", submit: "Utiliser cet intervenant" },
};

type QuickAction = (fd: FormData) => Promise<ActionResult<Created>>;

const ACTIONS: Record<Exclude<QuickKind, "intervenant">, QuickAction> = {
  entreprise: quickCreateCompany,
  tuteur: quickCreateTutor,
  formation: quickCreateFormation,
  session: quickCreateSession,
  site: quickCreateSite,
  salle: quickCreateRoom,
  apprenant: quickCreateLearner,
  modele: quickCreateTemplate,
};

/** « Marie Hoarau » → { first: "Marie", last: "Hoarau" } ; une adresse e-mail est reconnue. */
function splitName(text: string): { first: string; last: string; email: string } {
  const t = text.trim();
  if (/^\S+@\S+\.\S+$/.test(t)) return { first: "", last: "", email: t };
  const [first = "", ...rest] = t.split(/\s+/);
  return { first, last: rest.join(" "), email: "" };
}

const DEFAULT_TEMPLATE_BODY = "Je soussigné(e), {{signataire}}, atteste que {{nom_complet}} a suivi la formation {{formation}} ({{session}}).\n\nFait à {{ville}}, le {{aujourdhui}}.";

/**
 * Modale de création rapide. Le formulaire n'est jamais imbriqué dans le DOM du formulaire
 * parent (portail) et l'envoi ne se propage pas à lui : les champs déjà saisis sont conservés.
 */
export function QuickCreateDialog({ spec, open, initial, onClose, onCreated }: {
  spec: QuickCreateSpec;
  open: boolean;
  initial?: string;
  onClose: () => void;
  onCreated: (c: Created) => void;
}) {
  const meta = QUICK_META[spec.kind];
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }} title={meta.title} description={meta.description} width={spec.kind === "modele" ? 620 : 520}>
      {open ? <QuickForm spec={spec} initial={initial ?? ""} onCreated={onCreated} /> : null}
    </Dialog>
  );
}

function QuickForm({ spec, initial, onCreated }: { spec: QuickCreateSpec; initial: string; onCreated: (c: Created) => void }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<{ message: string; fields?: Record<string, string> } | null>(null);
  const toast = useToast();
  const dialog = useDialog();
  const meta = QUICK_META[spec.kind];
  const uid = useId();
  const id = (k: string) => `${uid}-${k}`;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    // Le formulaire est rendu dans un portail : sans cela, l'événement remonterait
    // (arbre React) jusqu'au formulaire parent et l'enverrait.
    e.preventDefault();
    e.stopPropagation();
    const fd = new FormData(e.currentTarget);
    for (const [k, v] of Object.entries(spec.context ?? {})) if (v && !fd.has(k)) fd.set(k, v);
    if (spec.kind === "intervenant") {
      const name = String(fd.get("name") ?? "").trim();
      if (name.length < 2) { setError({ message: "Indiquez le nom de l'intervenant." }); return; }
      onCreated({ id: `ext:${name}`, label: name, hint: "Intervenant extérieur" });
      dialog?.close();
      return;
    }
    const action = ACTIONS[spec.kind];
    start(async () => {
      const r = await action(fd);
      if (r.ok && r.data) {
        setError(null);
        toast({ tone: "succes", title: r.message ?? "Élément créé." });
        onCreated(r.data);
        dialog?.close();
      } else if (!r.ok) {
        setError({ message: r.error, fields: r.fieldErrors });
      }
    });
  };

  const name = splitName(initial);
  let fields: ReactNode;
  switch (spec.kind) {
    case "entreprise":
      fields = (
        <>
          <Fld id={id("name")} label="Raison sociale"><input id={id("name")} name="name" className="input" required minLength={2} maxLength={120} defaultValue={initial} /></Fld>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Fld id={id("city")} label="Commune"><input id={id("city")} name="city" className="input" placeholder="Saint-Denis" maxLength={80} /></Fld>
            <Fld id={id("opco")} label="OPCO">
              <select id={id("opco")} name="opco" className="select" defaultValue="">
                <option value="">Non renseigné</option>
                {OPCOS.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            </Fld>
            <Fld id={id("siret")} label="SIRET" hint="Facultatif"><input id={id("siret")} name="siret" className="input mono" inputMode="numeric" placeholder="14 chiffres" /></Fld>
            <Fld id={id("email")} label="E-mail" hint="Facultatif"><input id={id("email")} name="email" type="email" className="input" /></Fld>
          </div>
        </>
      );
      break;
    case "tuteur":
      fields = (
        <>
          {!spec.context?.companyId ? <p className="small c-rouge" role="alert">Choisissez d'abord l'entreprise du tuteur.</p> : null}
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Fld id={id("first")} label="Prénom"><input id={id("first")} name="firstName" className="input" required maxLength={80} defaultValue={name.first} /></Fld>
            <Fld id={id("last")} label="Nom"><input id={id("last")} name="lastName" className="input" required maxLength={80} defaultValue={name.last} /></Fld>
            <Fld id={id("email")} label="E-mail"><input id={id("email")} name="email" type="email" className="input" defaultValue={name.email} /></Fld>
            <Fld id={id("phone")} label="Téléphone"><input id={id("phone")} name="phone" type="tel" className="input" placeholder="0692 00 00 00" maxLength={30} /></Fld>
          </div>
          <Fld id={id("job")} label="Fonction"><input id={id("job")} name="jobTitle" className="input" placeholder="Responsable de magasin" maxLength={120} /></Fld>
        </>
      );
      break;
    case "formation":
      fields = (
        <>
          <Fld id={id("title")} label="Intitulé"><input id={id("title")} name="title" className="input" required minLength={3} maxLength={160} defaultValue={initial} placeholder="BTS Management commercial opérationnel" /></Fld>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Fld id={id("kind")} label="Type">
              <select id={id("kind")} name="kind" className="select" defaultValue="apprentissage">
                <option value="apprentissage">Apprentissage</option>
                <option value="continue">Formation continue</option>
                <option value="les_deux">Mixte</option>
              </select>
            </Fld>
            <Fld id={id("domain")} label="Domaine">
              <select id={id("domain")} name="domain" className="select" defaultValue="" required>
                <option value="" disabled>Choisir</option>
                {DOMAINES.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </Fld>
          </div>
          <Fld id={id("level")} label="Niveau">
            <select id={id("level")} name="level" className="select" defaultValue="">
              <option value="">Sans niveau (certification, module court)</option>
              {Object.entries(NIVEAUX).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </Fld>
        </>
      );
      break;
    case "session":
      fields = (
        <>
          {spec.context?.formationId ? null : (
            <Fld id={id("formation")} label="Formation">
              <select id={id("formation")} name="formationId" className="select" defaultValue="" required>
                <option value="" disabled>Choisir une formation</option>
                {(spec.formations ?? []).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </select>
            </Fld>
          )}
          <Fld id={id("name")} label="Nom de la session" hint="Par exemple « BTS MCO 2027-2029 » ou « SST — mars 2027 ».">
            <input id={id("name")} name="name" className="input" required minLength={3} maxLength={160} defaultValue={initial} />
          </Fld>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Fld id={id("start")} label="Début"><input id={id("start")} name="startDate" type="date" className="input" required /></Fld>
            <Fld id={id("end")} label="Fin"><input id={id("end")} name="endDate" type="date" className="input" required /></Fld>
            {spec.sites?.length ? (
              <Fld id={id("site")} label="Site">
                <select id={id("site")} name="siteId" className="select" defaultValue="">
                  <option value="">Distanciel / non défini</option>
                  {spec.sites.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </Fld>
            ) : null}
            <Fld id={id("cap")} label="Capacité"><input id={id("cap")} name="capacity" type="number" min={1} max={500} className="input" defaultValue={20} /></Fld>
          </div>
        </>
      );
      break;
    case "site":
      fields = (
        <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <Fld id={id("name")} label="Nom du site"><input id={id("name")} name="name" className="input" required minLength={2} maxLength={120} defaultValue={initial} placeholder="Antenne Sud" /></Fld>
          <Fld id={id("city")} label="Commune"><input id={id("city")} name="city" className="input" required minLength={2} maxLength={80} placeholder="Saint-Pierre" /></Fld>
        </div>
      );
      break;
    case "salle":
      fields = (
        <>
          <Fld id={id("name")} label="Nom de la salle"><input id={id("name")} name="name" className="input" required minLength={2} maxLength={120} defaultValue={initial} placeholder="Salle Vanille" /></Fld>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            {spec.context?.siteId ? null : (
              <Fld id={id("site")} label="Site">
                <select id={id("site")} name="siteId" className="select" defaultValue={spec.sites?.length === 1 ? spec.sites[0]!.id : ""} required>
                  <option value="" disabled>{spec.sites?.length ? "Choisir un site" : "Aucun site : créez-le dans le catalogue"}</option>
                  {(spec.sites ?? []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
              </Fld>
            )}
            <Fld id={id("cap")} label="Capacité (places)"><input id={id("cap")} name="capacity" type="number" min={1} max={500} className="input" defaultValue={20} /></Fld>
          </div>
        </>
      );
      break;
    case "apprenant":
      fields = (
        <>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Fld id={id("first")} label="Prénom"><input id={id("first")} name="firstName" className="input" required maxLength={80} defaultValue={name.first} autoComplete="off" /></Fld>
            <Fld id={id("last")} label="Nom"><input id={id("last")} name="lastName" className="input" required maxLength={80} defaultValue={name.last} autoComplete="off" /></Fld>
          </div>
          <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <Fld id={id("email")} label="E-mail" error={error?.fields?.email}><input id={id("email")} name="email" type="email" className="input" required defaultValue={name.email} autoComplete="off" /></Fld>
            <Fld id={id("phone")} label="Téléphone"><input id={id("phone")} name="phone" type="tel" className="input" placeholder="0692 00 00 00" maxLength={30} /></Fld>
          </div>
          {spec.context?.filStep ? null : <input type="hidden" name="filStep" value="preinscription" />}
        </>
      );
      break;
    case "modele":
      fields = (
        <>
          <div className="grid" style={{ gridTemplateColumns: "1fr 2fr", gap: 12 }}>
            <Fld id={id("kind")} label="Type">
              <select id={id("kind")} name="kind" className="select" defaultValue={spec.context?.kind ?? "attestation"}>
                {DOC_KINDS.filter((k) => !["pv", "releve", "cerfa", "justificatif"].includes(k.key)).map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
              </select>
            </Fld>
            <Fld id={id("name")} label="Nom du modèle"><input id={id("name")} name="name" className="input" required maxLength={120} defaultValue={initial} placeholder="Attestation d'assiduité" /></Fld>
          </div>
          <Fld id={id("body")} label="Texte" hint="Variables possibles : {{prenom}}, {{nom}}, {{formation}}, {{session}}, {{date_debut}}…">
            <textarea id={id("body")} name="body" className="textarea mono" rows={6} required minLength={20} defaultValue={DEFAULT_TEMPLATE_BODY} style={{ fontSize: 12.5 }} />
          </Fld>
        </>
      );
      break;
    case "intervenant":
      fields = <Fld id={id("name")} label="Prénom et nom"><input id={id("name")} name="name" className="input" required minLength={2} maxLength={80} defaultValue={initial} placeholder="Prénom Nom" /></Fld>;
      break;
  }

  return (
    <form className="col g12" onSubmit={onSubmit} aria-label={meta.title} noValidate={false}>
      {fields}
      {error ? (
        <p className="small c-rouge row g6" role="alert" style={{ alignItems: "flex-start" }}>
          <AlertTriangle className="i i-sm" aria-hidden="true" style={{ flex: "none", marginTop: 2 }} />{error.message}
        </p>
      ) : null}
      <div className="row g8" style={{ justifyContent: "flex-end" }}>
        <button type="button" className="btn" onClick={() => dialog?.close()}>Annuler</button>
        <button type="submit" className="btn btn-primary" disabled={pending} aria-busy={pending}>
          {pending ? <Spinner /> : null}{pending ? "Création…" : meta.submit}
        </button>
      </div>
    </form>
  );
}

function Fld({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="field">
      <label className="label" htmlFor={id}>{label}</label>
      {children}
      {error ? <span className="hint c-rouge">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}
