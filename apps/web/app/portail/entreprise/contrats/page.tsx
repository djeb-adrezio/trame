import { CONTRACT_STATUSES, CONTRACT_TYPES, dateCourte, euros, fullName } from "@trame/core";
import { Alert, Badge, Card, Empty, StatusBadge } from "@trame/ui";
import { Download, FileText, Info, Receipt } from "lucide-react";
import type { Metadata } from "next";
import { requireOrg } from "@/lib/session";
import { fromYmd } from "@/lib/public/time";
import { contractDocsFor, contractsFor, INVOICE_LABEL, invoicesFor, loadTutorSpace } from "../_lib/data";
import { NoApprentice, NoTutor } from "../_lib/ui";

export const metadata: Metadata = { title: "Contrats & factures" };

const DOC_STATUS: Record<string, string> = { genere: "Émis", a_signer: "À signer", signe: "Signé", archive: "Archivé" };

export default async function ContratsPage() {
  const ctx = await requireOrg(["tuteur"]);
  const { tutors, apprentices, learnerIds, companyNames } = await loadTutorSpace(ctx);
  const head = (
    <div className="page-h">
      <div className="col g4"><span className="eyebrow">Administratif</span><h1 className="h1">Contrats &amp; factures</h1></div>
    </div>
  );
  if (!tutors.length) return <>{head}<NoTutor orgName={ctx.org.name} /></>;
  if (!apprentices.length) return <>{head}<NoApprentice /></>;

  const [contracts, docs] = await Promise.all([contractsFor(ctx.org.id, learnerIds), contractDocsFor(ctx.org.id, learnerIds)]);
  const invoices = await invoicesFor(ctx.org.id, contracts.map((c) => c.id), companyNames);
  const nameOf = (id: string) => { const a = apprentices.find((x) => x.l.id === id); return a ? fullName(a.l) : "—"; };
  const toPay = invoices.filter((i) => i.payerType === "entreprise" && (i.status === "emise" || i.status === "en_retard"));

  return (
    <>
      {head}
      <Card flush>
        <div className="card-h" style={{ padding: "18px 20px" }}><h2 className="h3">Contrats de vos apprentis</h2><span className="xs muted">{contracts.length} contrat{contracts.length > 1 ? "s" : ""}</span></div>
        {contracts.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Apprenti</th><th>Type</th><th>Période</th><th>Financeur</th><th>Dépôt</th><th>Statut</th></tr></thead>
              <tbody>
                {contracts.map((c) => (
                  <tr key={c.id}>
                    <td className="strong">{nameOf(c.learnerId)}</td>
                    <td>{CONTRACT_TYPES[c.type as keyof typeof CONTRACT_TYPES] ?? c.type}</td>
                    <td className="small">{c.startDate ? dateCourte(fromYmd(c.startDate)) : "—"} → {c.endDate ? dateCourte(fromYmd(c.endDate)) : "—"}
                      {c.trialEndDate ? <div className="xs muted">Fin d'essai : {dateCourte(fromYmd(c.trialEndDate))}</div> : null}</td>
                    <td className="small">{c.funder ?? "—"}{c.npecCents ? <div className="xs muted">NPEC {euros(c.npecCents)}</div> : null}</td>
                    <td className="small">{c.depositRef ? <><span className="mono">{c.depositRef}</span><div className="xs muted">{dateCourte(c.depositedAt)}</div></> : <span className="muted">Non déposé</span>}</td>
                    <td><StatusBadge status={c.status} label={CONTRACT_STATUSES[c.status as keyof typeof CONTRACT_STATUSES]} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <div className="p20"><Empty icon={FileText} title="Aucun contrat">Les contrats de vos apprentis apparaîtront ici dès leur création par le centre.</Empty></div>}
      </Card>

      <div className="split">
        <Card>
          <div className="card-h"><h2 className="h3">Documents contractuels</h2></div>
          {docs.length ? (
            <div className="list">
              {docs.map((d) => (
                <div className="list-item" key={d.id}>
                  <span className="ic-box ic-soft" style={{ width: 32, height: 32, borderRadius: 8 }}><FileText className="i i-sm" aria-hidden="true" /></span>
                  <div className="col grow"><span className="small strong">{d.title}</span><span className="xs muted">{DOC_STATUS[d.status] ?? d.status} · {dateCourte(d.createdAt)}</span></div>
                  {d.status === "a_signer" ? <Badge tone="roi">À signer</Badge> : null}
                  <a className="btn btn-ghost btn-icon btn-sm" href={`/portail/documents/${d.id}`} target="_blank" rel="noopener" aria-label={`Télécharger ${d.title}`}><Download className="i i-sm" aria-hidden="true" /></a>
                </div>
              ))}
            </div>
          ) : <p className="small muted">Aucun document contractuel disponible pour le moment.</p>}
          <Alert tone="roi" icon={Info}>L'aide à l'embauche d'un apprenti est versée chaque mois par l'État, sur la base des déclarations sociales de votre entreprise, selon le barème en vigueur.</Alert>
        </Card>

        <Card flush>
          <div className="card-h" style={{ padding: "18px 20px" }}>
            <h2 className="h3">Factures</h2>
            {toPay.length ? <Badge tone="roi">{euros(toPay.reduce((s, i) => s + i.amountCents, 0))} à régler</Badge> : <Badge tone="emeraude">Rien à régler</Badge>}
          </div>
          {invoices.length ? (
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>N°</th><th>Objet</th><th>Payeur</th><th className="r">Montant</th><th>Statut</th></tr></thead>
                <tbody>
                  {invoices.map((i) => (
                    <tr key={i.id}>
                      <td className="mono">{i.number}</td>
                      <td style={{ whiteSpace: "normal", minWidth: 180 }}>{i.label}{i.dueAt ? <div className="xs muted">Échéance {dateCourte(fromYmd(i.dueAt))}</div> : null}</td>
                      <td className="small">{i.payerType === "entreprise" ? "Votre entreprise" : i.payerName}</td>
                      <td className="r num">{euros(i.amountCents, { decimals: true })}</td>
                      <td><StatusBadge status={i.status} label={INVOICE_LABEL[i.status]} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <div className="p20"><Empty icon={Receipt} title="Aucune facture">Les contrats de vos apprentis sont pris en charge par votre OPCO.</Empty></div>}
        </Card>
      </div>
    </>
  );
}
