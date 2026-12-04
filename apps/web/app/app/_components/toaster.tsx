"use client";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Check, Info, X, Zap } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

export type ToastTone = "succes" | "erreur" | "info" | "boost";
type ToastItem = { id: number; tone: ToastTone; title: string; body?: string };
type ToastApi = (t: { tone?: ToastTone; title: string; body?: string }) => void;

const ToastCtx = createContext<ToastApi>(() => {});

/** Affiche un toast : `const toast = useToast(); toast({ title: "Enregistré" })`. */
export function useToast(): ToastApi {
  return useContext(ToastCtx);
}

const ICON = { succes: Check, erreur: AlertTriangle, info: Info, boost: Zap } as const;
const IC_CLASS = { succes: "ic-emeraude", erreur: "ic-rouge", info: "ic-roi", boost: "ic-mauve" } as const;

export function Toaster({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);
  const reduce = useReducedMotion();
  const dismiss = useCallback((id: number) => setItems((xs) => xs.filter((x) => x.id !== id)), []);
  const push = useCallback<ToastApi>((t) => {
    const id = ++seq.current;
    setItems((xs) => [...xs.slice(-3), { id, tone: t.tone ?? "succes", title: t.title, body: t.body }]);
    setTimeout(() => dismiss(id), t.tone === "erreur" ? 7000 : 4500);
  }, [dismiss]);
  const api = useMemo(() => push, [push]);
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite" aria-atomic="false">
        <AnimatePresence initial={false}>
          {items.map((t) => {
            const Icon = ICON[t.tone];
            return (
              <motion.div
                key={t.id}
                layout={!reduce}
                initial={reduce ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={reduce ? { opacity: 0 } : { opacity: 0, x: 24 }}
                transition={{ duration: 0.18 }}
                className="toast"
                role={t.tone === "erreur" ? "alert" : "status"}
              >
                <span className={`toast-ic ${IC_CLASS[t.tone]}`}><Icon className="i i-sm" /></span>
                <div className="col g2 grow" style={{ minWidth: 0 }}>
                  <span className="strong">{t.title}</span>
                  {t.body ? <span className="small muted">{t.body}</span> : null}
                </div>
                <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Fermer la notification" onClick={() => dismiss(t.id)}>
                  <X className="i i-sm" />
                </button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}
