"use client";
import { Plus } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { ActionForm, SubmitButton } from "../../../_components/action-form";
import { Dialog } from "../../../_components/dialog";
import { createContract } from "../actions";
import { ContractFields, type CompanyOption, type TutorOption } from "./contract-fields";

export type LearnerOption = { id: string; name: string; companyId: string | null; tutorId: string | null; formation: string | null; step: string; startDate: string | null; endDate: string | null };

export function NewContractButton({ learners, companies, tutors, initialLearnerId }: {
  learners: LearnerOption[];
  companies: CompanyOption[];
  tutors: TutorOption[];
  initialLearnerId?: string | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const initial = learners.find((l) => l.id === initialLearnerId) ?? null;
  const [open, setOpen] = useState(!!initial);
  const [learnerId, setLearnerId] = useState(initial?.id ?? "");
  const current = learners.find((l) => l.id === learnerId) ?? null;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => { setOpen(v); if (!v && initialLearnerId) router.replace(pathname, { scroll: false }); }}
      trigger={<><Plus className="i i-sm" />Nouveau contrat</>}
      triggerClassName="btn btn-primary"
      title="Nouveau contrat"
      description="Le contrat est créé en brouillon. Vous pourrez ensuite pré-remplir le CERFA avec Boost."
      width={720}
    >
      <ActionForm action={createContract} className="col g16">
        <div className="field">
          <label className="label" htmlFor="c-learner">Apprenant <span className="c-rouge">*</span></label>
          <select id="c-learner" name="learnerId" className="select" required value={learnerId} onChange={(e) => setLearnerId(e.target.value)}>
            <option value="">Choisir un apprenant…</option>
            {learners.map((l) => <option key={l.id} value={l.id}>{l.name}{l.formation ? ` — ${l.formation}` : ""}</option>)}
          </select>
          <span className="hint">Apprenants admis ou en recherche d'entreprise en premier.</span>
        </div>
        <ContractFields
          key={learnerId || "vide"}
          companies={companies}
          tutors={tutors}
          initial={{ companyId: current?.companyId, tutorId: current?.tutorId, funder: companies.find((c) => c.id === current?.companyId)?.opco ?? "", startDate: current?.startDate, endDate: current?.endDate }}
        />
        <div className="row g8" style={{ justifyContent: "flex-end" }}>
          <SubmitButton pendingLabel="Création…">Créer le contrat</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
