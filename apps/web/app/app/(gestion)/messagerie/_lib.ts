import "server-only";
import { fullName } from "@trame/core";
import { and, application, company, db, eq, inArray, isNotNull, learner, tutor } from "@trame/db";

export type Participant = {
  key: string;
  kind: "apprenant" | "tuteur" | "entreprise" | "autre";
  name: string;
  sub: string | null;
  email: string | null;
  userId: string | null;
  learnerId: string | null;
  href: string | null;
};

const UUID = /^[0-9a-f-]{36}$/i;

/** Résout le destinataire d'un fil (`learner:<id>`, `tutor:<id>`, `company:<id>`) dans l'espace courant. */
export async function resolveParticipants(orgId: string, keys: string[]): Promise<Map<string, Participant>> {
  const ids = { learner: [] as string[], tutor: [] as string[], company: [] as string[] };
  for (const k of keys) {
    const [kind, id] = k.split(":");
    if (id && UUID.test(id) && (kind === "learner" || kind === "tutor" || kind === "company")) ids[kind].push(id);
  }
  const [ls, ts, cs] = await Promise.all([
    ids.learner.length
      ? db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName, email: learner.email, userId: learner.userId, step: learner.filStep, city: learner.city })
          .from(learner).where(and(eq(learner.organizationId, orgId), inArray(learner.id, ids.learner)))
      : [],
    ids.tutor.length
      ? db.select({ id: tutor.id, firstName: tutor.firstName, lastName: tutor.lastName, email: tutor.email, userId: tutor.userId, companyId: tutor.companyId, companyName: company.name, jobTitle: tutor.jobTitle })
          .from(tutor).innerJoin(company, eq(company.id, tutor.companyId)).where(and(eq(tutor.organizationId, orgId), inArray(tutor.id, ids.tutor)))
      : [],
    ids.company.length
      ? db.select({ id: company.id, name: company.name, email: company.email, contactName: company.contactName, city: company.city })
          .from(company).where(and(eq(company.organizationId, orgId), inArray(company.id, ids.company)))
      : [],
  ]);
  const out = new Map<string, Participant>();
  for (const l of ls) out.set(`learner:${l.id}`, { key: `learner:${l.id}`, kind: "apprenant", name: fullName(l), sub: [l.email, l.city].filter(Boolean).join(" · "), email: l.email, userId: l.userId, learnerId: l.id, href: `/app/apprenants/${l.id}` });
  for (const t of ts) out.set(`tutor:${t.id}`, { key: `tutor:${t.id}`, kind: "tuteur", name: fullName(t), sub: [t.jobTitle ?? "Tuteur", t.companyName].filter(Boolean).join(" · "), email: t.email, userId: t.userId, learnerId: null, href: `/app/entreprises/${t.companyId}` });
  for (const c of cs) out.set(`company:${c.id}`, { key: `company:${c.id}`, kind: "entreprise", name: c.name, sub: [c.contactName, c.city].filter(Boolean).join(" · "), email: c.email, userId: null, learnerId: null, href: `/app/entreprises/${c.id}` });
  return out;
}

/* ---------- Audiences des campagnes ---------- */
export const AUDIENCES = {
  prospects: "Prospects (découverte et pré-inscription)",
  candidats: "Candidats en cours de candidature",
  pieces: "Candidats avec pièces manquantes",
  admis_sans_entreprise: "Admis sans entreprise",
  apprenants: "Apprenants en formation",
  diplomes: "Diplômés (certification)",
  tuteurs: "Tuteurs et maîtres d'apprentissage",
  entreprises: "Entreprises partenaires",
} as const;
export type AudienceKey = keyof typeof AUDIENCES;
export const MAX_RECIPIENTS = 200;

export function audienceKeyFromLabel(label: string): AudienceKey | null {
  const e = Object.entries(AUDIENCES).find(([, v]) => v === label);
  return (e?.[0] as AudienceKey) ?? null;
}

/** Destinataires d'une audience (adresses dédoublonnées). */
export async function audienceRecipients(orgId: string, key: AudienceKey): Promise<{ email: string; name: string }[]> {
  const byStep = (steps: string[]) =>
    db.select({ email: learner.email, firstName: learner.firstName, lastName: learner.lastName }).from(learner)
      .where(and(eq(learner.organizationId, orgId), inArray(learner.filStep, steps)));
  let rows: { email: string | null; name: string }[] = [];
  switch (key) {
    case "prospects": rows = (await byStep(["decouverte", "preinscription"])).map((l) => ({ email: l.email, name: fullName(l) })); break;
    case "candidats": rows = (await byStep(["candidature"])).map((l) => ({ email: l.email, name: fullName(l) })); break;
    case "admis_sans_entreprise": rows = (await byStep(["admission", "entreprise"])).map((l) => ({ email: l.email, name: fullName(l) })); break;
    case "apprenants": rows = (await byStep(["formation", "examen"])).map((l) => ({ email: l.email, name: fullName(l) })); break;
    case "diplomes": rows = (await byStep(["certification"])).map((l) => ({ email: l.email, name: fullName(l) })); break;
    case "pieces":
      rows = (await db.select({ email: learner.email, firstName: learner.firstName, lastName: learner.lastName }).from(application)
        .innerJoin(learner, eq(learner.id, application.learnerId))
        .where(and(eq(application.organizationId, orgId), eq(application.status, "a_completer")))).map((l) => ({ email: l.email, name: fullName(l) }));
      break;
    case "tuteurs":
      rows = (await db.select({ email: tutor.email, firstName: tutor.firstName, lastName: tutor.lastName }).from(tutor)
        .where(and(eq(tutor.organizationId, orgId), isNotNull(tutor.email)))).map((t) => ({ email: t.email, name: fullName(t) }));
      break;
    case "entreprises":
      rows = (await db.select({ email: company.email, name: company.name }).from(company)
        .where(and(eq(company.organizationId, orgId), eq(company.partner, true), isNotNull(company.email))));
      break;
  }
  const seen = new Set<string>();
  const out: { email: string; name: string }[] = [];
  for (const r of rows) {
    const e = r.email?.trim().toLowerCase();
    if (!e || seen.has(e) || !e.includes("@")) continue;
    seen.add(e);
    out.push({ email: e, name: r.name });
  }
  return out;
}

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
