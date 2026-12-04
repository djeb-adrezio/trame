import { Empty } from "@trame/ui";
import { Building2 } from "lucide-react";
import Link from "next/link";

/** État vide : compte tuteur non relié à une fiche de maître d'apprentissage. */
export function NoTutor({ orgName }: { orgName: string }) {
  return (
    <Empty icon={Building2} title="Aucun apprenti rattaché à votre compte" action={<Link className="btn btn-sm" href="/espaces">Voir mes espaces</Link>}>
      Votre compte n'est pas encore relié à une fiche de maître d'apprentissage chez {orgName}. La scolarité du centre peut faire ce rattachement.
    </Empty>
  );
}

export function NoApprentice() {
  return (
    <Empty icon={Building2} title="Aucun apprenti suivi pour le moment">
      Dès qu'un contrat sera établi avec votre entreprise, l'apprenti apparaîtra ici.
    </Empty>
  );
}
