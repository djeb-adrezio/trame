import "server-only";
import { CONTRACT_STATUSES, filIndex, fullName, type FilStepKey } from "@trame/core";
import { and, company, contract, db, eq, formation, learner, site, trainingSession, tutor } from "@trame/db";
import type { OrgContext } from "./ctx";
import { todayYmd } from "./facturation";

export type ContractStatus = keyof typeof CONTRACT_STATUSES;
export function isContractStatus(v: string): v is ContractStatus {
  return v in CONTRACT_STATUSES;
}

/** Contrat complet (apprenant, entreprise, tuteur, formation, session) de l'espace, ou null. */
export async function loadContract(ctx: OrgContext, id: string) {
  const [row] = await db
    .select({ c: contract, l: learner, co: company, t: tutor, f: formation, s: trainingSession })
    .from(contract)
    .innerJoin(learner, and(eq(learner.id, contract.learnerId), eq(learner.organizationId, ctx.org.id)))
    .leftJoin(company, and(eq(company.id, contract.companyId), eq(company.organizationId, ctx.org.id)))
    .leftJoin(tutor, and(eq(tutor.id, contract.tutorId), eq(tutor.organizationId, ctx.org.id)))
    .leftJoin(formation, and(eq(formation.id, learner.formationId), eq(formation.organizationId, ctx.org.id)))
    .leftJoin(trainingSession, and(eq(trainingSession.id, learner.sessionId), eq(trainingSession.organizationId, ctx.org.id)))
    .where(and(eq(contract.id, id), eq(contract.organizationId, ctx.org.id)))
    .limit(1);
  return row ?? null;
}
export type FullContract = NonNullable<Awaited<ReturnType<typeof loadContract>>>;

/** Âge en années révolues à une date donnée. */
export function ageAt(birth: string | null, at: string | null): number | null {
  if (!birth) return null;
  const b = new Date(`${birth}T00:00:00Z`);
  const a = new Date(`${at ?? todayYmd()}T00:00:00Z`);
  let age = a.getUTCFullYear() - b.getUTCFullYear();
  if (a.getUTCMonth() < b.getUTCMonth() || (a.getUTCMonth() === b.getUTCMonth() && a.getUTCDate() < b.getUTCDate())) age--;
  return age;
}

/** Rémunération minimale de 1ʳᵉ année (% du SMIC) selon l'âge. */
export function minPayPct(age: number | null): number | null {
  if (age === null) return null;
  if (age < 18) return 27;
  if (age < 21) return 43;
  if (age < 26) return 53;
  return 100;
}

/** Champs CERFA déductibles directement des données de l'espace (sans IA). */
export async function knownCerfaFields(ctx: OrgContext, fc: FullContract): Promise<Record<string, string>> {
  const { c, l, co, t, f, s } = fc;
  let lieu = "";
  if (s?.siteId) {
    const [st] = await db.select().from(site).where(and(eq(site.id, s.siteId), eq(site.organizationId, ctx.org.id))).limit(1);
    if (st) lieu = [st.name, st.address, st.city].filter(Boolean).join(", ");
  }
  const tn = ctx.tenant;
  const pct = minPayPct(ageAt(l.birthDate, c.startDate));
  const out: Record<string, string | null | undefined> = {
    employeur_raison_sociale: co?.name,
    employeur_siret: co?.siret,
    employeur_type: co ? "Employeur privé" : null,
    employeur_adresse: co?.city ? `${co.city}, La Réunion` : null,
    employeur_telephone: co?.phone,
    employeur_email: co?.email,
    apprenti_nom: l.lastName?.toUpperCase(),
    apprenti_prenom: l.firstName,
    apprenti_date_naissance: l.birthDate,
    apprenti_adresse: [l.address, l.city].filter(Boolean).join(", ") || null,
    apprenti_email: l.email,
    apprenti_telephone: l.phone,
    apprenti_situation_avant: l.situation,
    apprenti_rqth: l.disability ? "Oui" : "Non",
    maitre_nom: t?.lastName?.toUpperCase(),
    maitre_prenom: t?.firstName,
    maitre_emploi: t?.jobTitle,
    maitre_email: t?.email,
    contrat_type: "Contrat initial",
    contrat_date_debut: c.startDate,
    contrat_date_fin: c.endDate,
    contrat_fin_periode_essai: c.trialEndDate,
    contrat_duree_hebdo: "35",
    contrat_remuneration_pct: pct !== null ? String(pct) : null,
    formation_cfa_nom: ctx.org.name,
    formation_cfa_uai: tn.uai,
    formation_cfa_siret: tn.siret,
    formation_diplome: f?.title,
    formation_rncp: f?.rncpCode,
    formation_heures: f?.durationHours != null ? String(f.durationHours) : null,
    formation_date_debut: s?.startDate,
    formation_date_fin: s?.endDate,
    formation_lieu: lieu || (tn.city ? `${ctx.org.name}, ${tn.city}` : null),
  };
  const res: Record<string, string> = {};
  for (const [k, v] of Object.entries(out)) if (v != null && String(v).trim() !== "") res[k] = String(v).trim();
  return res;
}

/** Données transmises à Boost pour le pré-remplissage (sans identifiants techniques). */
export function cerfaContextForBoost(ctx: OrgContext, fc: FullContract) {
  const { c, l, co, t, f, s } = fc;
  return {
    centre: { nom: ctx.org.name, siret: ctx.tenant.siret, uai: ctx.tenant.uai, nda: ctx.tenant.nda, ville: ctx.tenant.city },
    apprenti: { nom: fullName(l), naissance: l.birthDate, ville: l.city, situation: l.situation, handicap: l.disability, age_au_debut: ageAt(l.birthDate, c.startDate) },
    employeur: co ? { raison_sociale: co.name, siret: co.siret, ville: co.city, secteur: co.sector, opco: co.opco } : null,
    maitre_apprentissage: t ? { nom: fullName(t), emploi: t.jobTitle } : null,
    formation: f ? { titre: f.title, rncp: f.rncpCode, niveau: f.level, heures: f.durationHours, certificateur: f.certifier } : null,
    session: s ? { nom: s.name, debut: s.startDate, fin: s.endDate } : null,
    contrat: { type: c.type, debut: c.startDate, fin: c.endDate, fin_periode_essai: c.trialEndDate, financeur: c.funder },
  };
}

/** Contrat hors délai de dépôt : non déposé 5 jours après le début d'exécution. */
export function isDepositLate(c: { status: string; startDate: string | null; type: string }, today = todayYmd()): boolean {
  if (!["brouillon", "a_signer", "signe"].includes(c.status) || !c.startDate) return false;
  if (c.type !== "apprentissage" && c.type !== "professionnalisation") return false;
  return c.startDate <= todayYmd(-5) && today >= c.startDate;
}

/** Fin de période d'essai dans les `days` prochains jours (contrat actif). */
export function trialEndingSoon(c: { status: string; trialEndDate: string | null }, days = 15): boolean {
  if (!c.trialEndDate || ["rompu", "refuse"].includes(c.status)) return false;
  return c.trialEndDate >= todayYmd() && c.trialEndDate <= todayYmd(days);
}

/** L'étape `to` est-elle en avance sur l'étape actuelle ? (on ne recule jamais automatiquement) */
export function isAhead(current: string, to: FilStepKey): boolean {
  return filIndex(current as FilStepKey) < filIndex(to);
}
