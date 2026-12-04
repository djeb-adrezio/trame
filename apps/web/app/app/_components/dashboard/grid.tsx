"use client";
import { cn } from "@trame/ui";
import { GripVertical, LayoutGrid, Plus, RotateCcw, Search, Settings2, X, Zap } from "lucide-react";
import { AnimatePresence, motion, Reorder, useDragControls, useReducedMotion } from "motion/react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { WIDGET_BY_TYPE, type Widget, type WidgetDef, type WidgetSize, type WidgetType } from "@/lib/app/dashboard";
import { resetDashboardLayout, saveDashboardLayout } from "../../dashboard-actions";
import { useToast } from "../toaster";

const SIZE_LABEL: Record<WidgetSize, string> = { s: "Petit", m: "Moyen", l: "Large" };
const CSS = `
.dash-grid{display:grid;gap:16px;grid-template-columns:repeat(4,minmax(0,1fr));align-items:stretch}
.dash-s{grid-column:span 1}.dash-m{grid-column:span 2}.dash-l{grid-column:span 4}
@media (max-width:1180px){.dash-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.dash-l{grid-column:span 2}}
@media (max-width:640px){.dash-grid{grid-template-columns:minmax(0,1fr)}.dash-s,.dash-m,.dash-l{grid-column:span 1}}
.dash-cell{position:relative;min-width:0}
.dash-cell.editing{outline:1.5px dashed var(--mauve);outline-offset:3px;border-radius:var(--r-lg)}
.dash-tools{position:absolute;top:-12px;right:10px;z-index:2;display:flex;gap:4px;align-items:center;background:var(--bg);border:1px solid var(--mauve-line);border-radius:999px;padding:2px 4px;box-shadow:var(--sh-1)}
.dash-tools button{height:24px;min-width:24px;border:0;background:none;border-radius:999px;font-size:11.5px;font-weight:600;color:var(--text-3);cursor:pointer;padding:0 6px}
.dash-tools button.on{background:var(--mauve);color:#fff}
.dash-tools button:focus-visible,.dash-order button:focus-visible{outline:2px solid var(--roi);outline-offset:1px}
.dash-order{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:6px}
.dash-order li{display:flex;align-items:center;gap:8px;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--bg);user-select:none}
.dash-handle{cursor:grab;color:var(--text-4);display:inline-flex;border:0;background:none;padding:2px;touch-action:none}
.dash-handle:active{cursor:grabbing}
`;

