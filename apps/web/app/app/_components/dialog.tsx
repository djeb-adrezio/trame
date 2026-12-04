"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

type DialogApi = { close: () => void };
const DialogCtx = createContext<DialogApi | null>(null);

/** Permet à un formulaire placé dans une modale de la fermer (ex. après succès). */
export function useDialog(): DialogApi | null {
  return useContext(DialogCtx);
}

/**
 * Vrai si `el` est la modale du dessus (la dernière ouverte dans le document).
 * Permet d'empiler une modale de création rapide sur une modale de formulaire.
 */
export function isTopDialog(el: HTMLElement | null): boolean {
  if (!el) return true;
  const all = document.querySelectorAll('[role="dialog"][aria-modal="true"]');
  return all.length === 0 || all[all.length - 1] === el;
}

/**
 * Modale accessible (Échap, clic sur le fond, focus piégé simplement, retour du focus).
 * Utilisable depuis un Server Component : `trigger` est le contenu du bouton.
 */
export function Dialog({
  trigger, triggerClassName = "btn", triggerLabel, title, description, children, width = 560, open: openProp, onOpenChange,
}: {
  trigger?: ReactNode;
  triggerClassName?: string;
  triggerLabel?: string;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  width?: number;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [inner, setInner] = useState(false);
  const open = openProp ?? inner;
  // Référence stable : un `onOpenChange` recréé à chaque rendu ne doit pas relancer l'effet d'ouverture.
  const onOpenChangeRef = useRef(onOpenChange);
  useEffect(() => { onOpenChangeRef.current = onOpenChange; });
  const setOpen = useCallback((v: boolean) => { setInner(v); onOpenChangeRef.current?.(v); }, []);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const reduce = useReducedMotion();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      const el = panelRef.current?.querySelector<HTMLElement>("input:not([type=hidden]),select,textarea,button:not([data-close])");
      (el ?? panelRef.current)?.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      // Échap déjà traitée (liste déroulante ouverte) ou modale recouverte par une autre : on ne ferme pas.
      if (e.key !== "Escape" || e.defaultPrevented || !isTopDialog(panelRef.current)) return;
      setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      (prev ?? triggerRef.current)?.focus?.();
    };
  }, [open, setOpen]);

  return (
    <>
      {trigger !== undefined ? (
        <button ref={triggerRef} type="button" className={triggerClassName} aria-label={triggerLabel} aria-haspopup="dialog" onClick={() => setOpen(true)}>
          {trigger}
        </button>
      ) : null}
      {mounted
        ? createPortal(
            <AnimatePresence>
              {open ? (
                <motion.div
                  className="modal-back t-root"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}
                >
                  <motion.div
                    ref={panelRef}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby={titleId}
                    tabIndex={-1}
                    className="modal"
                    style={{ width: `min(${width}px, 100%)` }}
                    initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
                    transition={{ duration: 0.18 }}
                  >
                    <div className="row between g12" style={{ alignItems: "flex-start" }}>
                      <div className="col g4">
                        <h2 id={titleId} className="h2" style={{ fontSize: 19 }}>{title}</h2>
                        {description ? <p className="small muted">{description}</p> : null}
                      </div>
                      <button type="button" data-close className="btn btn-ghost btn-icon btn-sm" aria-label="Fermer" onClick={() => setOpen(false)}>
                        <X className="i i-sm" />
                      </button>
                    </div>
                    <DialogCtx.Provider value={{ close: () => setOpen(false) }}>{children}</DialogCtx.Provider>
                  </motion.div>
                </motion.div>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </>
  );
}
