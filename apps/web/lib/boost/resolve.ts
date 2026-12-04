import "server-only";
import { fullName } from "@trame/core";
import { and, asc, company, db, eq, formation, ilike, learner, ne, or, room, site, sql, trainingSession, tutor } from "@trame/db";
import { trainerOptions } from "@/lib/pedago/data";
import type { OrgContext } from "@/lib/session";

/**
 * Résolution des références données par le modèle (identifiant ou nom) vers un
 * élément de l'espace actif. Jamais de lecture hors de `ctx.org.id`.
 */
export type RefKind = "entreprise" | "formation" | "session" | "site" | "salle" | "apprenant" | "tuteur";
export type Ref = { id: string; label: string; hint?: string | null };
export type Resolved = { ok: true; ref: Ref } | { ok: false; error: string; candidates?: Ref[] };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: string) => UUID.test(v);

const KIND_LABEL: Record<RefKind, string> = {
  entreprise: "entreprise", formation: "formation", session: "promotion ou session", site: "site", salle: "salle", apprenant: "apprenant", tuteur: "tuteur",
};

function like(v: string) {
  return `%${v.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
}

async function find(ctx: OrgContext, kind: RefKind, value: string, byId: boolean): Promise<Ref[]> {
  const org = ctx.org.id;
  const p = like(value);
  switch (kind) {
    case "entreprise": {
      const rows = await db.select({ id: company.id, name: company.name, city: company.city }).from(company)
        .where(and(eq(company.organizationId, org), byId ? eq(company.id, value) : or(ilike(company.name, p), ilike(company.siret, p)))).orderBy(asc(company.name)).limit(8);
      return rows.map((r) => ({ id: r.id, label: r.name, hint: r.city }));
    }
    case "formation": {
      const rows = await db.select({ id: formation.id, title: formation.title, level: formation.level }).from(formation)
        .where(and(eq(formation.organizationId, org), byId ? eq(formation.id, value) : ilike(formation.title, p))).orderBy(asc(formation.title)).limit(8);
      return rows.map((r) => ({ id: r.id, label: r.title, hint: r.level ? `Niveau ${r.level}` : null }));
    }
    case "session": {
      const rows = await db.select({ id: trainingSession.id, name: trainingSession.name, formation: formation.title, start: trainingSession.startDate }).from(trainingSession)
        .innerJoin(formation, eq(formation.id, trainingSession.formationId))
        .where(and(eq(trainingSession.organizationId, org), byId ? eq(trainingSession.id, value) : or(ilike(trainingSession.name, p), ilike(formation.title, p))))
        .orderBy(asc(trainingSession.startDate)).limit(8);
      return rows.map((r) => ({ id: r.id, label: r.name, hint: `${r.formation} · début ${r.start}` }));
    }
    case "site": {
      const rows = await db.select({ id: site.id, name: site.name, city: site.city }).from(site)
        .where(and(eq(site.organizationId, org), byId ? eq(site.id, value) : or(ilike(site.name, p), ilike(site.city, p)))).orderBy(asc(site.name)).limit(8);
      return rows.map((r) => ({ id: r.id, label: `${r.name} (${r.city})` }));
    }
    case "salle": {
      const rows = await db.select({ id: room.id, name: room.name, capacity: room.capacity, site: site.name }).from(room).leftJoin(site, eq(site.id, room.siteId))
        .where(and(eq(room.organizationId, org), byId ? eq(room.id, value) : ilike(room.name, p))).orderBy(asc(room.name)).limit(8);
      return rows.map((r) => ({ id: r.id, label: r.name, hint: [r.site, `${r.capacity} places`].filter(Boolean).join(" · ") }));
    }
    case "apprenant": {
      const rows = await db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, email: learner.email, step: learner.filStep }).from(learner)
        .where(and(eq(learner.organizationId, org), byId ? eq(learner.id, value) : or(
          ilike(sql`${learner.firstName} || ' ' || ${learner.lastName}`, p), ilike(sql`${learner.lastName} || ' ' || ${learner.firstName}`, p), ilike(learner.email, p),
        ))).orderBy(asc(learner.lastName)).limit(8);
      return rows.map((r) => ({ id: r.id, label: fullName(r), hint: `${r.email} · ${r.step}` }));
    }
    case "tuteur": {
      const rows = await db.select({ id: tutor.id, firstName: tutor.firstName, lastName: tutor.lastName, company: company.name }).from(tutor).innerJoin(company, eq(company.id, tutor.companyId))
        .where(and(eq(tutor.organizationId, org), byId ? eq(tutor.id, value) : or(ilike(sql`${tutor.firstName} || ' ' || ${tutor.lastName}`, p), ilike(sql`${tutor.lastName} || ' ' || ${tutor.firstName}`, p))))
        .orderBy(asc(tutor.lastName)).limit(8);
      return rows.map((r) => ({ id: r.id, label: fullName(r), hint: r.company }));
    }
  }
}

/** Identifiant ou nom → élément unique de l'espace (sinon erreur et candidats). */
export async function resolveRef(ctx: OrgContext, kind: RefKind, raw: string | undefined | null): Promise<Resolved> {
  const value = (raw ?? "").trim();
  if (!value) return { ok: false, error: `Précisez ${KIND_LABEL[kind] === "entreprise" ? "l'entreprise" : `la ${KIND_LABEL[kind]}`}.` };
  if (isUuid(value)) {
    const [hit] = await find(ctx, kind, value, true);
    return hit ? { ok: true, ref: hit } : { ok: false, error: `Aucun élément « ${KIND_LABEL[kind]} » avec cet identifiant dans cet espace.` };
  }
  const rows = await find(ctx, kind, value, false);
  const exact = rows.filter((r) => r.label.toLowerCase() === value.toLowerCase());
  if (exact.length === 1) return { ok: true, ref: exact[0]! };
  if (rows.length === 1) return { ok: true, ref: rows[0]! };
  if (!rows.length) return { ok: false, error: `Aucun élément « ${KIND_LABEL[kind]} » ne correspond à « ${value} » dans cet espace.` };
  return { ok: false, error: `Plusieurs éléments « ${KIND_LABEL[kind]} » correspondent à « ${value} » : précisez lequel.`, candidates: rows.slice(0, 6) };
}

/** Choix proposés dans la carte d'action (listes courtes de l'espace). */
export async function refOptions(ctx: OrgContext, kind: RefKind): Promise<{ value: string; label: string }[] | null> {
  const org = ctx.org.id;
  switch (kind) {
    case "entreprise":
      return (await db.select({ id: company.id, name: company.name }).from(company).where(eq(company.organizationId, org)).orderBy(asc(company.name)).limit(300)).map((r) => ({ value: r.id, label: r.name }));
    case "formation":
      return (await db.select({ id: formation.id, title: formation.title }).from(formation).where(eq(formation.organizationId, org)).orderBy(asc(formation.title)).limit(300)).map((r) => ({ value: r.id, label: r.title }));
    case "session":
      return (await db.select({ id: trainingSession.id, name: trainingSession.name, formation: formation.title }).from(trainingSession).innerJoin(formation, eq(formation.id, trainingSession.formationId))
        .where(and(eq(trainingSession.organizationId, org), ne(trainingSession.status, "terminee"))).orderBy(asc(formation.title), asc(trainingSession.startDate)).limit(300))
        .map((r) => ({ value: r.id, label: `${r.name} — ${r.formation}` }));
    case "site":
      return (await db.select({ id: site.id, name: site.name, city: site.city }).from(site).where(eq(site.organizationId, org)).orderBy(asc(site.name))).map((r) => ({ value: r.id, label: `${r.name} (${r.city})` }));
    case "salle":
      return (await db.select({ id: room.id, name: room.name, site: site.name }).from(room).leftJoin(site, eq(site.id, room.siteId)).where(eq(room.organizationId, org)).orderBy(asc(room.name)))
        .map((r) => ({ value: r.id, label: r.site ? `${r.name} · ${r.site}` : r.name }));
    default:
      return null;
  }
}

/** Formateur : membre de l'espace (« user:<id> ») ou intervenant extérieur (nom libre). */
export async function resolveTrainer(ctx: OrgContext, raw: string | undefined): Promise<{ trainer: string; trainerName: string | null; label: string }> {
  const v = (raw ?? "").trim();
  if (!v) return { trainer: "", trainerName: null, label: "" };
  const members = await trainerOptions(ctx.org.id);
  if (v.startsWith("user:")) {
    const m = members.find((x) => `user:${x.userId}` === v);
    if (m) return { trainer: v, trainerName: null, label: m.name };
  }
  const m = members.find((x) => x.name.toLowerCase() === v.toLowerCase()) ?? members.filter((x) => x.name.toLowerCase().includes(v.toLowerCase())).at(0);
  if (m?.userId) return { trainer: `user:${m.userId}`, trainerName: null, label: m.name };
  return { trainer: "externe", trainerName: v.slice(0, 80), label: `${v.slice(0, 80)} (intervenant extérieur)` };
}
