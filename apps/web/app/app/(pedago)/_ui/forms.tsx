"use client";

import type { ActionState } from "@/lib/pedago/action";
import { Alert, buttonClass, cn, Spinner, type ButtonVariant } from "@trame/ui";
import { AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Modal } from "./modal";
import { useToast } from "./toaster";

type FormAction = (state: ActionState, fd: FormData) => Promise<ActionState>;

const PendingCtx = createContext(false);

/** Affiche le résultat d'une action dans un toast (une seule fois par résultat). */
function useResultToast(state: ActionState, onSuccess?: (s: NonNullable<ActionState>) => void, silentSuccess = false) {
  const push = useToast();
  const last = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!state || state.at === last.current) return;
    last.current = state.at;
    if (state.ok) {
      if (!silentSuccess) push({ tone: "success", title: state.message });
      onSuccess?.(state);
    } else if (!state.conflict) {
      push({ tone: "error", title: state.message });
    }
  }, [state, push, onSuccess, silentSuccess]);
}

/**
 * Formulaire branché sur une Server Action (`useActionState`), sans réinitialisation
 * automatique des champs en cas d'erreur. Affiche les toasts de résultat et, en cas de
 * conflit, propose d'enregistrer malgré tout (champ `forcer`).
 */
export function ActionForm({ action, children, onSuccess, className, silentSuccess, id }: {
  action: FormAction;
  children: ReactNode | ((state: ActionState, pending: boolean) => ReactNode);
  onSuccess?: (s: NonNullable<ActionState>) => void;
  className?: string;
  silentSuccess?: boolean;
  id?: string;
}) {
  const [state, dispatch, pending] = useActionState(action, null);
  useResultToast(state, onSuccess, silentSuccess);
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter ?? undefined);
    startTransition(() => dispatch(fd));
  };
  return (
    <PendingCtx.Provider value={pending}>
      <form id={id} onSubmit={onSubmit} className={cn("col g16", className)} noValidate={false}>
        {state?.conflict ? (
          <div className="col g8">
            <Alert tone="rouge" icon={AlertTriangle} title="Conflit détecté">{state.message}</Alert>
            <label className="check small"><input type="checkbox" name="forcer" /> Enregistrer malgré le conflit</label>
          </div>
        ) : null}
        {typeof children === "function" ? children(state, pending) : children}
      </form>
    </PendingCtx.Provider>
  );
}

export function SubmitButton({ children, variant = "primary", size = "md", className, name, value }: { children: ReactNode; variant?: ButtonVariant; size?: "sm" | "md" | "lg"; className?: string; name?: string; value?: string }) {
  const pending = useContext(PendingCtx);
  return (
    <button type="submit" name={name} value={value} className={buttonClass(variant, size, className)} disabled={pending} aria-busy={pending}>
      {pending ? <Spinner /> : null}
      {children}
    </button>
  );
}

/** Pied de modale : Annuler + bouton d'envoi. */
export function ModalFooter({ onCancel, submitLabel, variant = "primary", extra }: { onCancel: () => void; submitLabel: ReactNode; variant?: ButtonVariant; extra?: ReactNode }) {
  return (
    <div className="row g8 wrap" style={{ justifyContent: "flex-end", borderTop: "1px solid var(--line)", margin: "4px -24px -24px", padding: "14px 24px", background: "var(--bg-2)" }}>
      {extra ? <div className="grow row g8">{extra}</div> : null}
      <button type="button" className="btn" onClick={onCancel}>Annuler</button>
      <SubmitButton variant={variant}>{submitLabel}</SubmitButton>
    </div>
  );
}

/** Bouton qui ouvre une modale contenant un formulaire d'action. */
export function FormModal({ label, icon, variant = "default", size = "md", title, description, action, submitLabel = "Enregistrer", submitVariant = "primary", children, width, triggerClassName, ariaLabel }: {
  label: ReactNode;
  icon?: ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  title: ReactNode;
  description?: ReactNode;
  action: FormAction;
  submitLabel?: ReactNode;
  submitVariant?: ButtonVariant;
  children: ReactNode | ((state: ActionState, pending: boolean) => ReactNode);
  width?: number;
  triggerClassName?: string;
  ariaLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <button type="button" className={buttonClass(variant, size, triggerClassName)} onClick={() => setOpen(true)} aria-label={ariaLabel} aria-haspopup="dialog">
        {icon}{label}
      </button>
      <Modal open={open} onClose={() => setOpen(false)} title={title} description={description} width={width}>
        <ActionForm action={action} onSuccess={() => { setOpen(false); router.refresh(); }}>
          {(state, pending) => (
            <>
              {typeof children === "function" ? children(state, pending) : children}
              <ModalFooter onCancel={() => setOpen(false)} submitLabel={submitLabel} variant={submitVariant} />
            </>
          )}
        </ActionForm>
      </Modal>
    </>
  );
}

/**
 * Bouton qui exécute une action (liée côté serveur), avec confirmation optionnelle.
 */
export function ActionButton({ action, children, variant = "default", size = "sm", icon, confirm, className, title, disabled, onDone, iconOnly }: {
  action: () => Promise<ActionState>;
  children?: ReactNode;
  variant?: ButtonVariant;
  size?: "sm" | "md" | "lg";
  icon?: ReactNode;
  confirm?: { title: string; body?: ReactNode; label?: string; danger?: boolean };
  className?: string;
  title?: string;
  disabled?: boolean;
  onDone?: (s: NonNullable<ActionState>) => void;
  iconOnly?: boolean;
}) {
  const [pending, start] = useTransition();
  const [ask, setAsk] = useState(false);
  const push = useToast();
  const router = useRouter();
  const run = () => {
    setAsk(false);
    start(async () => {
      const res = await action();
      if (!res) return;
      push({ tone: res.ok ? "success" : "error", title: res.message });
      if (res.ok) { onDone?.(res); router.refresh(); }
    });
  };
  return (
    <>
      <button
        type="button"
        className={buttonClass(variant, size, cn(iconOnly && "btn-icon", className))}
        onClick={() => (confirm ? setAsk(true) : run())}
        disabled={pending || disabled}
        aria-busy={pending}
        title={title}
        aria-label={iconOnly ? title : undefined}
      >
        {pending ? <Spinner /> : icon}
        {iconOnly ? null : children}
      </button>
      {confirm ? (
        <Modal open={ask} onClose={() => setAsk(false)} title={confirm.title} width={460} icon={confirm.danger ? <AlertTriangle className="i" /> : undefined}>
          {confirm.body ? <div className="small muted">{confirm.body}</div> : null}
          <div className="row g8" style={{ justifyContent: "flex-end", borderTop: "1px solid var(--line)", margin: "4px -24px -24px", padding: "14px 24px", background: "var(--bg-2)" }}>
            <button type="button" className="btn" onClick={() => setAsk(false)}>Annuler</button>
            <button type="button" data-autofocus className={buttonClass(confirm.danger ? "danger" : "primary")} onClick={run}>{confirm.label ?? "Confirmer"}</button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
