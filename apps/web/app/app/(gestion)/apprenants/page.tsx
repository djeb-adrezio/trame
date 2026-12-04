import { depuis, FIL_STEPS, filStep, FUNDINGS, fullName, nombre, type FilStepKey } from "@trame/core";
import { asc, company, count, db, desc, eq, formation, learner, trainingSession } from "@trame/db";
import { Avatar, Badge } from "@trame/ui";
import { AlertTriangle, Download, Filter, GraduationCap } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { learnerOptions } from "@/lib/app/apprenants";
import { staffPage } from "@/lib/app/ctx";
import { PageHeader } from "../../_components/page-header";
import { pageOf, Pagination } from "../../_components/pagination";
import { SearchParamInput, SelectParam } from "../../_components/url-filters";
import { NewLearnerDialog } from "./forms";
import { learnerWhere, type LearnerFilters } from "./query";

export const metadata: Metadata = { title: "Apprenants" };
const PAGE_SIZE = 25;

export default async function ApprenantsPage({ searchParams }: { searchParams: Promise<LearnerFilters> }) {
  const ctx = await staffPage();
  const sp = await searchParams;
  const page = pageOf(sp);
  const where = learnerWhere(ctx.org.id, sp);

  const base = () => db.select({ n: count() }).from(learner)
    .leftJoin(formation, eq(formation.id, learner.formationId))
    .leftJoin(company, eq(company.id, learner.companyId));
  const [options, [{ n: total } = { n: 0 }], rows] = await Promise.all([
    learnerOptions(ctx.org.id),
    base().where(where),
    db.select({
      id: learner.id, firstName: learner.firstName, lastName: learner.lastName, email: learner.email, city: learner.city,
      step: learner.filStep, alert: learner.filAlert, alertReason: learner.filAlertReason, disability: learner.disability,
      funding: learner.funding, updatedAt: learner.updatedAt, formation: formation.title, session: trainingSession.name, company: company.name,
    })
      .from(learner)
      .leftJoin(formation, eq(formation.id, learner.formationId))
      .leftJoin(trainingSession, eq(trainingSession.id, learner.sessionId))
      .leftJoin(company, eq(company.id, learner.companyId))
      .where(where)
      .orderBy(desc(learner.filAlert), asc(learner.lastName), asc(learner.firstName))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
  ]);

  const params: Record<string, string | undefined> = { q: sp.q, etape: sp.etape, formation: sp.formation, session: sp.session, alerte: sp.alerte, handicap: sp.handicap };
  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...patch })) if (v) p.set(k, v);
    const s = p.toString();
    return s ? `/app/apprenants?${s}` : "/app/apprenants";
  };
  const exportQs = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString();
  const filtered = Object.values(params).some(Boolean);
  const sessionOptions = options.sessions.filter((s) => !sp.formation || s.formationId === sp.formation);

  return (
    <>
      <PageHeader
        title="Apprenants"
        breadcrumb={[{ label: "Parcours" }, { label: "Apprenants" }]}
        subtitle={`${nombre(total)} fiche${total > 1 ? "s" : ""}${filtered ? " correspondant aux filtres" : " dans votre espace"} — prospects, candidats, apprentis, stagiaires et diplômés.`}
        actions={
          <>
            <Link href="/app/fil" className="btn">Voir Le Fil</Link>
            <a className="btn" href={`/app/apprenants/export${exportQs ? `?${exportQs}` : ""}`}><Download className="i i-sm" />Exporter (CSV)</a>
            <NewLearnerDialog options={options} label="Nouvel apprenant" />
          </>
        }
      />

      <div className="row g8 wrap">
        <SearchParamInput placeholder="Nom, e-mail, commune, formation, entreprise…" label="Rechercher un apprenant" />
        <SelectParam param="etape" label="Étape du Fil" allLabel="Toutes les étapes" options={FIL_STEPS.map((s) => ({ value: s.key, label: s.label }))} />
        <SelectParam param="formation" label="Formation" allLabel="Toutes les formations" options={options.formations.map((f) => ({ value: f.id, label: f.title }))} style={{ maxWidth: 240 }} />
        <SelectParam param="session" label="Session" allLabel="Toutes les sessions" options={sessionOptions.map((s) => ({ value: s.id, label: s.name }))} style={{ maxWidth: 260 }} />
        <Link href={qs({ alerte: sp.alerte === "1" ? undefined : "1", page: undefined })} className={sp.alerte === "1" ? "chip on" : "chip"} aria-pressed={sp.alerte === "1"}><span className="dot dot-rouge" />En alerte</Link>
        <Link href={qs({ handicap: sp.handicap === "1" ? undefined : "1", page: undefined })} className={sp.handicap === "1" ? "chip on" : "chip"} aria-pressed={sp.handicap === "1"}>Situation de handicap</Link>
        {filtered ? <Link href="/app/apprenants" className="btn btn-ghost btn-sm"><Filter className="i i-sm" />Réinitialiser</Link> : null}
      </div>

      <section className="card card-flush">
        {rows.length === 0 ? (
          <div className="empty" style={{ border: 0 }}>
            <span className="ic-box ic-soft"><GraduationCap className="i" /></span>
            <span className="h3" style={{ color: "var(--text)" }}>{filtered ? "Aucun apprenant ne correspond" : "Aucun apprenant pour l'instant"}</span>
            <span className="small">{filtered ? "Modifiez ou réinitialisez les filtres." : "Les pré-inscriptions du catalogue apparaîtront ici automatiquement."}</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr><th scope="col">Apprenant</th><th scope="col">Étape du Fil</th><th scope="col">Formation</th><th scope="col">Entreprise</th><th scope="col">Financement</th><th scope="col">Commune</th><th scope="col" className="r">Mis à jour</th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const step = filStep(r.step as FilStepKey);
                  return (
                    <tr key={r.id}>
                      <td>
                        <Link href={`/app/apprenants/${r.id}`} className="row g10" style={{ color: "var(--text)" }}>
                          <Avatar name={fullName(r)} />
                          <span className="col" style={{ lineHeight: 1.3, minWidth: 0 }}>
                            <span className="small strong row g6">{fullName(r)}{r.disability ? <span className="badge badge-outline" title="Situation de handicap déclarée">RQTH</span> : null}</span>
                            <span className="xs faint">{r.email}</span>
                          </span>
                        </Link>
                      </td>
                      <td>
                        <div className="col g4">
                          <Badge tone={r.alert ? "rouge" : r.step === "certification" ? "emeraude" : "mauve"} dot>{step.label}</Badge>
                          {r.alert && r.alertReason ? <span className="xs c-rouge row g4 truncate" style={{ maxWidth: 220 }} title={r.alertReason}><AlertTriangle className="i i-sm" style={{ width: 12, height: 12 }} />{r.alertReason}</span> : null}
                        </div>
                      </td>
                      <td><span className="col" style={{ lineHeight: 1.3 }}><span className="small truncate" style={{ maxWidth: 240 }}>{r.formation ?? <span className="faint">À définir</span>}</span>{r.session ? <span className="xs faint truncate" style={{ maxWidth: 240 }}>{r.session}</span> : null}</span></td>
                      <td className="small">{r.company ?? <span className="faint">—</span>}</td>
                      <td className="small">{r.funding ? (FUNDINGS as Record<string, string>)[r.funding]?.split(" (")[0] ?? r.funding : <span className="faint">—</span>}</td>
                      <td className="small">{r.city ?? <span className="faint">—</span>}</td>
                      <td className="r xs faint">{depuis(r.updatedAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/app/apprenants" params={params} />
      </section>
    </>
  );
}
