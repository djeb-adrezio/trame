"use client";
import { Spinner } from "@trame/ui";
import { useRouter } from "next/navigation";
import { useTransition, type ReactNode } from "react";
import type { ActionResult } from "@/lib/app/result";
import { useToast } from "./toaster";

/**
 * Bouton qui appelle une Server Action sans formulaire (passer une action liée :
 * `action={markPaid.bind(null, id)}`). Confirmation optionnelle.
 */
export function ActionButton({ action, children, className = "btn btn-sm", confirm, ariaLabel, title, disabled }: {
  action: () => Promise<ActionResult<unknown>>;
  children: ReactNode;
  className?: string;
  confirm?: string;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
}) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <button
      type="button"
      className={className}
      aria-label={ariaLabel}
      title={title}
      aria-busy={pending}
      disabled={pending || disabled}
      onClick={() => {
        if (confirm && !window.confirm(confirm)) return;
        start(async () => {
          const r = await action();
          if (r.ok) {
            if (r.message) toast({ tone: "succes", title: r.message });
            if (r.redirect) router.push(r.redirect);
            else router.refresh();
          } else {
            toast({ tone: "erreur", title: "Action impossible", body: r.error });
          }
        });
      }}
    >
      {pending ? <Spinner /> : null}
      {children}
    </button>
  );
}
