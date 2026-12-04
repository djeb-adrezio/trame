"use client";
/**
 * Briques d'interface interactives de la console : modales, boutons
 * d'action (Server Actions + toasts), confirmations, formulaires.
 */
import { Button, Spinner, buttonClass, cn, type ButtonVariant } from "@trame/ui";
import type { LucideIcon } from "lucide-react";
import {
  Ban, CalendarPlus, Check, Copy, Download, Eye, KeyRound, Lock, LogIn, Mail, Pause, Pencil, Play, Plus, RefreshCw, Send, Settings, Trash2, Unlock, UserCog, X, Zap,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { useToast } from "./toast";

/**
 * Les icônes peuvent être passées par nom depuis un Server Component
 * (les fonctions ne traversent pas la frontière serveur → client).
 */
const ICONS = { Ban, CalendarPlus, Check, Copy, Download, Eye, KeyRound, Lock, LogIn, Mail, Pause, Pencil, Play, Plus, RefreshCw, Send, Settings, Trash2, Unlock, UserCog, X, Zap } as const;
export type IconName = keyof typeof ICONS;
export type IconProp = LucideIcon | IconName;
const ic = (i?: IconProp): LucideIcon | undefined => (typeof i === "string" ? ICONS[i] : i);

export type Result = { ok: true; message: string; data?: unknown } | { ok: false; error: string; fields?: Record<string, string> };

/* ---------- Modale ---------- */
export function Modal({ open, onClose, title, description, children, footer, width = 560 }: {
  open: boolean; onClose: () => void; title: ReactNode; description?: ReactNode; children?: ReactNode; footer?: ReactNode; width?: number;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = window.setTimeout(() => {
      const el = ref.current?.querySelector<HTMLElement>("input:not([type=hidden]),select,textarea,button[data-autofocus]") ?? ref.current;
      el?.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab" && ref.current) {
        const f = ref.current.querySelectorAll<HTMLElement>("a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex='-1'])");
        if (!f.length) return;
        const first = f[0]!, last = f[f.length - 1]!;
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => { window.clearTimeout(t); document.removeEventListener("keydown", onKey); prev?.focus?.(); };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div className="modal-back" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} style={{ background: "rgba(0,0,0,.6)" }}>
          <motion.div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={titleId} className="modal"
            style={{ width: `min(${width}px, 100%)`, outline: "none" }}
            initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={reduce ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }} transition={{ duration: 0.16 }}>
            <div className="row between g12" style={{ alignItems: "flex-start" }}>
              <div className="col g4">
                <h2 className="h2" id={titleId} style={{ fontSize: 19 }}>{title}</h2>
                {description ? <p className="small muted">{description}</p> : null}
              </div>
              <button className="btn btn-ghost btn-icon btn-sm" aria-label="Fermer" onClick={onClose}><X className="i i-sm" /></button>
            </div>
            {children}
            {footer ? <div className="row g8" style={{ justifyContent: "flex-end", flexWrap: "wrap" }}>{footer}</div> : null}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/* ---------- Bouton qui appelle une Server Action ---------- */
export function ActionButton({ action, children, variant = "default", size = "sm", icon, className, disabled, title, onDone, ariaLabel, iconOnly }: {
  action: () => Promise<Result>; children?: ReactNode; variant?: ButtonVariant; size?: "sm" | "md" | "lg"; icon?: IconProp; className?: string; disabled?: boolean; title?: string; onDone?: (r: Result) => void; ariaLabel?: string; iconOnly?: boolean;
}) {
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <Button variant={variant} size={size} icon={ic(icon)} className={className} disabled={disabled} loading={pending} title={title} aria-label={ariaLabel} iconOnly={iconOnly}
      onClick={() => start(async () => {
        const r = await action();
        toast.result(r);
        if (r.ok) router.refresh();
        onDone?.(r);
      })}>
      {children}
    </Button>
  );
}

/* ---------- Action avec confirmation (simple ou double) ---------- */
export function ConfirmButton({ action, children, title, body, confirmLabel = "Confirmer", variant = "default", confirmVariant, size = "sm", icon, typeToConfirm, disabled, className, onDone, ariaLabel, iconOnly }: {
  /** Reçoit le texte recopié quand `typeToConfirm` est utilisé (contrôle côté serveur). */
  action: (typed?: string) => Promise<Result>; children?: ReactNode; title: ReactNode; body?: ReactNode; confirmLabel?: string; variant?: ButtonVariant; confirmVariant?: ButtonVariant; size?: "sm" | "md" | "lg"; icon?: IconProp;
  /** Double confirmation : l'utilisateur doit recopier ce texte. */
  typeToConfirm?: string; disabled?: boolean; className?: string; onDone?: (r: Result) => void; ariaLabel?: string; iconOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const inputId = useId();
  const blocked = typeToConfirm ? typed.trim() !== typeToConfirm : false;
  return (
    <>
      <Button variant={variant} size={size} icon={ic(icon)} className={className} disabled={disabled} aria-label={ariaLabel} iconOnly={iconOnly} onClick={() => { setTyped(""); setOpen(true); }}>{children}</Button>
      <Modal open={open} onClose={() => !pending && setOpen(false)} title={title} description={body}
        footer={<>
          <Button onClick={() => setOpen(false)} disabled={pending}>Annuler</Button>
          <Button variant={confirmVariant ?? (variant === "danger-ghost" || variant === "danger" ? "danger" : "primary")} loading={pending} disabled={blocked}
            onClick={() => start(async () => {
              const r = await action(typeToConfirm ? typed.trim() : undefined);
              toast.result(r);
              if (r.ok) { setOpen(false); router.refresh(); }
              onDone?.(r);
            })}>{confirmLabel}</Button>
        </>}>
        {typeToConfirm ? (
          <div className="field">
            <label className="label" htmlFor={inputId}>Pour confirmer, saisissez <span className="mono strong" style={{ color: "var(--text)" }}>{typeToConfirm}</span></label>
            <input id={inputId} className="input mono" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} />
          </div>
        ) : null}
      </Modal>
    </>
  );
}

/* ---------- Formulaire branché sur une Server Action ---------- */
const FormPending = createContext(false);
export function ActionForm({ action, children, className, onDone, reset = true, style, id }: {
  action: (fd: FormData) => Promise<Result>; children: ReactNode; className?: string; onDone?: (r: Result) => void; reset?: boolean; style?: React.CSSProperties; id?: string;
}) {
  const toast = useToast();
  const router = useRouter();
  const ref = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  return (
    // onSubmit (et non action=) : React 19 viderait les champs même en cas d'échec.
    <form id={id} ref={ref} className={className} style={style} aria-busy={pending} onSubmit={(e) => {
      e.preventDefault();
      if (pending) return;
      const fd = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter ?? undefined);
      start(async () => {
        const r = await action(fd);
        toast.result(r);
        if (r.ok) { if (reset) ref.current?.reset(); router.refresh(); }
        onDone?.(r);
      });
    }}>
      <FormPending.Provider value={pending}>{children}</FormPending.Provider>
    </form>
  );
}

export function SubmitButton({ children, variant = "primary", size = "sm", icon, className, disabled, form }: { children: ReactNode; variant?: ButtonVariant; size?: "sm" | "md" | "lg"; icon?: IconProp; className?: string; disabled?: boolean; form?: string }) {
  const status = useFormStatus();
  const pending = useContext(FormPending) || status.pending;
  return <Button type="submit" form={form} variant={variant} size={size} icon={ic(icon)} className={className} loading={pending} disabled={disabled}>{children}</Button>;
}

/* ---------- Modale contenant un formulaire ---------- */
export function FormModal({ trigger, title, description, action, children, submitLabel = "Enregistrer", submitVariant = "primary", width, onDone, triggerVariant = "default", triggerIcon, triggerSize = "sm", disabled, triggerClassName }: {
  trigger: ReactNode; title: ReactNode; description?: ReactNode; action: (fd: FormData) => Promise<Result>; children: ReactNode | ((close: () => void) => ReactNode);
  submitLabel?: string; submitVariant?: ButtonVariant; width?: number; onDone?: (r: Result) => void; triggerVariant?: ButtonVariant; triggerIcon?: IconProp; triggerSize?: "sm" | "md" | "lg"; disabled?: boolean; triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const formId = useId();
  const close = () => setOpen(false);
  return (
    <>
      <Button variant={triggerVariant} size={triggerSize} icon={ic(triggerIcon)} disabled={disabled} className={triggerClassName} onClick={() => setOpen(true)}>{trigger}</Button>
      <Modal open={open} onClose={close} title={title} description={description} width={width}>
        <ActionForm id={formId} action={action} className="col g16" onDone={(r) => { if (r.ok) close(); onDone?.(r); }}>
          {typeof children === "function" ? children(close) : children}
          <div className="row g8" style={{ justifyContent: "flex-end" }}>
            <Button type="button" onClick={close}>Annuler</Button>
            <SubmitButton variant={submitVariant} size="md">{submitLabel}</SubmitButton>
          </div>
        </ActionForm>
      </Modal>
    </>
  );
}

/* ---------- Interrupteur branché sur une action ---------- */
export function ActionSwitch({ on, action, label, tone, disabled }: { on: boolean; action: (next: boolean) => Promise<Result>; label: string; tone?: "mauve"; disabled?: boolean }) {
  const [optimistic, setOptimistic] = useState(on);
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  useEffect(() => setOptimistic(on), [on]);
  return (
    <button type="button" role="switch" aria-checked={optimistic} aria-label={label} disabled={disabled || pending}
      className={cn("switch", optimistic && "on", optimistic && tone)} style={{ cursor: disabled ? "not-allowed" : "pointer", transition: "background .15s" }}
      onClick={() => {
        const next = !optimistic;
        setOptimistic(next);
        start(async () => {
          const r = await action(next);
          toast.result(r);
          if (!r.ok) setOptimistic(!next); else router.refresh();
        });
      }} />
  );
}

/** Lien stylé en bouton qui ouvre une URL après une action (ex. usurpation). */
export function ActionLinkButton({ action, children, variant = "default", size = "sm", icon, disabled, className }: {
  action: () => Promise<Result>; children: ReactNode; variant?: ButtonVariant; size?: "sm" | "md" | "lg"; icon?: IconProp; disabled?: boolean; className?: string;
}) {
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <button className={buttonClass(variant, size, className)} disabled={disabled || pending}
      onClick={() => start(async () => {
        const r = await action();
        toast.result(r);
        const url = r.ok && r.data && typeof r.data === "object" && "url" in r.data ? String((r.data as { url: string }).url) : null;
        if (url) window.open(url, "_blank", "noopener");
      })}>
      {pending ? <Spinner /> : icon ? (() => { const I = ic(icon)!; return <I className="i i-sm" />; })() : null}
      {children}
    </button>
  );
}
