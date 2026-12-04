import type { Metadata } from "next";
import { staffPage } from "@/lib/app/ctx";
import { loadDashboardData } from "@/lib/app/dashboard-data";
import { PageHeader } from "../../_components/page-header";
import { BoostChat, type Suggestion } from "./boost-chat";

export const metadata: Metadata = { title: "Boost" };

export default async function BoostPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ctx = await staffPage();
  const sp = await searchParams;
  const d = await loadDashboardData(ctx);
  const modules = ctx.tenant.modules ?? [];
  const alerts = d.fil.reduce((a, s) => a + s.alerts, 0);

  // Actions suggérées à partir des données réelles de l'espace.
  const actions: Suggestion[] = [];
  if (alerts) actions.push({ title: `${alerts} parcours en alerte`, detail: "Identifier les personnes à contacter en priorité", href: "/app/fil", prompt: "Qui risque de décrocher en ce moment et que dois-je faire pour chacun ?" });
  if (modules.includes("contrats") && (d.contrats.lateDeposits.length || d.contrats.aTraiter)) actions.push({ title: `${d.contrats.aTraiter} contrats à traiter`, detail: d.contrats.lateDeposits.length ? `${d.contrats.lateDeposits.length} hors délai de dépôt OPCO` : "À signer ou à déposer", href: "/app/contrats", prompt: "Fais le point sur les contrats à signer ou à déposer et propose un ordre de traitement." });
  if (modules.includes("facturation") && d.factures.lateCount) actions.push({ title: `${d.factures.lateCount} factures en retard`, detail: "Préparer les relances aux financeurs", href: "/app/facturation?statut=en_retard", prompt: "Quelles factures sont en retard et comment organiser les relances ?" });
  if (modules.includes("recrutement") && d.candidatures.pending) actions.push({ title: `${d.candidatures.pending} candidatures en cours`, detail: "Résumer les dossiers et les prochaines étapes", href: "/app/recrutement", prompt: "Résume les candidatures en cours et dis-moi lesquelles traiter en premier." });
  if (modules.includes("qualiopi") && d.qualiopi.missing.length) actions.push({ title: `${d.qualiopi.missing.length} indicateurs Qualiopi sans preuve`, detail: "Préparer l'audit", href: "/app/qualiopi", prompt: "Prépare-moi l'audit Qualiopi : où en est-on et que faut-il faire cette semaine ?" });
  if (d.sansEntreprise) actions.push({ title: `${d.sansEntreprise} admis sans entreprise`, detail: "Rapprocher des offres d'alternance", href: "/app/entreprises?onglet=rapprochement", prompt: "Comment aider les admis sans entreprise à trouver un employeur rapidement ?" });

  const chips = [
    "Quelles sont mes trois priorités aujourd'hui ?",
    "Qui risque de décrocher ce mois-ci ?",
    modules.includes("contrats") ? "Rédige une relance pour les CERFA en attente de signature" : "Rédige un message de bienvenue pour les nouveaux apprenants",
    modules.includes("qualiopi") ? "Où en est la préparation Qualiopi ?" : "Fais le bilan du recrutement de ce mois",
  ];

  return (
    <>
      <PageHeader title="Boost" subtitle={`Votre assistant IA, qui travaille uniquement sur les données de ${ctx.org.name}.`} breadcrumb={[{ label: "Pilotage", href: "/app" }, { label: "Boost" }]} />
      <BoostChat storageKey={`trame:boost:${ctx.org.id}:${ctx.user.id}`} userName={ctx.user.name} orgName={ctx.org.name} chips={chips} actions={actions.slice(0, 4)} initialQuestion={sp.q?.slice(0, 500) ?? null} />
    </>
  );
}
