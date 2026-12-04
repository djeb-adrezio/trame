"use client";
import { ArrowRightLeft, Check, MoreHorizontal } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Popover } from "../../../_components/popover";
import { useToast } from "../../../_components/toaster";
import { setApplicationStatus } from "../actions";

export type StatusOption = { value: string; label: string };

/** Menu « Déplacer vers… » d'une carte du pipeline. */
export function MoveMenu({ id, current, name, options, compact = true }: { id: string; current: string; name: string; options: StatusOption[]; compact?: boolean }) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <Popover
      buttonClassName={compact ? "btn btn-ghost btn-icon btn-sm" : "btn btn-sm"}
      buttonLabel={`Déplacer la candidature de ${name}`}
      button={compact ? <MoreHorizontal className="i i-sm" /> : <><ArrowRightLeft className="i i-sm" />Déplacer vers…</>}
      width={230}
    >
      {(close) => (
        <div className="col" role="menu" aria-label="Déplacer vers" style={{ padding: 6 }}>
          <span className="eyebrow" style={{ padding: "6px 8px" }}>Déplacer vers…</span>
          {options.map((o) => (
            <button
              key={o.value}
              type="button"
              role="menuitem"
              className="nav-item"
              disabled={pending || o.value === current}
              style={{ border: 0, background: "none", width: "100%", cursor: o.value === current ? "default" : "pointer", textAlign: "left" }}
              onClick={() => start(async () => {
                if (["refusee", "desistement"].includes(o.value) && !window.confirm(`Confirmer : ${o.label.toLowerCase()} pour ${name} ?`)) return;
                const r = await setApplicationStatus(id, o.value);
                close();
                if (r.ok) { toast({ tone: "succes", title: r.message ?? "Candidature déplacée." }); router.refresh(); }
                else toast({ tone: "erreur", title: "Action impossible", body: r.error });
              })}
            >
              <span className="grow">{o.label}</span>
              {o.value === current ? <Check className="i i-sm c-emeraude" /> : null}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
