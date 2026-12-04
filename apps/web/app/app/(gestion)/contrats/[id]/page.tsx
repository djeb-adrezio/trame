import { CONTRACT_STATUSES, CONTRACT_TYPES, dateCourte, dateHeure, euros, fullName, nombre, OPCOS, type FilStepKey } from "@trame/core";
import { and, asc, company, db, desc, eq, invoice, tutor } from "@trame/db";
import { Alert, Avatar, Card, CardHeader, Fil, StatusBadge, cn } from "@trame/ui";
import { AlertTriangle, Building2, Check, ChevronDown, FilePlus2, GraduationCap, Pencil, Send, X, Zap } from "lucide-react";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { hasModule, modulePage } from "@/lib/app/ctx";
import { CERFA_SECTIONS, NPEC_SCHEDULE, cerfaFieldLabel, cerfaMeta } from "@/lib/app/contrats-cerfa";
import { ageAt, isDepositLate, loadContract, minPayPct, trialEndingSoon } from "@/lib/app/contrats";
import { todayYmd } from "@/lib/app/facturation";
import { ActionButton } from "../../../_components/action-button";
import { ActionForm, SubmitButton } from "../../../_components/action-form";
import { CreatableSelect } from "../../../_components/creatable-select";
import { Dialog } from "../../../_components/dialog";
import { PageHeader } from "../../../_components/page-header";
import { Popover } from "../../../_components/popover";
import {
  createCerfaDocument, decideContract, depositContract, invoiceInstallment, prefillCerfaWithBoost, saveCerfa, setContractStatus, updateContract,
} from "../actions";
import { ContractFields } from "../_components/contract-fields";

export const metadata: Metadata = { title: "Contrat" };

const label = (s: string) => CONTRACT_STATUSES[s as keyof typeof CONTRACT_STATUSES] ?? s;
const cents = (c: number | null) => (c == null ? "" : String(c / 100).replace(".", ","));

