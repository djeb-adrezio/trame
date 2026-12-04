"use client";
import { useRouter } from "next/navigation";
import { ConfirmButton } from "@/components/ui";
import { supprimerEspace } from "../actions";

/** Suppression définitive (double confirmation), puis retour à la liste. */
export function DeleteSpaceButton({ id, slug, name }: { id: string; slug: string; name: string }) {
  const router = useRouter();
  return (
    <ConfirmButton action={supprimerEspace.bind(null, id)} variant="danger" icon="Trash2" typeToConfirm={slug} confirmLabel="Supprimer définitivement"
      title={`Supprimer ${name} ?`}
      body="L’espace, ses utilisateurs sans autre espace, ses apprenants, documents, factures et tout son historique métier seront effacés. Cette action est irréversible : exportez les données avant si nécessaire."
      onDone={(r) => { if (r.ok) router.push("/espaces"); }}>
      Supprimer l’espace
    </ConfirmButton>
  );
}
