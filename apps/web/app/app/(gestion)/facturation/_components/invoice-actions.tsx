"use client";
import { Ban, Check, Mail, MoreHorizontal, Send, TriangleAlert } from "lucide-react";
import type { ActionResult } from "@/lib/app/result";
import { ActionButton } from "../../../_components/action-button";
import { Popover } from "../../../_components/popover";

type A = () => Promise<ActionResult<unknown>>;

/** Actions d'une ligne de facture (principale visible, secondaires dans un menu). */
export function InvoiceActions({ number, status, overdue, emit, pay, remind, late, cancel }: {
  number: string; status: string; overdue: boolean; emit: A; pay: A; remind: A; late: A; cancel: A;
}) {
  const open = status === "emise" || status === "en_retard";
  return (
    <div className="row g4" style={{ justifyContent: "flex-end" }}>
      {status === "brouillon" ? <ActionButton action={emit} className="btn btn-sm"><Send className="i i-sm" />Émettre</ActionButton> : null}
      {open ? <ActionButton action={pay} className="btn btn-sm"><Check className="i i-sm c-emeraude" />Payée</ActionButton> : null}
      {open || status === "brouillon" ? (
        <Popover button={<MoreHorizontal className="i i-sm" />} buttonClassName="btn btn-ghost btn-icon btn-sm" buttonLabel={`Autres actions pour la facture ${number}`} width={230}>
          <div className="col" style={{ padding: 6 }} role="menu">
            {open ? <ActionButton action={remind} className="nav-item w-full border-0 bg-transparent cursor-pointer text-left"><Mail className="i i-sm" />Envoyer une relance</ActionButton> : null}
            {status === "emise" && overdue ? <ActionButton action={late} className="nav-item w-full border-0 bg-transparent cursor-pointer text-left"><TriangleAlert className="i i-sm" />Signaler en retard</ActionButton> : null}
            <ActionButton action={cancel} className="nav-item w-full border-0 bg-transparent cursor-pointer text-left" confirm={`Annuler la facture ${number} ? Elle restera visible avec le statut « Annulée ».`}>
              <Ban className="i i-sm c-rouge" /><span className="c-rouge">Annuler la facture</span>
            </ActionButton>
          </div>
        </Popover>
      ) : null}
    </div>
  );
}
