"use client";
import { Spinner } from "@trame/ui";
import { BookOpen, Building2, CalendarDays, CalendarPlus, DoorOpen, FileSignature, FileText, GraduationCap, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition, type ComponentType } from "react";
import { ContractFields } from "../(gestion)/contrats/_components/contract-fields";
import { createContract } from "../(gestion)/contrats/actions";
import { CourseForm } from "../(pedago)/planning/planning-client";
import { ActionForm, SubmitButton } from "./action-form";
import { quickChoices, quickModules, type QuickChoices } from "./creatable-actions";
import { CreatableSelect } from "./creatable-select";
import { Dialog } from "./dialog";
import { Popover } from "./popover";
import { QuickCreateDialog, type QuickKind } from "./quick-create";
import { useToast } from "./toaster";

type Entry = { key: QuickKind | "contrat" | "cours"; label: string; icon: ComponentType<{ className?: string }>; scope?: "base" | "contrat" | "cours"; module?: string };

const ENTRIES: Entry[] = [
  { key: "apprenant", label: "Apprenant", icon: GraduationCap },
  { key: "entreprise", label: "Entreprise", icon: Building2 },
  { key: "contrat", label: "Contrat", icon: FileSignature, scope: "contrat", module: "contrats" },
  { key: "formation", label: "Formation", icon: BookOpen, module: "catalogue" },
  { key: "session", label: "Session / promotion", icon: CalendarDays, scope: "base", module: "catalogue" },
  { key: "cours", label: "Cours au planning", icon: CalendarPlus, scope: "cours", module: "planning" },
  { key: "salle", label: "Salle", icon: DoorOpen, scope: "base", module: "catalogue" },
  { key: "modele", label: "Modèle de document", icon: FileText },
];

/**
 * Création rapide globale : bouton « + Nouveau » de la barre du haut, menu des éléments
 * et modale de création correspondante. Après création, la fiche s'ouvre.
 */
export function QuickNewButton() {
  const router = useRouter();
  const toast = useToast();
  const [modules, setModules] = useState<string[] | null>(null);
  useEffect(() => { let live = true; quickModules().then((m) => { if (live) setModules(m); }).catch(() => {}); return () => { live = false; }; }, []);
  const [kind, setKind] = useState<Entry["key"] | null>(null);
  const [choices, setChoices] = useState<QuickChoices | null>(null);
  const [loading, start] = useTransition();
  const entries = ENTRIES.filter((e) => !e.module || !modules || modules.includes(e.module));

  const pick = (e: Entry) => {
    if (!e.scope) { setChoices(null); setKind(e.key); return; }
    start(async () => {
      const r = await quickChoices(e.scope!);
      if (!r.ok || !r.data) { toast({ tone: "erreur", title: "Ouverture impossible", body: r.ok ? undefined : r.error }); return; }
      setChoices(r.data);
      setKind(e.key);
    });
  };
  const close = () => setKind(null);

  return (
    <>
      <Popover
        buttonClassName="btn btn-primary btn-sm"
        buttonStyle={{ height: 36 }}
        buttonLabel="Créer un nouvel élément"
        button={<>{loading ? <Spinner /> : <Plus className="i i-sm" />}Nouveau</>}
        width={250}
      >
        {(closeMenu) => (
          <div className="col" role="menu" aria-label="Créer" style={{ padding: 6 }}
            onKeyDown={(ev) => {
              if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
              ev.preventDefault();
              const items = Array.from(ev.currentTarget.querySelectorAll<HTMLButtonElement>("[role=menuitem]"));
              const i = items.indexOf(document.activeElement as HTMLButtonElement);
              items[(i + (ev.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
            }}>
            <div className="eyebrow" style={{ padding: "6px 10px 4px" }}>Créer</div>
            {entries.map((e, i) => {
              const Icon = e.icon;
              return (
                <button key={e.key} type="button" role="menuitem" className="nav-item" autoFocus={i === 0}
                  style={{ border: 0, background: "none", cursor: "pointer", width: "100%", textAlign: "left" }}
                  onClick={() => { closeMenu(); pick(e); }}>
                  <Icon className="i i-sm" />{e.label}
                </button>
              );
            })}
          </div>
        )}
      </Popover>

      {kind && kind !== "contrat" && kind !== "cours" ? (
        <QuickCreateDialog
          spec={{ kind, formations: choices?.formations, sites: choices?.sites }}
          open
          onClose={close}
          onCreated={(c) => { if (c.href) router.push(c.href); }}
        />
      ) : null}

      {kind === "contrat" && choices ? <QuickContractDialog choices={choices} onClose={close} /> : null}

      {kind === "cours" && choices ? (
        <Dialog open onOpenChange={(v) => { if (!v) close(); }} title="Planifier un cours" description="Les conflits de salle et de formateur sont vérifiés à l'enregistrement." width={620}>
          <CourseForm
            options={{
              sessions: choices.sessions, trainers: choices.trainers, rooms: choices.rooms,
              defaultDate: new Date().toISOString().slice(0, 10), formations: choices.formations, sites: choices.sites,
            }}
            ev={null}
            onClose={close}
          />
        </Dialog>
      ) : null}
    </>
  );
}

/** Nouveau contrat depuis n'importe quelle page (mêmes champs et même action que la rubrique Contrats). */
function QuickContractDialog({ choices, onClose }: { choices: QuickChoices; onClose: () => void }) {
  const [learnerId, setLearnerId] = useState("");
  const [extra, setExtra] = useState<QuickChoices["learners"]>([]);
  const learners = [...choices.learners, ...extra];
  const current = learners.find((l) => l.id === learnerId) ?? null;
  return (
    <Dialog open onOpenChange={(v) => { if (!v) onClose(); }} title="Nouveau contrat"
      description="Le contrat est créé en brouillon. Vous pourrez ensuite pré-remplir le CERFA avec Boost." width={720}>
      <ActionForm action={createContract} className="col g16">
        <div className="field">
          <label className="label" htmlFor="qc-learner">Apprenant <span className="c-rouge">*</span></label>
          <CreatableSelect
            id="qc-learner" name="learnerId" required value={learnerId} onChange={(v) => setLearnerId(v)} placeholder="Choisir un apprenant…"
            options={learners.map((l) => ({ value: l.id, label: l.name, hint: l.formation ?? undefined }))}
            create={{ kind: "apprenant", context: { filStep: "admission" } }}
            onCreated={(c) => setExtra((xs) => [...xs, { id: c.id, name: c.label, companyId: null, tutorId: null, formation: null, step: "admission", startDate: null, endDate: null }])}
          />
        </div>
        <ContractFields
          key={learnerId || "vide"}
          companies={choices.companies}
          tutors={choices.tutors}
          initial={{ companyId: current?.companyId, tutorId: current?.tutorId, funder: choices.companies.find((c) => c.id === current?.companyId)?.opco ?? "", startDate: current?.startDate, endDate: current?.endDate }}
        />
        <div className="row g8" style={{ justifyContent: "flex-end" }}>
          <SubmitButton pendingLabel="Création…">Créer le contrat</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
