"use client";
import { BoostMark, Spinner } from "@trame/ui";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/lib/app/result";

type Check = { verdict: string; missing: string[]; suggestions: string[]; fallback: boolean };

/** Boost vérifie les mentions obligatoires de la fiche (indicateur 1). */
export function BoostCheck({ action }: { action: () => Promise<ActionResult<Check>> }) {
  const [res, setRes] = useState<Check | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="boost">
      <div className="row g10" style={{ alignItems: "center" }}>
        <BoostMark />
        <span className="small grow" style={{ color: "var(--text-2)" }}>Boost vérifie les mentions obligatoires de l'indicateur 1 (prérequis, délais, tarifs, accessibilité, méthodes, résultats) et propose des reformulations en langage clair.</span>
        <button type="button" className="btn btn-sm btn-mauve" disabled={pending} onClick={() => start(async () => {
          setErr(null);
          const r = await action();
          if (r.ok && r.data) setRes(r.data); else if (!r.ok) setErr(r.error);
        })}>{pending ? <Spinner /> : null}{res ? "Vérifier à nouveau" : "Vérifier la fiche"}</button>
      </div>
      {err ? <p className="small c-rouge">{err}</p> : null}
      {res ? (
        <div className="col g8 small" style={{ color: "var(--text-2)" }} aria-live="polite">
          <span className="strong" style={{ color: "var(--mauve-2)" }}>{res.verdict}</span>
          {res.missing.length ? (
            <div className="col g4"><span className="xs strong">À compléter</span><ul style={{ margin: 0, paddingLeft: 18 }}>{res.missing.map((m) => <li key={m}>{m}</li>)}</ul></div>
          ) : <span className="c-emeraude">Aucune mention manquante détectée.</span>}
          {res.suggestions.length ? (
            <div className="col g4"><span className="xs strong">Suggestions</span><ul style={{ margin: 0, paddingLeft: 18 }}>{res.suggestions.map((m) => <li key={m}>{m}</li>)}</ul></div>
          ) : null}
          {res.fallback ? <span className="xs faint">Vérification locale (Boost indisponible pour le moment).</span> : null}
        </div>
      ) : null}
    </div>
  );
}
