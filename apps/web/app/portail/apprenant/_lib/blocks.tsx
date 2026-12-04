import { Alert, Empty } from "@trame/ui";
import { CircleAlert, CircleCheck, UserRound } from "lucide-react";

/** État vide quand le compte n'est relié à aucune fiche apprenant / candidat. */
export function NoLearner({ what = "apprenant" }: { what?: "apprenant" | "candidat" }) {
  return (
    <Empty icon={UserRound} title={what === "candidat" ? "Aucune candidature reliée à votre compte" : "Aucune fiche apprenant reliée à votre compte"}>
      {what === "candidat"
        ? "Votre centre de formation n'a pas encore rattaché de dossier de candidature à votre adresse e-mail. Contactez l'équipe d'admission pour qu'elle le relie."
        : "Votre centre de formation n'a pas encore rattaché votre parcours à ce compte. Contactez la scolarité pour qu'elle le relie à votre adresse e-mail."}
    </Empty>
  );
}

/** Message de retour après une action (paramètres ?ok= / ?erreur=). */
export function Flash({ ok, erreur, messages }: { ok?: string; erreur?: string; messages: Record<string, string> }) {
  if (ok) return <Alert tone="emeraude" icon={CircleCheck} title={messages[ok] ?? "C'est enregistré."} />;
  if (erreur) return <Alert tone="rouge" icon={CircleAlert} title="L'opération n'a pas abouti">{erreur.slice(0, 200)}</Alert>;
  return null;
}

export function sp(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