export default async function ContratPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await modulePage("contrats");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const fc = await loadContract(ctx, id);
  if (!fc) notFound();
  const { c, l, co, t, f, s } = fc;
  const org = ctx.org.id;
  const today = todayYmd();

  const [companies, tutors, invoices] = await Promise.all([
    db.select({ id: company.id, name: company.name, opco: company.opco }).from(company).where(eq(company.organizationId, org)).orderBy(asc(company.name)),
    db.select({ id: tutor.id, firstName: tutor.firstName, lastName: tutor.lastName, companyId: tutor.companyId }).from(tutor).where(eq(tutor.organizationId, org)).orderBy(asc(tutor.lastName)),
    db.select({ id: invoice.id, number: invoice.number, label: invoice.label, amountCents: invoice.amountCents, status: invoice.status })
      .from(invoice).where(and(eq(invoice.organizationId, org), eq(invoice.contractId, id))).orderBy(desc(invoice.createdAt)),
  ]);

  const data = c.cerfaData ?? {};
  const meta = cerfaMeta(data);
  const name = fullName(l);
  const late = isDepositLate(c, today);
  const trial = trialEndingSoon(c);
  const age = ageAt(l.birthDate, c.startDate);
  const minPct = minPayPct(age);
  const payPct = Number((data.contrat_remuneration_pct ?? "").replace(",", "."));
  const payTooLow = c.type === "apprentissage" && minPct !== null && Number.isFinite(payPct) && payPct > 0 && payPct < minPct;
  const deadline = c.startDate ? new Date(new Date(`${c.startDate}T00:00:00Z`).getTime() + 5 * 86_400_000).toISOString().slice(0, 10) : null;
  const billing = hasModule(ctx, "facturation");
  const order = ["brouillon", "a_signer", "signe", "depose", "accepte"];
  const reached = (st: string) => order.indexOf(c.status) >= order.indexOf(st);

  const timeline = [
    { label: "Brouillon créé", date: dateCourte(c.createdAt), state: "done" as const },
    { label: "Pré-remplissage Boost", date: meta.boostAt ? dateCourte(meta.boostAt) : c.boostFilled ? "fait" : "—", state: c.boostFilled ? ("boost" as const) : ("todo" as const) },
    { label: "Envoyé en signature", date: reached("a_signer") ? "fait" : "—", state: reached("a_signer") ? ("done" as const) : ("todo" as const) },
    { label: "Signatures employeur et apprenti", date: reached("signe") ? "fait" : "—", state: reached("signe") ? ("done" as const) : ("todo" as const) },
    { label: `Dépôt ${c.funder ? `auprès de ${c.funder}` : "OPCO"}${c.type === "apprentissage" ? " via DECA" : ""}`, date: c.depositedAt ? dateCourte(c.depositedAt) : deadline ? `avant le ${dateCourte(deadline)}` : "—", state: c.depositedAt ? ("done" as const) : late ? ("late" as const) : ("todo" as const) },
    { label: c.status === "refuse" ? "Refus de prise en charge" : "Accord de prise en charge", date: c.status === "accepte" || c.status === "refuse" ? "fait" : "—", state: c.status === "accepte" ? ("ok" as const) : c.status === "refuse" ? ("late" as const) : ("todo" as const) },
  ];
  const dotCls = { done: "dot dot-ink", boost: "dot dot-mauve", todo: "dot dot-mute", late: "dot dot-rouge", ok: "dot dot-emeraude" };

  const base = c.npecCents ?? c.totalCents ?? 0;
  const billedLabels = new Set(invoices.map((i) => i.label));

  return (
    <>
      <PageHeader
        title={`Contrat — ${name}`}
        subtitle={<>{CONTRACT_TYPES[c.type as keyof typeof CONTRACT_TYPES] ?? c.type} · {co?.name ?? "sans entreprise"}{c.startDate ? ` · début le ${dateCourte(c.startDate)}` : ""}</>}
        breadcrumb={[{ label: "Contrats", href: "/app/contrats" }, { label: name }]}
        actions={
          <>
            <StatusBadge status={c.status} label={label(c.status)} />
            <Popover button={<>Changer le statut<ChevronDown className="i i-sm" /></>} buttonClassName="btn" width={240}>
              <div className="col" style={{ padding: 6 }} role="menu" aria-label="Statuts du contrat">
                {Object.entries(CONTRACT_STATUSES).map(([k, v]) => (
                  <ActionButton key={k} action={setContractStatus.bind(null, id, k)} className="nav-item w-full border-0 bg-transparent cursor-pointer text-left" disabled={k === c.status}
                    confirm={k === "rompu" ? "Déclarer la rupture de ce contrat ? L'apprenant sera signalé en alerte sur le Fil." : undefined}>
                    <StatusBadge status={k} label={v} />{k === c.status ? <Check className="i i-sm" style={{ marginLeft: "auto" }} /> : null}
                  </ActionButton>
                ))}
              </div>
            </Popover>
            <ActionButton action={createCerfaDocument.bind(null, id)} className="btn"><FilePlus2 className="i i-sm" />Ajouter au dossier</ActionButton>
            <Link href={`/app/apprenants/${l.id}`} className="btn"><GraduationCap className="i i-sm" />Fiche apprenant</Link>
          </>
        }
      />

      {trial ? <Alert tone="rouge" icon={AlertTriangle} title={`Fin de période d'essai le ${dateCourte(c.trialEndDate)}`}>Planifiez l'entretien de suivi avec {name} et {t ? fullName(t) : "le maître d'apprentissage"} avant cette date.</Alert> : null}
      {late ? <Alert tone="rouge" icon={AlertTriangle} title="Dépôt hors délai">Le contrat a commencé le {dateCourte(c.startDate)} et n'est pas encore déposé : la prise en charge par l'OPCO peut être compromise.</Alert> : null}

      <Card tight>
        <div className="row between wrap g8"><span className="small strong">Le Fil de {name}</span><span className="xs faint">Le contrat signé ou déposé fait passer l'apprenant à l'étape « Contrat », l'accord à « Formation ».</span></div>
        <Fil current={l.filStep as FilStepKey} alert={l.filAlert} compact />
      </Card>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "flex-start" }}>
        {/* Colonne synthèse */}
        <div className="col g16" style={{ flex: "1 1 340px", minWidth: 0 }}>
          <Card>
            <CardHeader title="Synthèse" actions={
              <Dialog trigger={<><Pencil className="i i-sm" />Modifier</>} triggerClassName="btn btn-sm" title="Modifier le contrat" width={720}>
                <ActionForm action={updateContract.bind(null, id)} className="col g16">
                  <ContractFields companies={companies} tutors={tutors.map((x) => ({ id: x.id, name: fullName(x), companyId: x.companyId }))}
                    initial={{ type: c.type, companyId: c.companyId, tutorId: c.tutorId, funder: c.funder, startDate: c.startDate, endDate: c.endDate, trialEndDate: c.trialEndDate, npec: cents(c.npecCents), total: cents(c.totalCents) }} />
                  <div className="row" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…">Enregistrer</SubmitButton></div>
                </ActionForm>
              </Dialog>
            } />
            <dl className="col g10" style={{ margin: 0 }}>
              {([
                ["Type", CONTRACT_TYPES[c.type as keyof typeof CONTRACT_TYPES] ?? c.type],
                ["Financeur", c.funder ?? "À préciser"],
                ["NPEC annuel", c.npecCents ? euros(c.npecCents) : "—"],
                ["Coût total du parcours", c.totalCents ? euros(c.totalCents) : "—"],
                ["Période", `${dateCourte(c.startDate)} → ${dateCourte(c.endDate)}`],
                ["Fin de période d'essai", dateCourte(c.trialEndDate)],
                ["Formation", f ? (hasModule(ctx, "catalogue") ? <Link href={`/app/catalogue/${f.id}`}>{f.title}</Link> : f.title) : "—"],
                [ctx.tenant.type === "of" ? "Session" : "Promotion", s ? <Link href={`/app/promotions/${s.id}`}>{s.name}</Link> : "—"],
                ["Âge au début", age !== null ? `${age} ans${minPct !== null && c.type === "apprentissage" ? ` · minimum ${minPct} % du SMIC en 1ʳᵉ année` : ""}` : "—"],
              ] as [string, ReactNode][]).map(([k, v]) => (
                <div key={k} className="row between g12" style={{ alignItems: "flex-start" }}><dt className="small muted">{k}</dt><dd className="small strong" style={{ margin: 0, textAlign: "right" }}>{v}</dd></div>
              ))}
            </dl>
            <hr className="hr" />
            <div className="col g10">
              {co ? (
                <Link href={`/app/entreprises/${co.id}`} className="row g10" style={{ color: "var(--text)" }}>
                  <span className="ic-box ic-soft"><Building2 className="i" /></span>
                  <span className="col" style={{ lineHeight: 1.3 }}><span className="small strong">{co.name}</span><span className="xs faint">{[co.sector, co.city, co.opco].filter(Boolean).join(" · ")}</span></span>
                </Link>
              ) : <span className="small muted">Aucune entreprise rattachée.</span>}
              {t ? (
                <div className="row g10"><Avatar name={fullName(t)} /><span className="col" style={{ lineHeight: 1.3 }}><Link href={`/app/tuteurs?entreprise=${t.companyId}`} className="small strong" style={{ color: "var(--text)" }}>{fullName(t)}</Link><span className="xs faint">{[t.jobTitle ?? "Maître d'apprentissage", t.email].filter(Boolean).join(" · ")}</span></span></div>
              ) : <span className="small muted">Aucun maître d'apprentissage désigné.</span>}
            </div>
          </Card>

          <Card>
            <CardHeader title="Suivi du dépôt" subtitle={c.depositRef ? <>Référence <span className="mono">{c.depositRef}</span></> : undefined} />
            <div className="col">
              {timeline.map((s) => (
                <div key={s.label} className="list-item">
                  <span className={dotCls[s.state]} />
                  <span className={cn("small grow", s.state === "todo" && "faint", s.state === "late" && "c-rouge")}>{s.label}</span>
                  <span className={cn("xs", s.state === "late" ? "c-rouge" : "faint")}>{s.date}</span>
                </div>
              ))}
            </div>
            {c.status === "brouillon" ? <ActionButton action={setContractStatus.bind(null, id, "a_signer")} className="btn btn-sm"><Send className="i i-sm" />Envoyer en signature</ActionButton> : null}
            {c.status === "a_signer" ? <ActionButton action={setContractStatus.bind(null, id, "signe")} className="btn btn-sm"><Check className="i i-sm" />Marquer comme signé</ActionButton> : null}
            {["brouillon", "a_signer", "signe", "refuse"].includes(c.status) ? (
              <Dialog trigger={<><Send className="i i-sm" />Déclarer le dépôt</>} triggerClassName={c.status === "signe" ? "btn btn-sm btn-primary" : "btn btn-sm"} title="Dépôt auprès du financeur"
                description={c.type === "apprentissage" ? "Déposez le CERFA sur la plateforme DECA de l'OPCO puis reportez la référence obtenue." : "Reportez la référence du dossier transmis au financeur."}>
                <ActionForm action={depositContract.bind(null, id)} className="col g16">
                  <div className="field"><label className="label" htmlFor="d-ref">Référence de dépôt</label><input id="d-ref" name="depositRef" className="input mono" required minLength={3} defaultValue={c.depositRef ?? ""} placeholder="ex. 9742026123456" /></div>
                  <div className="field"><label className="label" htmlFor="d-date">Date de dépôt</label><input id="d-date" name="depositedAt" type="date" className="input" max={today} defaultValue={today} /></div>
                  <div className="field"><label className="label" htmlFor="d-funder">Financeur</label>
                    <CreatableSelect id="d-funder" name="funder" defaultValue="" allowFree emptyLabel={`Conserver : ${c.funder ?? "non renseigné"}`}
                      options={OPCOS.map((o) => ({ value: o, label: o }))} />
                    <span className="hint">Un autre financeur ? Saisissez son nom.</span>
                  </div>
                  {meta.missingRequired.length ? <Alert tone="rouge" icon={AlertTriangle} title="CERFA incomplet">{meta.missingRequired.length} champ(s) obligatoire(s) vide(s) : {meta.missingRequired.slice(0, 4).map(cerfaFieldLabel).join(", ")}{meta.missingRequired.length > 4 ? "…" : ""}</Alert> : null}
                  <div className="row" style={{ justifyContent: "flex-end" }}><SubmitButton pendingLabel="Enregistrement…">Enregistrer le dépôt</SubmitButton></div>
                </ActionForm>
              </Dialog>
            ) : null}
            {c.status === "depose" ? (
              <div className="row g8 wrap">
                <ActionButton action={decideContract.bind(null, id, "accepte")} className="btn btn-sm btn-emeraude"><Check className="i i-sm" />Prise en charge accordée</ActionButton>
                <ActionButton action={decideContract.bind(null, id, "refuse")} className="btn btn-sm btn-danger-ghost" confirm="Enregistrer le refus de prise en charge ?"><X className="i i-sm" />Refusée</ActionButton>
              </div>
            ) : null}
          </Card>

          <Card>
            <CardHeader title="Échéancier de facturation" subtitle="Calendrier indicatif, ajustable selon le financeur." actions={base ? <span className="badge badge-outline">{c.npecCents ? "NPEC" : "Total"} : {euros(base)}</span> : null} />
            {base ? (
              <div className="table-wrap card-sunk" style={{ padding: 0 }}>
                <table className="table">
                  <thead><tr><th>Échéance</th><th>Part</th><th className="r">Montant</th>{billing ? <th /> : null}</tr></thead>
                  <tbody>
                    {NPEC_SCHEDULE.map((st, i) => {
                      const done = billedLabels.has(`Prise en charge NPEC — ${st.label.toLowerCase()} · ${name}`);
                      return (
                        <tr key={st.label}>
                          <td>{st.label}</td><td className="muted">{st.when}</td><td className="r num">{euros(Math.round(base * st.share))}</td>
                          {billing ? <td className="r">{done ? <span className="badge badge-emeraude">Facturée</span> : c.status === "accepte" ? <ActionButton action={invoiceInstallment.bind(null, id, i)} className="btn btn-sm">Facturer</ActionButton> : <span className="xs faint">après accord</span>}</td> : null}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <span className="small muted">Renseignez le NPEC ou le coût total pour calculer l'échéancier.</span>}
            {invoices.length ? (
              <div className="col g6">
                <span className="eyebrow">Factures liées</span>
                {invoices.map((inv) => (
                  <Link key={inv.id} href={`/app/facturation?q=${encodeURIComponent(inv.number)}`} className="row between small" style={{ color: "var(--text)" }}>
                    <span className="mono">{inv.number}</span><span className="num">{euros(inv.amountCents)}</span><StatusBadge status={inv.status} />
                  </Link>
                ))}
              </div>
            ) : null}
          </Card>
        </div>

        {/* CERFA */}
        <section className="card" style={{ flex: "999 1 620px", gap: 18 }} aria-labelledby="cerfa-t">
          <div className="card-h">
            <div className="col g2"><h2 id="cerfa-t" className="h2">CERFA FA13 — {name}</h2><span className="small muted">{nombre(meta.filled)} champs renseignés sur {meta.total}{f ? ` · ${f.title}` : ""}</span></div>
            <ActionButton action={prefillCerfaWithBoost.bind(null, id)} className="btn btn-sm btn-mauve"><Zap className="i i-sm" />Pré-remplir avec Boost</ActionButton>
          </div>
          {c.boostFilled ? (
            <div className="boost">
              <div className="boost-h"><span className="boost-mark"><Zap className="i" /></span>Boost a pré-rempli {nombre(meta.boostFields.size)} champ{meta.boostFields.size > 1 ? "s" : ""}{meta.boostAt ? ` le ${dateHeure(meta.boostAt)}` : ""}</div>
              <span className="small" style={{ color: "var(--text-2)" }}>Les champs surlignés en mauve viennent de Boost (dossier de l'apprenant, fiche entreprise, formation) : vérifiez-les avant signature et dépôt.</span>
              {meta.warnings.length || payTooLow ? (
                <ul className="small col g4" style={{ margin: 0, paddingLeft: 18, color: "var(--text-2)" }}>
                  {payTooLow ? <li className="c-rouge">Rémunération de {payPct} % du SMIC : {minPct} % minimum attendus pour un apprenti de {age} ans en 1ʳᵉ année.</li> : null}
                  {meta.warnings.map((w) => <li key={w}>{w}</li>)}
                </ul>
              ) : null}
            </div>
          ) : (
            <Alert tone="mauve" icon={Zap} title="Gagnez du temps avec Boost">Boost remplit les champs connus à partir de la fiche apprenant, de l'entreprise, du maître d'apprentissage et de la formation, puis signale les points à vérifier.</Alert>
          )}
          <ActionForm key={c.updatedAt.toISOString()} action={saveCerfa.bind(null, id)} className="col g20">
            {CERFA_SECTIONS.map((sec) => (
              <fieldset key={sec.key} className="col g10" style={{ border: 0, padding: 0, margin: 0 }}>
                <legend className="eyebrow" style={{ marginBottom: 10 }}>{sec.title}</legend>
                <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(240px, 100%), 1fr))", gap: 12 }}>
                  {sec.fields.map((fl) => {
                    const v = data[fl.key] ?? (fl.key === "employeur_raison_sociale" ? data.employeur ?? "" : "");
                    const fromBoost = meta.boostFields.has(fl.key) && !!v;
                    const missing = fl.required && !v;
                    const err = fl.key === "contrat_remuneration_pct" && payTooLow;
                    return (
                      <div key={fl.key} className="field" style={fl.wide ? { gridColumn: "1 / -1" } : undefined}>
                        <label className="label" htmlFor={`cf-${fl.key}`}>{fl.label}{fl.required ? <span className="c-rouge"> *</span> : null}</label>
                        <input id={`cf-${fl.key}`} name={fl.key} type={fl.type ?? "text"} className="input" defaultValue={v}
                          aria-invalid={err || undefined}
                          style={fromBoost ? { background: "var(--mauve-tint)", borderColor: "var(--mauve-line)" } : err || missing ? { borderColor: err ? "var(--rouge)" : "var(--rouge-line)" } : undefined} />
                        {err ? <span className="hint c-rouge">Minimum attendu : {minPct} % du SMIC</span> : fromBoost ? <span className="hint c-mauve">Rempli par Boost</span> : missing ? <span className="hint c-rouge">Champ obligatoire</span> : fl.hint ? <span className="hint">{fl.hint}</span> : null}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
            ))}
            <div className="row between wrap g8" style={{ position: "sticky", bottom: 0, background: "var(--bg)", padding: "12px 0 0", borderTop: "1px solid var(--line)" }}>
              <span className="small muted">{meta.missingRequired.length ? `${meta.missingRequired.length} champ(s) obligatoire(s) à compléter` : "Tous les champs obligatoires sont renseignés."}</span>
              <SubmitButton pendingLabel="Enregistrement…">Enregistrer le CERFA</SubmitButton>
            </div>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