export function DashboardGrid({ initial, nodes, library, isDefault }: {
  initial: Widget[];
  nodes: Partial<Record<WidgetType, Partial<Record<WidgetSize, ReactNode>>>>;
  library: WidgetDef[];
  isDefault: boolean;
}) {
  const [edit, setEdit] = useState(false);
  const [widgets, setWidgets] = useState<Widget[]>(initial);
  const [filter, setFilter] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const reduce = useReducedMotion();
  const lastSaved = useRef(JSON.stringify(initial));
  const orderRef = useRef(widgets);
  orderRef.current = widgets;

  // Resynchronise après un rafraîchissement serveur (hors édition en cours).
  useEffect(() => {
    if (!edit) { setWidgets(initial); lastSaved.current = JSON.stringify(initial); }
  }, [initial, edit]);

  const persist = (next: Widget[], opts: { silent?: boolean } = {}) => {
    const json = JSON.stringify(next);
    if (json === lastSaved.current) return;
    start(async () => {
      const r = await saveDashboardLayout(next);
      if (r.ok) { lastSaved.current = json; if (!opts.silent) toast({ tone: "succes", title: r.message ?? "Disposition enregistrée" }); router.refresh(); }
      else toast({ tone: "erreur", title: "Enregistrement impossible", body: r.error });
    });
  };
  const update = (next: Widget[], silent = true) => { setWidgets(next); persist(next, { silent }); };

  const used = new Set(widgets.map((w) => w.type));
  const groups = useMemo(() => {
    const term = filter.trim().toLowerCase();
    const avail = library.filter((w) => !used.has(w.type) && (!term || `${w.label} ${w.description}`.toLowerCase().includes(term)));
    const cats = [...new Set(avail.map((w) => w.category))];
    return cats.map((c) => ({ cat: c, items: avail.filter((w) => w.category === c) }));
  }, [library, used, filter]);

  const add = (def: WidgetDef) => {
    let n = widgets.length + 1;
    while (widgets.some((w) => w.id === `w${n}`)) n++;
    update([...widgets, { id: `w${n}`, type: def.type, size: def.defaultSize }]);
    toast({ tone: "succes", title: `« ${def.label} » ajouté` });
  };
  const remove = (id: string) => update(widgets.filter((w) => w.id !== id));
  const resize = (id: string, size: WidgetSize) => update(widgets.map((w) => (w.id === id ? { ...w, size } : w)));
  const move = (id: string, dir: -1 | 1) => {
    const i = widgets.findIndex((w) => w.id === id);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= widgets.length) return;
    const next = [...widgets];
    [next[i], next[j]] = [next[j]!, next[i]!];
    update(next);
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="row between wrap g12">
        {edit ? (
          <div className="alert alert-mauve grow" style={{ alignItems: "center" }}>
            <LayoutGrid className="i" />
            <span className="small grow">Mode personnalisation : réorganisez les widgets par glisser-déposer dans le panneau, changez leur taille ou retirez-les. Chaque modification est enregistrée automatiquement.</span>
          </div>
        ) : <span />}
        <div className="row g8">
          {edit ? (
            <button type="button" className="btn btn-sm" disabled={pending} onClick={() => start(async () => {
              const r = await resetDashboardLayout();
              if (r.ok) { toast({ tone: "succes", title: r.message ?? "Disposition restaurée" }); setEdit(false); router.refresh(); }
              else toast({ tone: "erreur", title: "Action impossible", body: r.error });
            })}>
              <RotateCcw className="i i-sm" />Disposition par défaut
            </button>
          ) : null}
          <button type="button" className={edit ? "btn btn-mauve" : "btn"} aria-pressed={edit} onClick={() => { if (edit) persist(widgets, { silent: true }); setEdit(!edit); }}>
            <Settings2 className="i i-sm" />{edit ? "Terminer" : "Personnaliser"}
          </button>
        </div>
      </div>

      <div className="row g20" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
        <div className="grow" style={{ flex: "999 1 560px", minWidth: 0 }}>
          {widgets.length === 0 ? (
            <div className="empty">
              <span className="ic-box ic-soft-mauve"><LayoutGrid className="i" /></span>
              <span className="h3" style={{ color: "var(--text)" }}>Votre tableau de bord est vide</span>
              <span className="small">Ajoutez des widgets depuis la bibliothèque pour suivre ce qui compte pour vous.</span>
              {!edit ? <button type="button" className="btn btn-mauve btn-sm" onClick={() => setEdit(true)}><Plus className="i i-sm" />Ajouter des widgets</button> : null}
            </div>
          ) : (
            <motion.div layout={!reduce} className="dash-grid">
              <AnimatePresence initial={false}>
                {widgets.map((w, i) => {
                  const def = WIDGET_BY_TYPE[w.type];
                  const node = nodes[w.type]?.[w.size] ?? nodes[w.type]?.[def.defaultSize];
                  return (
                    <motion.div
                      key={w.id}
                      layout={!reduce}
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.18 }}
                      className={cn("dash-cell", `dash-${w.size}`, edit && "editing")}
                    >
                      {edit ? (
                        <div className="dash-tools" role="group" aria-label={`Réglages du widget ${def.label}`}>
                          {def.sizes.map((s) => (
                            <button key={s} type="button" className={w.size === s ? "on" : undefined} aria-pressed={w.size === s} title={SIZE_LABEL[s]} onClick={() => resize(w.id, s)}>{s.toUpperCase()}</button>
                          ))}
                          <button type="button" aria-label="Monter" title="Monter" disabled={i === 0} onClick={() => move(w.id, -1)}>↑</button>
                          <button type="button" aria-label="Descendre" title="Descendre" disabled={i === widgets.length - 1} onClick={() => move(w.id, 1)}>↓</button>
                          <button type="button" aria-label={`Retirer ${def.label}`} title="Retirer" onClick={() => remove(w.id)}><X className="i i-sm" style={{ width: 13, height: 13 }} /></button>
                        </div>
                      ) : null}
                      {node ?? (
                        <div className="card" style={{ height: "100%" }}>
                          <span className="h3">{def.label}</span>
                          <span className="skeleton" style={{ height: 14, width: "70%" }} />
                          <span className="skeleton" style={{ height: 14, width: "50%" }} />
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </motion.div>
          )}
        </div>

        <AnimatePresence>
          {edit ? (
            <motion.aside
              aria-label="Bibliothèque de widgets"
              initial={reduce ? { opacity: 0 } : { opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="card"
              style={{ flex: "1 1 300px", maxWidth: 360, position: "sticky", top: 84 }}
            >
              <div className="row between"><h2 className="h3">Disposition</h2>{pending ? <span className="xs faint">Enregistrement…</span> : <span className="xs faint">{widgets.length} widget{widgets.length > 1 ? "s" : ""}</span>}</div>
              <Reorder.Group axis="y" values={widgets} onReorder={setWidgets} className="dash-order">
                {widgets.map((w) => <OrderItem key={w.id} w={w} onDrop={() => persist(orderRef.current, { silent: true })} />)}
              </Reorder.Group>
              <hr className="hr" />
              <h2 className="h3">Bibliothèque</h2>
              <div className="input-wrap">
                <Search className="i" aria-hidden="true" />
                <input className="input" placeholder="Chercher un widget" aria-label="Chercher un widget" value={filter} onChange={(e) => setFilter(e.target.value)} />
              </div>
              {groups.length === 0 ? <p className="small muted">Tous les widgets disponibles sont déjà sur votre tableau de bord.</p> : null}
              {groups.map((g) => (
                <div key={g.cat} className="col g8">
                  <span className="eyebrow">{g.cat}</span>
                  {g.items.map((w) => (
                    <div key={w.type} className="card card-tight" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      <span className={cn("ic-box", w.type === "boost_briefing" ? "ic-soft-mauve" : "ic-soft")} style={{ width: 30, height: 30, borderRadius: 8 }}>
                        {w.type === "boost_briefing" ? <Zap className="i i-sm" /> : <LayoutGrid className="i i-sm" />}
                      </span>
                      <div className="col grow" style={{ minWidth: 0 }}><span className="small strong">{w.label}</span><span className="xs muted">{w.description}</span></div>
                      <button type="button" className="btn btn-sm btn-icon" aria-label={`Ajouter ${w.label}`} disabled={pending} onClick={() => add(w)}><Plus className="i i-sm" /></button>
                    </div>
                  ))}
                </div>
              ))}
              {isDefault ? <p className="xs faint">Vous voyez la disposition proposée pour votre rôle. Elle vous devient personnelle dès la première modification.</p> : null}
            </motion.aside>
          ) : null}
        </AnimatePresence>
      </div>
    </>
  );
}

function OrderItem({ w, onDrop }: { w: Widget; onDrop: () => void }) {
  const controls = useDragControls();
  const def = WIDGET_BY_TYPE[w.type];
  return (
    <Reorder.Item value={w} dragListener={false} dragControls={controls} onDragEnd={onDrop} whileDrag={{ scale: 1.02, boxShadow: "var(--sh-2)" }}>
      <button type="button" className="dash-handle" aria-label={`Déplacer ${def.label}`} onPointerDown={(e) => controls.start(e)}>
        <GripVertical className="i i-sm" />
      </button>
      <span className="small strong grow truncate">{def.label}</span>
      <span className="badge badge-outline">{SIZE_LABEL[w.size]}</span>
    </Reorder.Item>
  );
}

