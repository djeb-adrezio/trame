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
    <div className="table-wrap" style={{ paddingBottom: 8 }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", minWidth: "max-content" }}>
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
              style={{
                width: 268, flex: "none", display: "flex", flexDirection: "column", gap: 10, borderRadius: 14, padding: 10,
                background: isOver ? "var(--mauve-tint)" : "var(--bg-3)",
                outline: isOver ? "2px dashed var(--mauve)" : highlight === c.key ? "2px solid var(--mauve)" : "none", outlineOffset: -2,
                transition: "background .15s",
              }}
            >
              <header className="row between" style={{ padding: "4px 4px 2px" }}>
                <div className="row g8">
                  <span className="mono xs faint">{String(i + 1).padStart(2, "0")}</span>
                  <span className={cn("small strong", highlight === c.key && "c-mauve")}>{c.label}</span>
                  <span className="badge" style={{ background: "var(--bg)" }}>{c.total}</span>
                </div>
                {c.alerts > 0 ? <span className="badge badge-rouge" title="Parcours en alerte"><span className="dot" />{c.alerts}</span> : null}
              </header>
              <span className="xs faint" style={{ padding: "0 4px" }}>{c.hint}</span>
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
                      className="card card-tight"
                      style={{ gap: 10, borderColor: k.alert ? "var(--rouge-line)" : "var(--line)", cursor: "grab", position: "relative" }}
                    >
                      <div className="row g10">
                        <Avatar name={k.name} />
                        <div className="col grow" style={{ lineHeight: 1.3, minWidth: 0 }}>
                          <Link href={`/app/apprenants/${k.id}`} className="small strong truncate" style={{ color: "var(--text)" }} draggable={false}>{k.name}</Link>
                          <span className="xs faint truncate">{k.formation ?? "Formation à définir"}</span>
                        </div>
                        <Popover button={<MoreHorizontal className="i i-sm" />} buttonClassName="btn btn-ghost btn-icon btn-sm" buttonLabel={`Déplacer ${k.name} vers une autre étape`} width={220}>
                          {(close) => (
                            <div className="col" role="menu" aria-label="Déplacer vers…" style={{ padding: 6 }}>
                              <span className="eyebrow" style={{ padding: "6px 8px" }}>Déplacer vers…</span>
                              {FIL_STEPS.map((s) => (
                                <button key={s.key} type="button" role="menuitem" className="nav-item" disabled={s.key === k.step}
                                  style={{ border: 0, background: "none", width: "100%", cursor: s.key === k.step ? "default" : "pointer", minHeight: 32 }}
                                  onClick={() => { close(); move(k.id, s.key); }}>
                                  <ArrowRight className="i i-sm" />{s.label}{s.key === k.step ? <span className="xs faint" style={{ marginLeft: "auto" }}>actuelle</span> : null}
                                </button>
                              ))}
                              <Link href={`/app/apprenants/${k.id}`} className="nav-item" style={{ borderTop: "1px solid var(--line-2)", marginTop: 4 }}>Ouvrir la fiche</Link>
                            </div>
                          )}
                        </Popover>
                      </div>
                      <div className="row g6 wrap">
                        {k.company ? <span className="badge badge-outline truncate" style={{ maxWidth: 150 }}>{k.company}</span> : null}
                        {k.funding ? <span className={k.funding === "cpf" ? "badge badge-roi" : "badge"}>{FUNDING[k.funding] ?? k.funding}</span> : null}
                        <span className="xs faint row g4"><Clock className="i i-sm" style={{ width: 12, height: 12 }} />{k.since}</span>
                      </div>
                      <div className="row g6 xs" style={{ color: k.alert ? "var(--rouge-ink)" : "var(--text-3)" }}>
                        {k.alert ? <AlertTriangle className="i i-sm" /> : <ArrowRight className="i i-sm" />}
                        <span className="truncate" title={k.alert ? k.alertReason ?? "" : k.next}>{k.alert ? k.alertReason ?? "Parcours en alerte" : k.next}</span>
                      </div>
                    </article>
                  </motion.div>
                ))}
              </AnimatePresence>
              {c.cards.length === 0 ? <div className="xs faint" style={{ padding: "14px 6px", textAlign: "center", border: "1px dashed var(--line)", borderRadius: 10 }}>Déposez une carte ici</div> : null}
              {c.total > c.cards.length ? (
                <Link href={moreHref[c.key] ?? "/app/apprenants"} className="btn btn-ghost btn-sm" style={{ justifyContent: "flex-start", color: "var(--text-3)" }}>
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
