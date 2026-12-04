import { dateCourte } from "@trame/core";
import { Badge, Empty } from "@trame/ui";
import { Download, FileText, Upload } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getMyLearner } from "@/lib/public/portal-data";
import { requireOrg } from "@/lib/session";
import { NoLearner } from "../_lib/blocks";
import { DOC_KIND, myDocuments } from "../_lib/data";

export const metadata: Metadata = { title: "Documents" };

export default async function DocumentsPage() {
  const ctx = await requireOrg(["apprenant"]);
  const me = await getMyLearner(ctx);
  if (!me) return <><h1 className="h1">Documents</h1><NoLearner /></>;
  const docs = await myDocuments(ctx, me);
  const mine = docs.filter((d) => d.learnerId && d.kind !== "justificatif");
  const deposited = docs.filter((d) => d.learnerId && d.kind === "justificatif");
  const common = docs.filter((d) => !d.learnerId);

  const List = ({ items }: { items: typeof docs }) => (
    <div className="list">
      {items.map((d) => (
        <div key={d.id} className="list-item">
          <span className="ic-box ic-soft" style={{ width: 32, height: 32, borderRadius: 8 }}><FileText className="i i-sm" aria-hidden="true" /></span>
          <div className="col grow" style={{ minWidth: 0 }}>
            <span className="small strong truncate">{d.title}</span>
            <span className="xs muted">{DOC_KIND[d.kind] ?? "Document"} · {d.signedAt ? `signé le ${dateCourte(d.signedAt)}` : `ajouté le ${dateCourte(d.createdAt)}`}</span>
          </div>
          {d.status === "a_signer" ? <Badge tone="roi">À signer au centre</Badge> : d.status === "signe" ? <Badge tone="emeraude">Signé</Badge> : null}
          <a className="btn btn-sm" href={`/portail/documents/${d.id}`} aria-label={`Télécharger ${d.title}`}><Download className="i i-sm" aria-hidden="true" />Ouvrir</a>
        </div>
      ))}
    </div>
  );

  return (
    <>
      <div className="page-h">
        <div className="col g4"><span className="eyebrow">{ctx.org.name}</span><h1 className="h1">Documents</h1></div>
        <Link className="btn" href="/portail/apprenant/assiduite#a-justifier"><Upload className="i i-sm" aria-hidden="true" />Déposer un justificatif d'absence</Link>
      </div>
      <section className="card" aria-labelledby="docs-perso">
        <div className="card-h"><h2 className="h3" id="docs-perso">Mes documents</h2><span className="xs muted">{mine.length} document{mine.length > 1 ? "s" : ""}</span></div>
        {mine.length ? <List items={mine} /> : <Empty icon={FileText} title="Aucun document personnel">Vos convocations, attestations et contrats apparaîtront ici.</Empty>}
      </section>
      {deposited.length ? (
        <section className="card" aria-labelledby="docs-deposes">
          <div className="card-h"><h2 className="h3" id="docs-deposes">Pièces que vous avez déposées</h2></div>
          <List items={deposited} />
        </section>
      ) : null}
      <section className="card" aria-labelledby="docs-centre">
        <div className="card-h"><h2 className="h3" id="docs-centre">Documents du centre</h2><span className="xs muted">Règlement intérieur, calendriers…</span></div>
        {common.length ? <List items={common} /> : <p className="small muted">Aucun document commun publié.</p>}
      </section>
    </>
  );
}
