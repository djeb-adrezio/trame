import { COMMUNES_REUNION } from "@trame/core";
import { buttonClass } from "@trame/ui";
import Link from "next/link";
import { PageHeader } from "@/components/page";
import { neonSimulation } from "@/lib/neon";
import { requireConsole } from "@/lib/session";
import { Wizard } from "./wizard";

export const metadata = { title: "Créer un espace" };

export default async function NouvelEspacePage() {
  const ctx = await requireConsole("superadmin");
  return (
    <>
      <PageHeader eyebrow="Création manuelle" title="Créer un espace"
        description="Les espaces payés en ligne sont créés automatiquement ; cet assistant sert aux contrats signés hors ligne, aux réseaux et aux essais accompagnés."
        actions={<Link className={buttonClass("default", "sm")} href="/espaces">Annuler</Link>} />
      <Wizard communes={COMMUNES_REUNION.map((c) => c.name).sort((a, b) => a.localeCompare(b, "fr"))} neonSimulationForced={neonSimulation()} inviterName={ctx.user.name} />
    </>
  );
}
