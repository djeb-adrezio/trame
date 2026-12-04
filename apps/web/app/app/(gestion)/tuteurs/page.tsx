import { fullName, nombre } from "@trame/core";
import { and, asc, company, count, db, eq, ilike, isNotNull, isNull, learner, or, tutor } from "@trame/db";
import { Avatar, Empty, Field, Kpi } from "@trame/ui";
import { Building2, Filter, Mail, Pencil, Phone, Plus, Save, UserCheck, UserX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import type { SQL } from "drizzle-orm";
import { staffPage } from "@/lib/app/ctx";
import { ActionForm, SubmitButton } from "../../_components/action-form";
import { Dialog } from "../../_components/dialog";
import { PageHeader } from "../../_components/page-header";
import { SearchParamInput, SelectParam } from "../../_components/url-filters";
import { saveTutor } from "../entreprises/actions";
import { CreatableSelect } from "../../_components/creatable-select";

export const metadata: Metadata = { title: "Maîtres d'apprentissage" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
type Tutor = typeof tutor.$inferSelect;

/** Formulaire tuteur avec choix de l'entreprise (entreprise créable à la volée). */
function TutorForm({ companies, t, companyId }: { companies: { id: string; label: string }[]; t?: Tutor; companyId?: string }) {
  const p = t ? `tu-${t.id.slice(0, 8)}` : "tu-new";
  return (
    <ActionForm action={saveTutor} className="col g12">
      {t ? <input type="hidden" name="id" value={t.id} /> : null}
      {t ? <input type="hidden" name="companyId" value={t.companyId} /> : (
        <Field label="Entreprise" htmlFor={`${p}-company`}>
          <CreatableSelect id={`${p}-company`} name="companyId" required defaultValue={companyId ?? ""} placeholder="Choisir une entreprise"
            options={companies.map((c) => ({ value: c.id, label: c.label }))} create={{ kind: "entreprise" }} />
        </Field>
      )}
      <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Field label="Prénom" htmlFor={`${p}-first`}><input id={`${p}-first`} name="firstName" className="input" required defaultValue={t?.firstName ?? ""} /></Field>
        <Field label="Nom" htmlFor={`${p}-last`}><input id={`${p}-last`} name="lastName" className="input" required defaultValue={t?.lastName ?? ""} /></Field>
        <Field label="E-mail" htmlFor={`${p}-email`}><input id={`${p}-email`} name="email" type="email" className="input" defaultValue={t?.email ?? ""} /></Field>
        <Field label="Téléphone" htmlFor={`${p}-phone`}><input id={`${p}-phone`} name="phone" className="input" defaultValue={t?.phone ?? ""} /></Field>
      </div>
      <Field label="Fonction" htmlFor={`${p}-job`}><input id={`${p}-job`} name="jobTitle" className="input" placeholder="Responsable de magasin" defaultValue={t?.jobTitle ?? ""} /></Field>
      <div className="row g8" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…"><Save className="i i-sm" />{t ? "Enregistrer" : "Ajouter le tuteur"}</SubmitButton></div>
    </ActionForm>
  );
}

export default async function TuteursPage({ searchParams }: { searchParams: SP }) {
  const ctx = await staffPage();
  const sp = await searchParams;
  const org = ctx.org.id;
  const q = one(sp.q).trim();
  const companyId = one(sp.entreprise);

  const where: SQL[] = [eq(tutor.organizationId, org)];
  if (companyId) where.push(eq(tutor.companyId, companyId));
  if (q) {
    const like = `%${q.replace(/[%_]/g, "").slice(0, 80)}%`;
    where.push(or(ilike(tutor.firstName, like), ilike(tutor.lastName, like), ilike(tutor.email, like), ilike(company.name, like))!);
  }

  const [companies, rows, load, [{ n: withoutTutor } = { n: 0 }]] = await Promise.all([
    db.select({ id: company.id, name: company.name, city: company.city }).from(company).where(eq(company.organizationId, org)).orderBy(asc(company.name)),
    db.select({ t: tutor, companyName: company.name, companyCity: company.city }).from(tutor).innerJoin(company, eq(company.id, tutor.companyId))
      .where(and(...where)).orderBy(asc(tutor.lastName), asc(tutor.firstName)),
    db.select({ id: learner.tutorId, n: count() }).from(learner).where(and(eq(learner.organizationId, org), isNotNull(learner.tutorId))).groupBy(learner.tutorId),
    db.select({ n: count() }).from(learner).where(and(eq(learner.organizationId, org), isNotNull(learner.companyId), isNull(learner.tutorId))),
  ]);
  const apprentices = new Map(load.map((l) => [l.id, l.n]));
  const companyOpts = companies.map((c) => ({ id: c.id, label: c.city ? `${c.name} (${c.city})` : c.name }));
  const followed = rows.filter((r) => apprentices.get(r.t.id)).length;
  const filtered = Boolean(q || companyId);

  return (
    <>
      <PageHeader
        title="Maîtres d'apprentissage"
        subtitle="Les tuteurs en entreprise qui accompagnent vos apprentis (livret d'apprentissage, suivi, entretiens)."
        breadcrumb={[{ label: "Maîtres d'apprentissage" }]}
        actions={
          companies.length ? (
            <Dialog title="Nouveau maître d'apprentissage" description="Rattachez le tuteur à son entreprise ; il pourra ensuite être désigné sur la fiche d'un apprenti." triggerClassName="btn btn-primary" trigger={<><Plus className="i i-sm" />Nouveau tuteur</>}>
              <TutorForm companies={companyOpts} companyId={companyId || undefined} />
            </Dialog>
          ) : null
        }
      />

      <div className="grid cols-auto-s">
        <Kpi label="Maîtres d'apprentissage" value={nombre(rows.length)} icon={UserCheck} foot={filtered ? "correspondant aux filtres" : undefined} />
        <Kpi label="Avec un apprenti suivi" value={nombre(followed)} icon={Building2} />
        <Kpi label="Apprentis sans tuteur" value={nombre(withoutTutor)} icon={UserX} tone={withoutTutor ? "rouge" : undefined} foot="en entreprise, tuteur à désigner" />
      </div>

      <section className="card card-flush">
        <div className="row g8 wrap" style={{ padding: "12px 16px", borderBottom: "1px solid var(--line)" }}>
          <SearchParamInput placeholder="Nom, e-mail, entreprise" label="Rechercher un tuteur" />
          <SelectParam param="entreprise" label="Entreprise" allLabel="Toutes les entreprises" options={companyOpts.map((c) => ({ value: c.id, label: c.label }))} style={{ maxWidth: 260 }} />
          {filtered ? <Link href="/app/tuteurs" className="btn btn-ghost btn-sm"><Filter className="i i-sm" />Réinitialiser</Link> : null}
        </div>
        {rows.length === 0 ? (
          <div style={{ padding: 24 }}><Empty icon={UserCheck} title="Aucun maître d'apprentissage">{filtered ? "Aucun tuteur ne correspond à ces filtres." : companies.length ? "Ajoutez les tuteurs de vos entreprises partenaires." : "Ajoutez d'abord une entreprise partenaire."}</Empty></div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Tuteur</th><th>Entreprise</th><th>Contact</th><th className="r">Apprentis suivis</th><th className="r">Action</th></tr></thead>
              <tbody>
                {rows.map(({ t, companyName, companyCity }) => {
                  const name = fullName(t);
                  const n = apprentices.get(t.id) ?? 0;
                  return (
                    <tr key={t.id}>
                      <td><span className="row g10"><Avatar name={name} /><span className="col" style={{ lineHeight: 1.3 }}><span className="strong">{name}</span><span className="xs faint">{t.jobTitle ?? "Maître d'apprentissage"}</span></span></span></td>
                      <td><Link href={`/app/entreprises/${t.companyId}`} className="col" style={{ lineHeight: 1.3 }}><span>{companyName}</span>{companyCity ? <span className="xs faint">{companyCity}</span> : null}</Link></td>
                      <td>
                        <span className="col g2 small">
                          {t.email ? <a href={`mailto:${t.email}`} className="row g4"><Mail className="i i-sm" />{t.email}</a> : null}
                          {t.phone ? <a href={`tel:${t.phone.replace(/\s/g, "")}`} className="row g4"><Phone className="i i-sm" />{t.phone}</a> : null}
                          {!t.email && !t.phone ? <span className="faint">—</span> : null}
                        </span>
                      </td>
                      <td className="r num">{n ? <Link href={`/app/entreprises/${t.companyId}`}>{n}</Link> : <span className="faint">0</span>}</td>
                      <td className="r">
                        <Dialog title={`Modifier ${name}`} triggerClassName="btn btn-ghost btn-icon btn-sm" triggerLabel={`Modifier ${name}`} trigger={<Pencil className="i i-sm" />}>
                          <TutorForm companies={companyOpts} t={t} />
                        </Dialog>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
