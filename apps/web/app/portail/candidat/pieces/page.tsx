import { dateCourte } from "@trame/core";
import { Badge, Empty } from "@trame/ui";
import { CircleCheck, FileText, Upload } from "lucide-react";
import type { Metadata } from "next";
import { getMyLearner } from "@/lib/public/portal-data";
import { UPLOAD_ACCEPT } from "@/lib/public/uploads";
import { requireOrg } from "@/lib/session";
import { Flash, NoLearner, sp } from "../../apprenant/_lib/blocks";
import { myApplications, myDeposits } from "../_lib/data";

export const metadata: Metadata = { title: "Pièces à déposer" };

function UploadForm({ applicationId, piece, label }: { applicationId: string; piece: string; label?: string }) {
  const id = `f-${piece.replace(/\W+/g, "-")}-${applicationId.slice(0, 6)}`;
  return (
    <form method="post" action="/portail/candidat/pieces/deposer" encType="multipart/form-data" className="row g8 wrap" style={{ alignItems: "flex-end" }}>
      <input type="hidden" name="applicationId" value={applicationId} />
      <input type="hidden" name="piece" value={piece} />
      {piece === "__autre" ? (
        <div className="field" style={{ flex: "1 1 200px" }}>
          <label className="label" htmlFor={`${id}-nom`}>Nom de la pièce</label>
          <input id={`${id}-nom`} name="autre" className="input" required maxLength={100} placeholder="Ex. attestation de stage" />
        </div>
      ) : null}
      <div className="field" style={{ flex: "2 1 240px" }}>
        <label className="label" htmlFor={id}>{label ?? "Fichier"}</label>
        <input id={id} name="fichier" type="file" required accept={UPLOAD_ACCEPT} className="input" style={{ paddingTop: 7 }} />
      </div>
      <button type="submit" className="btn btn-primary"><Upload className="i i-sm" aria-hidden="true" />Déposer</button>
    </form>
  );
}

export default async function PiecesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrg(["candidat"]);
  const me = await getMyLearner(ctx);
  if (!me) return <><h1 className="h1">Pièces à déposer</h1><NoLearner what="candidat" /></>;
  const q = await searchParams;
  const [apps, deposits] = await Promise.all([myApplications(ctx, me), myDeposits(ctx, me)]);
  const app = apps[0];
  const missing = app?.a.missingDocuments ?? [];

  return (
    <>
      <div className="page-h">
        <div className="col g4"><span className="eyebrow">{app?.f.title ?? ctx.org.name}</span><h1 className="h1">Pièces à déposer</h1></div>
        {app ? (missing.length ? <Badge tone="rouge" dot>{missing.length} pièce{missing.length > 1 ? "s" : ""} manquante{missing.length > 1 ? "s" : ""}</Badge> : <Badge tone="emeraude" dot>Dossier complet</Badge>) : null}
      </div>
      <Flash ok={sp(q.ok)} erreur={sp(q.erreur)} messages={{ piece: "Pièce déposée : l'équipe d'admission va la vérifier." }} />
      <p className="small muted" style={{ maxWidth: 760 }}>Formats acceptés : PDF, JPG, PNG, WEBP ou photo prise avec votre téléphone (4 Mo au maximum par fichier). Vos pièces ne sont visibles que par l'équipe du centre.</p>

      {!app ? <Empty icon={FileText} title="Aucune candidature en cours">Votre dossier apparaîtra ici après votre pré-inscription.</Empty> : (
        <section className="card" aria-labelledby="manquantes">
          <h2 className="h3" id="manquantes">Pièces demandées</h2>
          {missing.length ? (
            <div className="col g10">
              {missing.map((p) => (
                <div key={p} className="card card-tight col g10">
                  <div className="row g12">
                    <span className="ic-box ic-soft-rouge" style={{ width: 32, height: 32, borderRadius: 8 }}><Upload className="i i-sm" aria-hidden="true" /></span>
                    <div className="col grow"><span className="strong small">{p}</span><span className="xs muted">Demandée par l'équipe d'admission</span></div>
                    <Badge tone="rouge">À déposer</Badge>
                  </div>
                  <UploadForm applicationId={app.a.id} piece={p} label={`Fichier — ${p}`} />
                </div>
              ))}
            </div>
          ) : (
            <div className="alert alert-emeraude" role="status"><CircleCheck className="i" aria-hidden="true" /><span className="small">Aucune pièce manquante : votre dossier est complet.</span></div>
          )}
          <details className="card-sunk" style={{ display: "block" }}>
            <summary className="small strong" style={{ cursor: "pointer" }}>Ajouter une autre pièce (facultatif)</summary>
            <div style={{ marginTop: 12 }}><UploadForm applicationId={app.a.id} piece="__autre" /></div>
          </details>
        </section>
      )}

      <section className="card" aria-labelledby="deposees">
        <div className="card-h"><h2 className="h3" id="deposees">Pièces déjà déposées</h2><span className="xs muted">{deposits.length}</span></div>
        {deposits.length ? (
          <div className="list">
            {deposits.map((d) => (
              <div key={d.id} className="list-item">
                <span className="ic-box ic-soft-emeraude" style={{ width: 32, height: 32, borderRadius: 8 }}><CircleCheck className="i i-sm" aria-hidden="true" /></span>
                <div className="col grow"><span className="small strong">{d.title}</span><span className="xs muted">Déposée le {dateCourte(d.createdAt)}</span></div>
                <Badge tone="emeraude">Déposée</Badge>
                <a className="btn btn-sm" href={`/portail/documents/${d.id}`} aria-label={`Ouvrir ${d.title}`}>Ouvrir</a>
              </div>
            ))}
          </div>
        ) : <p className="small muted">Vous n'avez encore déposé aucune pièce.</p>}
      </section>
    </>
  );
}
