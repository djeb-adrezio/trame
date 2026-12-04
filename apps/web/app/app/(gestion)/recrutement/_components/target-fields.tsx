"use client";
import { FormationSessionFields } from "../../../_components/ref-fields";

export type FormationOpt = { id: string; title: string };
export type SessionOpt = { id: string; name: string; formationId: string; startDate: string };

/**
 * Formation + session dépendante (la liste des sessions suit la formation choisie).
 * Formation et session peuvent être créées à la volée depuis les champs.
 */
export function TargetFields({ formations, sessions, formationId, sessionId }: { formations: FormationOpt[]; sessions: SessionOpt[]; formationId?: string; sessionId?: string | null }) {
  return (
    <FormationSessionFields
      prefix="t"
      formations={formations}
      sessions={sessions}
      formationId={formationId ?? ""}
      sessionId={sessionId ?? ""}
      labels={{ formation: "Formation visée", session: "Session" }}
      formationRequired
      emptySession="Pas encore de session"
      filterSessions
    />
  );
}
