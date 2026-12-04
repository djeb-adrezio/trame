import type { Metadata } from "next";
import { staffPage } from "@/lib/app/ctx";
import { loadDashboardData } from "@/lib/app/dashboard-data";
import { availableTools } from "@/lib/boost/engine";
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

  // Suggestions rapides : elles mettent en avant ce que Boost sait faire pour CET utilisateur.
  // Une suggestion terminée par « … » est placée dans le champ, à compléter avant envoi.
  const tools = availableTools(ctx);
  const can = (name: string) => tools.write.some((t) => t.name === name) || tools.read.some((t) => t.name === name);
  const cfa = ctx.tenant.type !== "of";
  const chips = [
    can("lister_alertes") && modules.includes("contrats") && tools.read.length ? "Quels contrats ne sont pas déposés ?" : "Quelles sont mes trois priorités aujourd'hui ?",
    can("creer_entreprise") ? "Crée l'entreprise …" : "Qui risque de décrocher ce mois-ci ?",
    can("planifier_cours") ? "Planifie un cours …" : can("creer_candidature") ? "Enregistre la candidature de …" : "Rédige un message de bienvenue pour les nouveaux apprenants",
    cfa ? "Conditions de rupture d'un contrat d'apprentissage après 45 jours ?" : "Comment référencer une formation sur Mon Compte Formation ?",
    modules.includes("qualiopi") ? (cfa ? "Quels indicateurs Qualiopi sont propres aux CFA ?" : "Où en est la préparation Qualiopi ?") : "Fais le bilan du recrutement de ce mois",
  ];

  return (
    <>
      <PageHeader title="Boost" subtitle={`Votre assistant expert de la formation professionnelle : il répond, cherche et agit, uniquement sur les données de ${ctx.org.name}.`} breadcrumb={[{ label: "Pilotage", href: "/app" }, { label: "Boost" }]} />
      <BoostChat storageKey={`trame:boost:${ctx.org.id}:${ctx.user.id}`} userName={ctx.user.name} orgName={ctx.org.name} chips={chips} actions={actions.slice(0, 4)} initialQuestion={sp.q?.slice(0, 500) ?? null} canAct={tools.write.length > 0} />
    </>
  );
}
