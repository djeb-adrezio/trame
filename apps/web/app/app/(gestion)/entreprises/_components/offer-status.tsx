"use client";
import { StatusBadge } from "@trame/ui";
import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Popover } from "../../../_components/popover";
import { useToast } from "../../../_components/toaster";
import { setOfferStatus } from "../actions";

const LABELS: Record<string, string> = { ouverte: "Ouverte", pourvue: "Pourvue", fermee: "Fermée" };

/** Badge de statut d'une offre, cliquable pour en changer. */
export function OfferStatusMenu({ id, status }: { id: string; status: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const toast = useToast();
  return (
    <Popover buttonClassName="btn btn-ghost btn-sm" buttonStyle={{ padding: "0 4px" }} buttonLabel={`Statut de l'offre : ${LABELS[status] ?? status}. Modifier`} width={180} align="left"
      button={<><StatusBadge status={status} label={LABELS[status] ?? status} /><ChevronDown className="i i-sm faint" /></>}>
      {(close) => (
        <div className="col" role="menu" style={{ padding: 6 }}>
          {Object.entries(LABELS).map(([k, v]) => (
            <button key={k} type="button" role="menuitem" className="nav-item" disabled={pending || k === status}
              style={{ border: 0, background: "none", width: "100%", cursor: "pointer", textAlign: "left" }}
              onClick={() => start(async () => {
                const r = await setOfferStatus(id, k);
                close();
                if (r.ok) { toast({ tone: "succes", title: r.message ?? "Statut modifié." }); router.refresh(); }
                else toast({ tone: "erreur", title: "Action impossible", body: r.error });
              })}>
              {v}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
