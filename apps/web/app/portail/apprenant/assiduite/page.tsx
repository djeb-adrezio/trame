import { heure, nombre, pourcent } from "@trame/core";
import { Badge, Empty } from "@trame/ui";
import { CircleCheck, Clock, FileText, Upload } from "lucide-react";
import type { Metadata } from "next";
import { getMyLearner } from "@/lib/public/portal-data";
import { jourLong, jourMoisAnnee } from "@/lib/public/time";
import { UPLOAD_ACCEPT } from "@/lib/public/uploads";
import { requireOrg } from "@/lib/session";
import { Flash, NoLearner, sp } from "../_lib/blocks";
import { aJustifier, ATT_LABEL, attendanceStats, JUSTIF_LABEL, myAttendance } from "../_lib/data";

export const metadata: Metadata = { title: "Assiduité" };

export default async function AssiduitePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrg(["apprenant"]);
  const me = await getMyLearner(ctx);
  if (!me) return <><h1 className="h1">Assiduité</h1><NoLearner /></>;
  const q = await searchParams;
  const rows = await myAttendance(ctx, me);
  const stats = attendanceStats(rows);
  const toJustify = rows.filter(aJustifier);
  const history = rows.filter((r) => r.a.status !== "present");

  return (
    <>
      <div className="page-h">
        <div className="col g4"><span className="eyebrow">{me.session?.name ?? me.formation?.title ?? "Votre formation"}</span><h1 className="h1">Assiduité</h1></div>
        {stats.taux != null ? <Badge tone={stats.taux >= 0.9 ? "emeraude" : stats.taux >= 0.8 ? "neutral" : "rouge"}>Taux de présence {pourcent(stats.taux)}</Badge> : null}
      </div>
      <Flash ok={sp(q.ok)} erreur={sp(q.erreur)} messages={{ justificatif: "Justificatif envoyé : la scolarité va l'examiner." }} />

      <div className="grid cols-auto-s">
        <div className="card kpi"><span className="kpi-label"><Clock className="i i-sm" aria-hidden="true" />Heures suivies</span><span className="kpi-value">{nombre(stats.hSuivies)} h</span><span className="kpi-foot">{stats.present + stats.retard} cours émargés</span></div>
        <div className="card kpi"><span className="kpi-label">Absences justifiées</span><span className="kpi-value">{nombre(stats.hJustifiees)} h</span><span className="kpi-foot">{stats.excuse} excusée{stats.excuse > 1 ? "s" : ""}</span></div>
        <div className="card kpi"><span className="kpi-label">Absences</span><span className={stats.absent ? "kpi-value c-rouge" : "kpi-value"}>{stats.absent}</span><span className="kpi-foot">{nombre(stats.hAbsence)} h manquées</span></div>
        <div className="card kpi"><span className="kpi-label">Retards</span><span className="kpi-value">{stats.retard}</span><span className="kpi-foot">depuis le début de la session</span></div>
      </div>

      <section className="card" id="a-justifier" aria-labelledby="titre-justifier">
        <div className="card-h">
          <h2 className="h3" id="titre-justifier">Absences à justifier</h2>
          {toJustify.length ? <Badge tone="rouge">{toJustify.length}</Badge> : null}
        </div>
        {toJustify.length ? (
          <>
            <p className="small muted">Déposez un justificatif (certificat médical, convocation, attestation…) pour chaque absence. {me.company ? "Votre employeur est informé des absences non justifiées." : ""}</p>
            <div className="col g10">
              {toJustify.map((r) => (
                <details key={r.a.id} className="card-sunk" style={{ display: "block" }}>
                  <summary className="row between wrap g8" style={{ cursor: "pointer" }}>
                    <span className="col g2">
                      <span className="small strong">{jourLong(r.c.startsAt)} · {heure(r.c.startsAt)} – {heure(r.c.endsAt)}</span>
                      <span className="xs muted">{r.c.title}{r.c.trainerName ? ` · ${r.c.trainerName}` : ""}</span>
                    </span>
                    <span className="row g8">
                      {r.a.justificationStatus === "refusee" ? <Badge tone="rouge">Justificatif refusé</Badge> : null}
                      <span className="btn btn-sm btn-danger" aria-hidden="true"><Upload className="i i-sm" />Justifier</span>
                    </span>
                  </summary>
                  <form method="post" action="/portail/apprenant/assiduite/justifier" encType="multipart/form-data" className="col g12" style={{ marginTop: 14 }}>
                    <input type="hidden" name="attendanceId" value={r.a.id} />
                    <div className="field">
                      <label className="label" htmlFor={`motif-${r.a.id}`}>Motif de l'absence</label>
                      <input id={`motif-${r.a.id}`} name="motif" className="input" required maxLength={300} placeholder="Ex. rendez-vous médical, convocation administrative…" />
                    </div>
                    <div className="field">
                      <label className="label" htmlFor={`fichier-${r.a.id}`}>Justificatif (PDF ou photo, 4 Mo au maximum)</label>
                      <input id={`fichier-${r.a.id}`} name="fichier" type="file" accept={UPLOAD_ACCEPT} className="input" style={{ paddingTop: 7 }} />
                      <span className="hint">Facultatif mais recommandé : sans pièce, l'absence peut être refusée.</span>
                    </div>
                    <button type="submit" className="btn btn-primary" style={{ alignSelf: "flex-start" }}>Envoyer le justificatif</button>
                  </form>
                </details>
              ))}
            </div>
          </>
        ) : (
          <div className="alert alert-emeraude" role="status"><CircleCheck className="i" aria-hidden="true" /><span className="small">Aucune absence en attente de justificatif.</span></div>
        )}
      </section>

      <section className="card card-flush" aria-labelledby="titre-historique">
        <div className="card-h" style={{ padding: "18px 20px" }}><h2 className="h3" id="titre-historique">Absences, retards et excuses</h2><span className="xs muted">{stats.total} cours émargés au total</span></div>
        {history.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Cours</th><th>Statut</th><th>Justification</th></tr></thead>
              <tbody>
                {history.map((r) => {
                  const st = ATT_LABEL[r.a.status] ?? { label: r.a.status, tone: "neutral" as const };
                  const js = r.a.justificationStatus ? JUSTIF_LABEL[r.a.justificationStatus] : null;
                  return (
                    <tr key={r.a.id}>
                      <td className="small">{jourMoisAnnee(r.c.startsAt)} · {heure(r.c.startsAt)}</td>
                      <td style={{ whiteSpace: "normal", minWidth: 200 }}>{r.c.title}</td>
                      <td><Badge tone={st.tone} dot>{st.label}</Badge></td>
                      <td className="small">
                        {js ? <Badge tone={js.tone}>{js.label}</Badge> : r.a.status === "absent" ? <span className="c-rouge">À justifier</span> : <span className="muted">—</span>}
                        {r.a.justification ? <span className="xs muted" style={{ display: "block", marginTop: 4 }}>{r.a.justification}</span> : null}
                        {r.a.justificationUrl?.startsWith("/portail/documents/") ? <a className="xs row g4" href={r.a.justificationUrl}><FileText className="i i-sm" aria-hidden="true" />Voir la pièce</a> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : <div style={{ padding: 20 }}><Empty icon={CircleCheck} title="Aucune absence ni retard">Toutes vos présences sont enregistrées. Bravo !</Empty></div>}
      </section>
    </>
  );
}
