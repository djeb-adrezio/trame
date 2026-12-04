import type { ReactNode } from "react";

/** Ligne « libellé : valeur » des fiches (la valeur peut être un lien). */
export function InfoRow({ k, children, icon }: { k: string; children?: ReactNode; icon?: ReactNode }) {
  const empty = children === null || children === undefined || children === "" || children === false;
  return (
    <div className="row between g12">
      <dt className="muted row g6">{icon}{k}</dt>
      <dd className="strong" style={{ margin: 0, textAlign: "right", minWidth: 0 }}>{empty ? <span className="faint" style={{ fontWeight: 400 }}>—</span> : children}</dd>
    </div>
  );
}
