"use client";
import { useMemo, useState } from "react";
import { CreatableSelect, type Created, type CreatableOption } from "./creatable-select";

/**
 * Couples de champs liés (formation → session, entreprise → tuteur) avec création à la volée.
 * Les éléments créés restent proposés même si l'autre champ change.
 */

type FormationLite = { id: string; title: string };
type SessionLite = { id: string; name: string; formationId: string };

export function FormationSessionFields({
  formations, sessions, formationId = "", sessionId = "", prefix, labels, formationRequired, emptyFormation = "À définir", emptySession = "À définir",
  sessionHint, sites, filterSessions = false,
}: {
  formations: FormationLite[];
  sessions: SessionLite[];
  formationId?: string | null;
  sessionId?: string | null;
  prefix: string;
  labels?: { formation?: string; session?: string };
  formationRequired?: boolean;
  emptyFormation?: string;
  emptySession?: string;
  sessionHint?: string;
  sites?: { id: string; label: string }[];
  /** N'afficher que les sessions de la formation choisie (sinon toutes, groupées par formation). */
  filterSessions?: boolean;
}) {
  const [extraF, setExtraF] = useState<FormationLite[]>([]);
  const [extraS, setExtraS] = useState<SessionLite[]>([]);
  const [f, setF] = useState(formationId ?? "");
  const [s, setS] = useState(sessionId ?? "");
  const allF = useMemo(() => [...formations, ...extraF.filter((x) => !formations.some((y) => y.id === x.id))], [formations, extraF]);
  const allS = useMemo(() => [...sessions, ...extraS.filter((x) => !sessions.some((y) => y.id === x.id))], [sessions, extraS]);
  const title = useMemo(() => new Map(allF.map((x) => [x.id, x.title])), [allF]);
  const fOpts: CreatableOption[] = allF.map((x) => ({ value: x.id, label: x.title }));
  const sOpts: CreatableOption[] = allS
    .filter((x) => !filterSessions || !f || x.formationId === f)
    .map((x) => ({ value: x.id, label: x.name, group: filterSessions && f ? undefined : title.get(x.formationId), meta: { formationId: x.formationId } }));

  return (
    <>
      <div className="field">
        <label className="label" htmlFor={`${prefix}-formation`}>{labels?.formation ?? "Formation"}</label>
        <CreatableSelect
          id={`${prefix}-formation`} name="formationId" options={fOpts} value={f} required={formationRequired}
          emptyLabel={formationRequired ? undefined : emptyFormation} placeholder="Choisir une formation"
          onChange={(v) => {
            setF(v);
            const cur = allS.find((x) => x.id === s);
            if (cur && v && cur.formationId !== v) setS("");
          }}
          create={{ kind: "formation" }}
          onCreated={(c: Created) => setExtraF((xs) => [...xs, { id: c.id, title: c.label }])}
        />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${prefix}-session`}>{labels?.session ?? "Session"}</label>
        <CreatableSelect
          id={`${prefix}-session`} name="sessionId" options={sOpts} value={s} emptyLabel={emptySession} placeholder="Choisir une session"
          onChange={(v, o) => {
            setS(v);
            const fid = o?.meta?.formationId;
            if (v && fid && fid !== f) setF(fid);
          }}
          create={{ kind: "session", context: { formationId: f || undefined }, formations: allF.map((x) => ({ id: x.id, label: x.title })), sites }}
          onCreated={(c) => setExtraS((xs) => [...xs, { id: c.id, name: c.label, formationId: c.meta?.formationId ?? f }])}
        />
        {sessionHint ? <span className="hint">{sessionHint}</span> : null}
      </div>
    </>
  );
}

type CompanyLite = { id: string; name: string; city?: string | null; opco?: string | null };
type TutorLite = { id: string; name: string; companyId: string; jobTitle?: string | null };

export function CompanyTutorFields({
  companies, tutors, companyId = "", tutorId = "", prefix, labels, companyRequired, emptyCompany = "Sans entreprise", emptyTutor = "Aucun", onCompanyChange,
}: {
  companies: CompanyLite[];
  tutors: TutorLite[];
  companyId?: string | null;
  tutorId?: string | null;
  prefix: string;
  labels?: { company?: string; tutor?: string };
  companyRequired?: boolean;
  emptyCompany?: string;
  emptyTutor?: string;
  onCompanyChange?: (c: CompanyLite | null) => void;
}) {
  const [extraC, setExtraC] = useState<CompanyLite[]>([]);
  const [extraT, setExtraT] = useState<TutorLite[]>([]);
  const [c, setC] = useState(companyId ?? "");
  const [t, setT] = useState(tutorId ?? "");
  const allC = useMemo(() => [...companies, ...extraC.filter((x) => !companies.some((y) => y.id === x.id))], [companies, extraC]);
  const allT = useMemo(() => [...tutors, ...extraT.filter((x) => !tutors.some((y) => y.id === x.id))], [tutors, extraT]);
  const cOpts: CreatableOption[] = allC.map((x) => ({ value: x.id, label: x.name, hint: x.city ?? undefined }));
  const tOpts: CreatableOption[] = allT.filter((x) => x.companyId === c).map((x) => ({ value: x.id, label: x.name, hint: x.jobTitle ?? undefined }));

  return (
    <>
      <div className="field">
        <label className="label" htmlFor={`${prefix}-company`}>{labels?.company ?? "Entreprise"}{companyRequired ? <span className="c-rouge"> *</span> : null}</label>
        <CreatableSelect
          id={`${prefix}-company`} name="companyId" options={cOpts} value={c} required={companyRequired}
          emptyLabel={companyRequired ? undefined : emptyCompany} placeholder="Choisir une entreprise…"
          onChange={(v) => {
            setC(v);
            setT("");
            onCompanyChange?.(allC.find((x) => x.id === v) ?? null);
          }}
          create={{ kind: "entreprise" }}
          onCreated={(x) => {
            const co = { id: x.id, name: x.label, city: x.meta?.city ?? null, opco: x.meta?.opco ?? null };
            setExtraC((xs) => [...xs, co]);
            onCompanyChange?.(co);
          }}
        />
      </div>
      <div className="field">
        <label className="label" htmlFor={`${prefix}-tutor`}>{labels?.tutor ?? "Maître d'apprentissage / tuteur"}</label>
        <CreatableSelect
          id={`${prefix}-tutor`} name="tutorId" options={tOpts} value={t} disabled={!c}
          emptyLabel={c ? emptyTutor : "Choisissez d'abord l'entreprise"} placeholder={c ? "Choisir un tuteur…" : "Choisissez d'abord l'entreprise"}
          onChange={(v) => setT(v)}
          create={c ? { kind: "tuteur", context: { companyId: c } } : undefined}
          onCreated={(x) => setExtraT((xs) => [...xs, { id: x.id, name: x.label, companyId: x.meta?.companyId ?? c, jobTitle: x.hint ?? null }])}
        />
      </div>
    </>
  );
}
