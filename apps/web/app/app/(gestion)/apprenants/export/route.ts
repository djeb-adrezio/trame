import { filStep, FUNDINGS, isStaff, type FilStepKey } from "@trame/core";
import { asc, company, db, eq, formation, learner, trainingSession } from "@trame/db";
import { orgForApi } from "@/lib/session";
import { learnerWhere, type LearnerFilters } from "../query";

/** Export CSV (séparateur « ; », UTF-8 avec BOM pour Excel) de la liste filtrée des apprenants. */
export async function GET(req: Request) {
  const ctx = await orgForApi("staff");
  if (!ctx || !isStaff(ctx.role)) return new Response("Non autorisé", { status: 401 });
  const url = new URL(req.url);
  const sp = Object.fromEntries(url.searchParams.entries()) as LearnerFilters;
  const rows = await db
    .select({ l: learner, formation: formation.title, session: trainingSession.name, company: company.name })
    .from(learner)
    .leftJoin(formation, eq(formation.id, learner.formationId))
    .leftJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
    .leftJoin(company, eq(company.id, learner.companyId))
    .where(learnerWhere(ctx.org.id, sp))
    .orderBy(asc(learner.lastName), asc(learner.firstName))
    .limit(10000);
  const cell = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ["Nom", "Prénom", "E-mail", "Téléphone", "Commune", "Étape du Fil", "Alerte", "Motif de l'alerte", "Formation", "Session", "Entreprise", "Financement", "Handicap", "Créée le"];
  const lines = rows.map(({ l, formation: f, session: s, company: c }) => [
    l.lastName, l.firstName, l.email, l.phone, l.city, filStep(l.filStep as FilStepKey).label, l.filAlert ? "Oui" : "Non", l.filAlertReason,
    f, s, c, l.funding ? (FUNDINGS as Record<string, string>)[l.funding] ?? l.funding : "", l.disability ? "Oui" : "Non", l.createdAt.toISOString().slice(0, 10),
  ].map(cell).join(";"));
  const body = "﻿" + [header.join(";"), ...lines].join("\r\n");
  return new Response(body, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="apprenants-${new Date(Date.now() + 4 * 3600_000).toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
