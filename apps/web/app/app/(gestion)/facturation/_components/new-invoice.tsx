"use client";
import { Plus } from "lucide-react";
import { useState } from "react";
import { PAYER_TYPES } from "@/lib/app/facturation-labels";
import { ActionForm, SubmitButton } from "../../../_components/action-form";
import { Dialog } from "../../../_components/dialog";
import { createInvoice } from "../actions";

export type ContractOption = { id: string; label: string; payerType: string; payerName: string; amount: string; object: string };

export function NewInvoiceButton({ contracts }: { contracts: ContractOption[] }) {
  const [contractId, setContractId] = useState("");
  const [payerType, setPayerType] = useState("opco");
  const [payerName, setPayerName] = useState("");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  return (
    <Dialog trigger={<><Plus className="i i-sm" />Nouvelle facture</>} triggerClassName="btn btn-primary" title="Nouvelle facture"
      description="Le numéro est attribué automatiquement (F-AAAA-NNNN). Vous pouvez partir d'un contrat pour pré-remplir le financeur et le montant." width={620}>
      <ActionForm action={createInvoice} className="col g16">
        <div className="field">
          <label className="label" htmlFor="i-contract">Contrat (facultatif)</label>
          <select id="i-contract" name="contractId" className="select" value={contractId} onChange={(e) => {
            const id = e.target.value;
            setContractId(id);
            const c = contracts.find((x) => x.id === id);
            if (c) { setPayerType(c.payerType); setPayerName(c.payerName); setAmount(c.amount); setLabel(c.object); }
          }}>
            <option value="">Sans contrat (formation intra, particulier…)</option>
            {contracts.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </div>
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))", gap: 14 }}>
          <div className="field">
            <label className="label" htmlFor="i-ptype">Type de financeur</label>
            <select id="i-ptype" name="payerType" className="select" value={payerType} onChange={(e) => setPayerType(e.target.value)}>
              {Object.entries(PAYER_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="field">
            <label className="label" htmlFor="i-pname">Financeur</label>
            <input id="i-pname" name="payerName" className="input" required value={payerName} onChange={(e) => setPayerName(e.target.value)} placeholder="ex. OPCO EP, Région Réunion…" />
          </div>
        </div>
        <div className="field">
          <label className="label" htmlFor="i-label">Objet</label>
          <input id="i-label" name="label" className="input" required minLength={3} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="ex. Prise en charge NPEC — échéance 1" />
        </div>
        <div className="field">
          <label className="label" htmlFor="i-amount">Montant (€)</label>
          <input id="i-amount" name="amount" className="input num" inputMode="decimal" required value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="ex. 3 400,00" />
          <span className="hint">Organismes de formation : exonération de TVA (article 261-4-4° a du CGI) si applicable.</span>
        </div>
        <label className="check"><input type="checkbox" name="emit" />Émettre immédiatement (échéance à 30 jours)</label>
        <div className="row" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Création…">Créer la facture</SubmitButton></div>
      </ActionForm>
    </Dialog>
  );
}
