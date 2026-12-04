import "server-only";
import { and, db, desc, eq, formation, livretEntry } from "@trame/db";

/** Période de livret du mois en cours (« Décembre 2026 »). */
export function currentPeriod(d: Date = new Date()) {
  const s = new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", month: "long", year: "numeric" }).format(d);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * Compétences à évaluer pour un apprenti : celles déjà présentes dans son livret,
 * complétées par les blocs du programme de sa formation.
 */
export async function skillsFor(orgId: string, l: { id: string; formationId: string | null }) {
  const [entry] = await db
    .select()
    .from(livretEntry)
    .where(and(eq(livretEntry.organizationId, orgId), eq(livretEntry.learnerId, l.id)))
    .orderBy(desc(livretEntry.createdAt))
    .limit(1);
  const [f] = l.formationId
    ? await db.select({ programme: formation.programme }).from(formation).where(and(eq(formation.id, l.formationId), eq(formation.organizationId, orgId))).limit(1)
    : [];
  const skills = [...(entry?.skills ?? [])];
  for (const block of f?.programme ?? []) {
    if (skills.length >= 6) break;
    if (!skills.some((s) => s.skill.toLowerCase() === block.title.toLowerCase())) skills.push({ skill: block.title, level: 0 });
  }
  // Une période déjà signée par le tuteur est close : la suivante commence vierge.
  const closed = !!entry?.tutorSignedAt && entry.period !== currentPeriod();
  return { entry: closed ? null : (entry ?? null), lastEntry: entry ?? null, skills: closed ? skills.map((s) => ({ skill: s.skill, level: 0 })) : skills };
}
