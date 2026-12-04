import { Handshake } from "lucide-react";
import type { MatchCandidate, MatchOffer, MatchTutor } from "@/lib/app/entreprises";
import { ActionForm, SubmitButton } from "../../../_components/action-form";
import { CreatableSelect } from "../../../_components/creatable-select";
import { Dialog } from "../../../_components/dialog";
import { placeLearner } from "../actions";

/**
 * Modale « Placer » : affecte le candidat à l'entreprise de l'offre (ou à l'entreprise donnée),
 * tuteur optionnel, offre marquée pourvue si coché.
 */
export function PlaceDialog({ candidate, offer, company, tutors, candidates, triggerClassName = "btn btn-sm btn-primary", label = "Placer" }: {
  candidate?: MatchCandidate;
  offer?: MatchOffer;
  company?: { id: string; name: string };
  tutors: MatchTutor[];
  /** Si aucun candidat n'est fixé : liste de choix. */
  candidates?: MatchCandidate[];
  triggerClassName?: string;
  label?: string;
}) {
  const companyId = offer?.companyId ?? company?.id ?? "";
  const companyName = offer?.companyName ?? company?.name ?? "";
  const list = tutors.filter((t) => t.companyId === companyId);
  const key = `${candidate?.id ?? "x"}-${offer?.id ?? companyId}`;
  return (
    <Dialog
      title={candidate ? `Placer ${candidate.name}` : `Placer un candidat chez ${companyName}`}
      description={`${companyName}${offer ? ` — ${offer.title}` : ""}. Le candidat passe à l'étape Entreprise du Fil.`}
      triggerClassName={triggerClassName}
      trigger={<><Handshake className="i i-sm" />{label}</>}
    >
      <ActionForm action={placeLearner} className="col g12">
        <input type="hidden" name="companyId" value={companyId} />
        {offer ? <input type="hidden" name="offerId" value={offer.id} /> : null}
        {candidate ? <input type="hidden" name="learnerId" value={candidate.id} /> : (
          <div className="field">
            <label className="label" htmlFor={`pl-l-${key}`}>Candidat admis sans entreprise</label>
            <CreatableSelect id={`pl-l-${key}`} name="learnerId" required placeholder="Choisir un candidat"
              options={(candidates ?? []).map((c) => ({ value: c.id, label: c.name, hint: [c.formationTitle, c.city].filter(Boolean).join(" · ") || undefined }))}
              create={{ kind: "apprenant", context: { filStep: "admission" }, label: "Nouveau candidat…" }} />
          </div>
        )}
        <div className="field">
          <label className="label" htmlFor={`pl-t-${key}`}>Maître d'apprentissage / tuteur</label>
          <CreatableSelect id={`pl-t-${key}`} name="tutorId" defaultValue={list.length === 1 ? list[0]!.id : ""} emptyLabel="À désigner plus tard"
            options={list.map((t) => ({ value: t.id, label: t.name, hint: t.jobTitle ?? undefined }))}
            create={companyId ? { kind: "tuteur", context: { companyId } } : undefined} />
          {list.length === 0 ? <span className="hint">Aucun tuteur enregistré pour cette entreprise : créez-le depuis ce champ.</span> : null}
        </div>
        {offer ? <label className="check"><input type="checkbox" name="markFilled" defaultChecked />Marquer l'offre « {offer.title} » comme pourvue</label> : null}
        <div className="row g8" style={{ justifyContent: "flex-end" }}>
          <SubmitButton pendingLabel="Placement…"><Handshake className="i i-sm" />Confirmer le placement</SubmitButton>
        </div>
      </ActionForm>
    </Dialog>
  );
}
