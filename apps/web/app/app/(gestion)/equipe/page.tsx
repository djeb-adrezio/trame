import { Lock, Presentation } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { staffPage } from "@/lib/app/ctx";
import { PageHeader } from "../../_components/page-header";
import { Equipe } from "../parametres/equipe";

export const metadata: Metadata = { title: "Équipe" };

/** Équipe de l'espace : membres, rôles et invitations (même gestion que dans Paramètres › Équipe & rôles). */
export default async function EquipePage() {
  const ctx = await staffPage();
  const canAdmin = ctx.role === "owner" || ctx.role === "direction";
  return (
    <>
      <PageHeader
        title="Équipe"
        subtitle="Les membres de l'équipe, leur rôle et les invitations en attente. Le rôle décide du menu et des accès de chacun."
        breadcrumb={[{ label: "Équipe" }]}
        actions={<Link href="/app/formateurs" className="btn"><Presentation className="i i-sm" />Formateurs</Link>}
      />
      {!canAdmin ? (
        <div className="alert alert-roi" role="status">
          <Lock className="i" />
          <span className="small">Consultation seule : seules la direction et la personne propriétaire de l'espace peuvent inviter ou changer un rôle.</span>
        </div>
      ) : null}
      <Equipe ctx={ctx} canAdmin={canAdmin} />
    </>
  );
}
