"use client";
import { Spinner } from "@trame/ui";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/app/result";
import { useToast } from "../../_components/toaster";

/** Sélecteur de rôle d'un membre : enregistre dès le changement. */
export function RoleSelect({ action, value, options, label, disabled }: {
  action: (role: string) => Promise<ActionResult<unknown>>;
  value: string;
  options: { value: string; label: string }[];
  label: string;
  disabled?: boolean;
}) {
  const [current, setCurrent] = useState(value);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <span className="row g6">
      <select className="select" aria-label={label} style={{ height: 32, width: 220 }} value={current} disabled={disabled || pending}
        onChange={(e) => {
          const next = e.target.value;
          const prev = current;
          setCurrent(next);
          start(async () => {
            const r = await action(next);
            if (r.ok) { if (r.message) toast({ tone: "succes", title: r.message }); router.refresh(); }
            else { setCurrent(prev); toast({ tone: "erreur", title: "Rôle non modifié", body: r.error }); }
          });
        }}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      {pending ? <Spinner /> : null}
    </span>
  );
}
