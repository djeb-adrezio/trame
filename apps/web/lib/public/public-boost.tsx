"use client";
import { BoostMark, Button } from "@trame/ui";
import { ArrowRight, Zap } from "lucide-react";
import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { askCatalogueBoost, type PublicBoostState } from "./public-boost-action";

/** Boost sur le catalogue public (maquettes Main et Fiche). */
export function PublicBoost({ slug, formation, title, intro, chips, layout = "row" }: {
  slug: string; formation?: string; title: string; intro: string; chips: string[]; layout?: "row" | "stack";
}) {
  const [state, action, pending] = useActionState<PublicBoostState, FormData>(askCatalogueBoost, { ok: false });
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const formRef = useRef<HTMLFormElement>(null);
  const ask = (text: string) => {
    setOpen(true);
    setQ(text);
    requestAnimationFrame(() => formRef.current?.requestSubmit());
  };
  return (
    <section className="boost" aria-label="Boost, l'assistant de trame" style={layout === "row" ? { gap: 14 } : undefined}>
      {layout === "row" ? (
        <div className="row g16 wrap">
          <span className="boost-mark" style={{ width: 36, height: 36, borderRadius: 10 }}><Zap className="i" aria-hidden="true" /></span>
          <div className="grow" style={{ minWidth: 220 }}>
            <p className="strong" style={{ color: "var(--mauve-2)" }}>{title}</p>
            <p className="small muted">{intro}</p>
          </div>
          <div className="row g8 wrap">
            {chips.map((c) => <button key={c} className="boost-chip" type="button" onClick={() => ask(c)} disabled={pending}>{c}</button>)}
            {!open ? <button className="btn btn-mauve btn-sm" type="button" onClick={() => setOpen(true)}>Demander à Boost</button> : null}
          </div>
        </div>
      ) : (
        <>
          <div className="boost-h"><BoostMark />{title}</div>
          <p className="small" style={{ color: "var(--text-2)" }}>{intro}</p>
          <div className="row g6 wrap">
            {chips.map((c) => <button key={c} className="boost-chip" type="button" onClick={() => ask(c)} disabled={pending}>{c}</button>)}
          </div>
          {!open ? <button className="btn btn-soft-mauve btn-sm" type="button" style={{ alignSelf: "flex-start" }} onClick={() => setOpen(true)}>Poser une question</button> : null}
        </>
      )}

      <form ref={formRef} action={action} className="col g8" hidden={!open}>
        <input type="hidden" name="slug" value={slug} />
        {formation ? <input type="hidden" name="formation" value={formation} /> : null}
        <label htmlFor={`boost-q-${formation ?? "cat"}`} className="sr-only">Votre question pour Boost</label>
        <div className="row g8" style={{ alignItems: "flex-end" }}>
          <textarea
            id={`boost-q-${formation ?? "cat"}`} name="question" className="textarea" rows={2} maxLength={500} value={q}
            onChange={(e) => setQ(e.target.value)} placeholder="Ex. : J'ai un bac pro, je cherche une alternance dans le commerce à Saint-Pierre."
            style={{ minHeight: 48, background: "var(--bg)" }}
          />
          <Button type="submit" variant="mauve" loading={pending} icon={ArrowRight} iconOnly aria-label="Envoyer la question" />
        </div>
      </form>

      <div aria-live="polite">
        {state.error ? <p className="small c-rouge" role="alert">{state.error}</p> : null}
        {state.ok && state.answer ? (
          <div className="card card-tight col g10" style={{ borderColor: "var(--mauve-line)" }}>
            <p className="xs faint">Vous : « {state.question} »</p>
            <p className="small" style={{ whiteSpace: "pre-line", color: "var(--text-2)" }}>{state.answer}</p>
            {state.suggestions?.length ? (
              <div className="col g6">
                {state.suggestions.map((s) => (
                  <Link key={s.href} href={s.href} className="card-sunk row g10 between" style={{ color: "var(--text)" }}>
                    <span className="col"><span className="small strong">{s.title}</span><span className="xs muted">{s.meta}</span></span>
                    <ArrowRight className="i i-sm" aria-hidden="true" />
                  </Link>
                ))}
              </div>
            ) : null}
            <p className="xs faint">Boost peut se tromper : vérifiez les informations sur la fiche de chaque formation.</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
