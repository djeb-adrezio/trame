"use client";
import { Spinner, cn } from "@trame/ui";
import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";

/** Bouton d'envoi qui affiche l'état de chargement du formulaire parent. */
export function SubmitButton({ children, className = "btn btn-primary", pendingLabel, disabled, ...rest }: {
  children: ReactNode; className?: string; pendingLabel?: string; disabled?: boolean; "aria-label"?: string; name?: string; value?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={cn(className)} disabled={pending || disabled} aria-busy={pending} {...rest}>
      {pending ? <Spinner /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
