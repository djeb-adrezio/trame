"use client";
import { toastMotion } from "@trame/ui/app-motion";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { AlertTriangle, Check, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

type Tone = "success" | "error" | "info";
type Toast = { id: number; tone: Tone; title: string; body?: string };
type Ctx = { push: (t: Omit<Toast, "id">) => void };

const ToastCtx = createContext<Ctx>({ push: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const seq = useRef(0);
  const reduce = useReducedMotion();
  const dismiss = useCallback((id: number) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = ++seq.current;
    setItems((l) => [...l.slice(-3), { ...t, id }]);
    window.setTimeout(() => dismiss(id), t.tone === "error" ? 7000 : 4500);
  }, [dismiss]);
  const value = useMemo(() => ({ push }), [push]);

  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div className="toasts app-toasts" aria-live="polite" aria-atomic="false">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout={!reduce}
              {...toastMotion(reduce)}
              className="toast"
              role={t.tone === "error" ? "alert" : "status"}
            >
              <span className={`toast-ic ${t.tone === "success" ? "ic-emeraude" : t.tone === "error" ? "ic-rouge" : "ic-roi"}`}>
                {t.tone === "success" ? <Check className="i i-sm" /> : t.tone === "error" ? <AlertTriangle className="i i-sm" /> : <Info className="i i-sm" />}
              </span>
              <div className="col g2 grow">
                <span className="strong small">{t.title}</span>
                {t.body ? <span className="xs muted whitespace-pre-wrap">{t.body}</span> : null}
              </div>
              <button className="btn btn-ghost btn-icon btn-sm" aria-label="Fermer la notification" onClick={() => dismiss(t.id)}><X className="i i-sm" /></button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastCtx.Provider>
  );
}

export function useToast() {
  const { push } = useContext(ToastCtx);
  return useMemo(() => ({
    success: (title: string, body?: string) => push({ tone: "success", title, body }),
    error: (title: string, body?: string) => push({ tone: "error", title, body }),
    info: (title: string, body?: string) => push({ tone: "info", title, body }),
    result: (r: { ok: true; message: string } | { ok: false; error: string }) =>
      r.ok ? push({ tone: "success", title: r.message }) : push({ tone: "error", title: "Action impossible", body: r.error }),
  }), [push]);
}
