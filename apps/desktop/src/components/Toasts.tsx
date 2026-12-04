import { AlertTriangle, Check, Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

type Tone = "success" | "error" | "info";
type Toast = { id: number; tone: Tone; title: string; body?: string };

const Ctx = createContext<(t: Omit<Toast, "id">) => void>(() => {});

export function useToast() {
  return useContext(Ctx);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const seq = useRef(0);
  const dismiss = useCallback((id: number) => setToasts((all) => all.filter((t) => t.id !== id)), []);
  const push = useCallback((t: Omit<Toast, "id">) => {
    const id = ++seq.current;
    setToasts((all) => [...all.slice(-3), { ...t, id }]);
    window.setTimeout(() => dismiss(id), t.tone === "error" ? 8000 : 4500);
  }, [dismiss]);
  const value = useMemo(() => push, [push]);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="toasts" role="region" aria-label="Notifications" aria-live="polite">
        {toasts.map((t) => {
          const Icon = t.tone === "success" ? Check : t.tone === "error" ? AlertTriangle : Info;
          const ic = t.tone === "success" ? "ic-emeraude" : t.tone === "error" ? "ic-rouge" : "ic-roi";
          return (
            <div key={t.id} className="toast" role={t.tone === "error" ? "alert" : "status"}>
              <span className={`toast-ic ${ic}`}><Icon className="i i-sm" aria-hidden /></span>
              <div className="col g2 grow">
                <span className="strong">{t.title}</span>
                {t.body && <span className="small muted">{t.body}</span>}
              </div>
              <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Fermer la notification" onClick={() => dismiss(t.id)}>
                <X className="i i-sm" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </Ctx.Provider>
  );
}
