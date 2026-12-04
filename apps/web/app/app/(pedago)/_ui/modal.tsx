"use client";

import { X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { isTopDialog } from "../../_components/dialog";

/**
 * Modale accessible : fermeture par Échap ou clic sur le fond, focus sur le premier champ,
 * retour du focus à l'élément déclencheur, piège de tabulation simple.
 */
export function Modal({ open, onClose, title, description, children, width = 560, icon }: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  width?: number;
  icon?: ReactNode;
}) {
  const reduce = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    const t = setTimeout(() => {
      const el = ref.current?.querySelector<HTMLElement>("[data-autofocus], input:not([type=hidden]):not([disabled]), select, textarea, button:not([data-close])");
      el?.focus();
    }, 30);
    const onKey = (e: KeyboardEvent) => {
      // Une modale de création rapide peut s'ouvrir par-dessus : seule la modale du dessus réagit.
      if (!isTopDialog(ref.current)) return;
      if (e.key === "Escape") { if (e.defaultPrevented) return; e.stopPropagation(); onClose(); }
      if (e.key === "Tab" && ref.current) {
        const items = Array.from(ref.current.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])"));
        if (!items.length) return;
        const first = items[0]!, last = items[items.length - 1]!;
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="modal-back"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduce ? 0 : 0.15 }}
          onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
        >
          <motion.div
            ref={ref}
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            aria-describedby={description ? descId : undefined}
            style={{ width: `min(${width}px, 100%)` }}
            initial={reduce ? false : { opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: reduce ? 0 : 0.18 }}
          >
            <div className="row between g12" style={{ alignItems: "flex-start" }}>
              <div className="row g10" style={{ alignItems: "flex-start", minWidth: 0 }}>
                {icon ? <span className="ic-box ic-soft">{icon}</span> : null}
                <div className="col g4" style={{ minWidth: 0 }}>
                  <h2 id={titleId} className="h2">{title}</h2>
                  {description ? <p id={descId} className="small muted">{description}</p> : null}
                </div>
              </div>
              <button type="button" data-close className="btn btn-ghost btn-icon btn-sm" aria-label="Fermer" onClick={onClose}>
                <X className="i i-sm" />
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
