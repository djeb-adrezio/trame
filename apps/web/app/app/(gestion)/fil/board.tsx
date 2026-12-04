"use client";
import { FIL_STEPS, type FilStepKey } from "@trame/core";
import { Avatar, cn } from "@trame/ui";
import { AlertTriangle, ArrowRight, Clock, MoreHorizontal } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Popover } from "../../_components/popover";
import { useToast } from "../../_components/toaster";
import { moveCard } from "./actions";

export type FilCard = {
  id: string; name: string; formation: string | null; session: string | null; company: string | null;
  funding: string | null; alert: boolean; alertReason: string | null; since: string; next: string; step: FilStepKey;
};
export type FilColumn = { key: FilStepKey; label: string; total: number; alerts: number; hint: string; cards: FilCard[] };

const FUNDING: Record<string, string> = { opco: "OPCO", cpf: "CPF", region: "Région", france_travail: "France Travail", agefiph: "Agefiph", entreprise: "Entreprise", personnel: "Personnel" };

export function FilBoard({ columns, highlight, moreHref }: { columns: FilColumn[]; highlight: FilStepKey | null; moreHref: Record<string, string> }) {
  const [cols, setCols] = useState(columns);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<FilStepKey | null>(null);
  const [, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const reduce = useReducedMotion();
  useEffect(() => setCols(columns), [columns]);
  useEffect(() => {
    if (highlight) document.getElementById(`col-${highlight}`)?.scrollIntoView({ inline: "center", block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [highlight, reduce]);

  const move = (cardId: string, to: FilStepKey) => {
    const from = cols.find((c) => c.cards.some((k) => k.id === cardId));
    const card = from?.cards.find((k) => k.id === cardId);
    if (!from || !card || from.key === to) return;
    const snapshot = cols;
    setCols((cs) => cs.map((c) => {
      if (c.key === from.key) return { ...c, total: c.total - 1, alerts: c.alerts - (card.alert ? 1 : 0), cards: c.cards.filter((k) => k.id !== cardId) };
      if (c.key === to) return { ...c, total: c.total + 1, cards: [{ ...card, step: to, alert: false, alertReason: null, since: "à l'instant" }, ...c.cards] };
      return c;
    }));
    start(async () => {
      const r = await moveCard(cardId, to);
      if (r.ok) { toast({ tone: "succes", title: r.message ?? "Étape mise à jour", body: "Le passage est tracé dans l'historique (preuve Qualiopi)." }); router.refresh(); }
      else { setCols(snapshot); toast({ tone: "erreur", title: "Déplacement impossible", body: r.error }); }
    });
  };

  return (
    <div className="table-wrap pb-2">
      <div className="kanban">
        {cols.map((c, i) => {
          const isOver = over === c.key && dragId !== null;
          return (
            <section
              key={c.key}
              id={`col-${c.key}`}
              aria-label={`Étape ${c.label}, ${c.total} personne${c.total > 1 ? "s" : ""}`}
              onDragOver={(e) => { if (dragId) { e.preventDefault(); e.dataTransfer.dropEffect = "move"; if (over !== c.key) setOver(c.key); } }}
              onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null); }}
              onDrop={(e) => { e.preventDefault(); const id = e.dataTransfer.getData("text/plain") || dragId; setOver(null); setDragId(null); if (id) move(id, c.key); }}
              className={cn("kanban-lane", isOver && "is-over", !isOver && highlight === c.key && "is-hl")}
            >
              <header className="row between px-1 pt-1 pb-0.5">
                <div className="row g8">
                  <span className="mono xs faint">{String(i + 1).padStart(2, "0")}</span>
                  <span className={cn("small strong", highlight === c.key && "c-mauve")}>{c.label}</span>
                  <span className="badge kanban-count">{c.total}</span>
                </div>
                {c.alerts > 0 ? <span className="badge badge-rouge" title="Parcours en alerte"><span className="dot" />{c.alerts}</span> : null}
              </header>
              <span className="xs faint px-1">{c.hint}</span>
              <AnimatePresence initial={false}>
                {c.cards.map((k) => (
                  <motion.div
                    key={k.id}
                    layout={!reduce}
                    initial={reduce ? false : { opacity: 0, scale: 0.97 }}
                    animate={{ opacity: dragId === k.id ? 0.45 : 1, scale: 1 }}
                    exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.97 }}
                    transition={{ duration: 0.16 }}
                  >
                    <article
                      draggable
                      onDragStart={(e) => { e.dataTransfer.setData("text/plain", k.id); e.dataTransfer.effectAllowed = "move"; setDragId(k.id); }}
                      onDragEnd={() => { setDragId(null); setOver(null); }}
                      className={cn("card card-tight kanban-card", k.alert && "is-alert")}
                    >
                      <div className="row g10">
                        <Avatar name={k.name} />
                        <div className="col grow leading-[1.3] min-w-0">
                          <Link href={`/app/apprenants/${k.id}`} className="small strong truncate text-text" draggable={false}>{k.name}</Link>
                          <span className="xs faint truncate">{k.formation ?? "Formation à définir"}</span>
                        </div>
                        <Popover button={<MoreHorizontal className="i i-sm" />} buttonClassName="btn btn-ghost btn-icon btn-sm" buttonLabel={`Déplacer ${k.name} vers une autre étape`} width={220}>
                          {(close) => (
                            <div className="col p-1.5" role="menu" aria-label="Déplacer vers…">
                              <span className="eyebrow px-2 py-1.5">Déplacer vers…</span>
                              {FIL_STEPS.map((s) => (
                                <button key={s.key} type="button" role="menuitem" className={cn("nav-item w-full border-0 bg-transparent min-h-8", s.key === k.step ? "cursor-default" : "cursor-pointer")} disabled={s.key === k.step}
                                  onClick={() => { close(); move(k.id, s.key); }}>
                                  <ArrowRight className="i i-sm" />{s.label}{s.key === k.step ? <span className="xs faint ml-auto">actuelle</span> : null}
                                </button>
                              ))}
                              <Link href={`/app/apprenants/${k.id}`} className="nav-item border-t border-line-2 mt-1">Ouvrir la fiche</Link>
                            </div>
                          )}
                        </Popover>
                      </div>
                      <div className="row g6 wrap">
                        {k.company ? <span className="badge badge-outline truncate max-w-[150px]">{k.company}</span> : null}
                        {k.funding ? <span className={k.funding === "cpf" ? "badge badge-roi" : "badge"}>{FUNDING[k.funding] ?? k.funding}</span> : null}
                        <span className="xs faint row g4"><Clock className="i i-sm size-3" />{k.since}</span>
                      </div>
                      <div className={cn("row g6 xs", k.alert ? "text-rouge-ink" : "text-text-3")}>
                        {k.alert ? <AlertTriangle className="i i-sm" /> : <ArrowRight className="i i-sm" />}
                        <span className="truncate" title={k.alert ? k.alertReason ?? "" : k.next}>{k.alert ? k.alertReason ?? "Parcours en alerte" : k.next}</span>
                      </div>
                    </article>
                  </motion.div>
                ))}
              </AnimatePresence>
              {c.cards.length === 0 ? <div className="xs faint kanban-drop">Déposez une carte ici</div> : null}
              {c.total > c.cards.length ? (
                <Link href={moreHref[c.key] ?? "/app/apprenants"} className="btn btn-ghost btn-sm justify-start text-text-3">
                  Voir les {c.total - c.cards.length} autres
                </Link>
              ) : null}
            </section>
          );
        })}
      </div>
    </div>
  );
}
