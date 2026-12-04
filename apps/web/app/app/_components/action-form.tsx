"use client";
import { Spinner } from "@trame/ui";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/lib/app/result";
import { useDialog } from "./dialog";
import { useToast } from "./toaster";

type Action = (prev: ActionResult<unknown> | null, fd: FormData) => Promise<ActionResult<unknown>>;

/**
 * Formulaire branché sur une Server Action `(prev, formData) => ActionResult`.
 * Affiche un toast (succès / erreur), ferme la modale parente et suit `redirect`.
 */
export function ActionForm({
  action, children, className, resetOnSuccess = false, closeOnSuccess = true, successToast = true, id, onDone,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  resetOnSuccess?: boolean;
  closeOnSuccess?: boolean;
  successToast?: boolean;
  id?: string;
  onDone?: (r: ActionResult<unknown>) => void;
}) {
  const [state, formAction] = useActionState<ActionResult<unknown> | null, FormData>(action, null);
  const toast = useToast();
  const dialog = useDialog();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const last = useRef<typeof state>(null);

  useEffect(() => {
    if (!state || state === last.current) return;
    last.current = state;
    if (state.ok) {
      if (successToast && state.message) toast({ tone: "succes", title: state.message });
      if (resetOnSuccess) formRef.current?.reset();
      if (closeOnSuccess) dialog?.close();
      if (state.redirect) router.push(state.redirect);
    } else {
      toast({ tone: "erreur", title: "Action impossible", body: state.error });
    }
    onDone?.(state);
  }, [state, toast, dialog, router, resetOnSuccess, closeOnSuccess, successToast, onDone]);

  const fieldErrors = state && !state.ok ? state.fieldErrors : undefined;
  return (
    <form ref={formRef} action={formAction} className={className} id={id} noValidate={false}>
      {children}
      {fieldErrors && Object.keys(fieldErrors).length > 0 ? (
        <ul className="small c-rouge" role="alert" style={{ margin: 0, paddingLeft: 18 }}>
          {Object.entries(fieldErrors).map(([k, v]) => <li key={k}>{v}</li>)}
        </ul>
      ) : null}
    </form>
  );
}

/** Bouton d'envoi avec état de chargement (à placer dans un <form>). */
export function SubmitButton({ children, className = "btn btn-primary", pendingLabel, name, value, disabled, title }: {
  children: ReactNode; className?: string; pendingLabel?: string; name?: string; value?: string; disabled?: boolean; title?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={pending || disabled} aria-busy={pending} name={name} value={value} title={title}>
      {pending ? <Spinner /> : null}
      {pending && pendingLabel ? pendingLabel : children}
    </button>
  );
}
