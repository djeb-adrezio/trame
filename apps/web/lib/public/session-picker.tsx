"use client";
import { cn } from "@trame/ui";
import Link from "next/link";
import { useState } from "react";

export type PickerSession = { id: string; label: string; sub: string; badge: string; tone: "" | "rouge" | "roi" };

/** Choix de la session dans la fiche formation : met à jour le lien de pré-inscription. */
export function SessionPicker({ sessions, href }: { sessions: PickerSession[]; href: string }) {
  const [sel, setSel] = useState(sessions[0]?.id ?? "");
  const target = sel ? `${href}?session=${encodeURIComponent(sel)}` : href;
  return (
    <>
      {sessions.length ? (
        <fieldset style={{ border: 0, margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 8 }}>
          <legend className="sr-only">Choisir une session</legend>
          {sessions.map((s) => (
            <label key={s.id} className={cn(sel === s.id && "card-sunk")} style={{ display: "flex", gap: 12, alignItems: "center", padding: 12, borderRadius: 10, cursor: "pointer", border: "1px solid var(--line)" }}>
              <input type="radio" name="session" value={s.id} checked={sel === s.id} onChange={() => setSel(s.id)} style={{ accentColor: "var(--ink)" }} />
              <span className="col grow"><span className="strong small">{s.label}</span><span className="xs muted">{s.sub}</span></span>
              <span className={cn("badge", s.tone && `badge-${s.tone}`)}>{s.badge}</span>
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="small muted">Aucune date n'est encore publiée : pré-inscrivez-vous, nous vous préviendrons dès l'ouverture de la prochaine session.</p>
      )}
      <Link className="btn btn-primary btn-lg btn-block" href={target}>Me pré-inscrire</Link>
    </>
  );
}
