"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

/** Menu déroulant / panneau ancré (clic extérieur et Échap ferment). */
export function Popover({ button, buttonClassName = "btn", buttonLabel, buttonStyle, children, align = "right", width = 300, placement = "bottom" }: {
  button: ReactNode;
  buttonClassName?: string;
  buttonLabel?: string;
  buttonStyle?: React.CSSProperties;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: "left" | "right";
  width?: number;
  placement?: "bottom" | "top";
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const close = () => setOpen(false);
  return (
    <div ref={ref} className="relative">
      <button type="button" className={buttonClassName} aria-label={buttonLabel} aria-expanded={open} aria-controls={id} style={buttonStyle} onClick={() => setOpen((v) => !v)}>
        {button}
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            id={id}
            className="app-pop"
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: placement === "top" ? 6 : -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: reduce ? 1 : 0.98, transition: { duration: 0.1 } }}
            transition={reduce ? { duration: 0.1 } : { type: "spring", stiffness: 520, damping: 34 }}
            style={{
              width,
              transformOrigin: `${placement === "top" ? "bottom" : "top"} ${align}`,
              [align === "right" ? "right" : "left"]: 0,
              ...(placement === "top" ? { bottom: "calc(100% + 8px)" } : { top: "calc(100% + 8px)" }),
            }}
          >
            {typeof children === "function" ? children(close) : children}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}
