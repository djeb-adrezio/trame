import { dateCourte } from "@trame/core";
import { Badge, Card, Empty } from "@trame/ui";
import { BookOpen, CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import { requireOrg } from "@/lib/session";
import { EVAL_PREFIX, loadTutorSpace, pendingLivrets, signedLivrets } from "../_lib/data";
import { LivretSignForm } from "../_lib/forms";
import { NoApprentice, NoTutor } from "../_lib/ui";

export const metadata: Metadata = { title: "Livrets à signer" };

const LEVELS = ["", "Non acquis", "En cours", "Acquis", "Maîtrisé"];

export default async function LivretPage() {
  const ctx = await requireOrg(["tuteur"]);
  const { tutors, apprentices, learnerIds } = await loadTutorSpace(ctx);
  const head = (
    <div className="page-h">
      <div className="col g4"><span className="eyebrow">Coordination centre — entreprise</span><h1 className="h1">Livret d'apprentissage</h1></div>
    </div>
  );
  if (!tutors.length) return <>{head}<NoTutor orgName={ctx.org.name} /></>;
  if (!apprentices.length) return <>{head}<NoApprentice /></>;

  const [pending, all] = await Promise.all([pendingLivrets(ctx.org.id, learnerIds), signedLivrets(ctx.org.id, learnerIds)]);
  const signed = all.filter((r) => r.e.tutorSignedAt && !r.e.period.startsWith(EVAL_PREFIX));

  return (
    <>
      {head}
      <p className="muted" style={{ maxWidth: 760 }}>Chaque période, l'apprenti décrit les missions réalisées en entreprise. Relisez, ajoutez votre appréciation puis signez : le livret est transmis au formateur référent.</p>

      <section className="col g12" aria-labelledby="a-signer">
        <h2 className="h3" id="a-signer">À signer <span className="faint" style={{ fontWeight: 500 }}>· {pending.length}</span></h2>
        {pending.length ? (
          <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(420px, 100%), 1fr))" }}>
            {pending.map((p) => (
              <Card key={p.e.id}>
                <div className="card-h">
                  <h3 className="h3">{p.firstName} {p.lastName}</h3>
                  <Badge tone="mauve">{p.e.period}</Badge>
                </div>
                <div className="card-sunk col g6">
                  <span className="xs muted">Missions décrites par l'apprenti{p.e.learnerSignedAt ? ` · rédigé le ${dateCourte(p.e.learnerSignedAt)}` : ""}</span>
                  <p className="small" style={{ whiteSpace: "pre-wrap" }}>{p.e.activities ? `« ${p.e.activities} »` : "L'apprenti n'a pas encore décrit ses missions."}</p>
                </div>
                {p.e.skills?.length ? (
                  <div className="row g6 wrap">
                    {p.e.skills.map((s) => <Badge key={s.skill} tone="outline">{s.skill} · {LEVELS[s.level] ?? s.level}</Badge>)}
                  </div>
                ) : null}
                {p.e.trainerComment ? <p className="small muted"><span className="strong">Formateur référent :</span> {p.e.trainerComment}</p> : null}
                <LivretSignForm entryId={p.e.id} learnerName={p.firstName} defaultComment={p.e.tutorComment} />
              </Card>
            ))}
          </div>
        ) : (
          <Empty icon={CheckCircle2} title="Aucun livret en attente">Tous les livrets de vos apprentis sont signés.</Empty>
        )}
      </section>

      <Card flush>
        <div className="card-h" style={{ padding: "18px 20px" }}><h2 className="h3">Historique des livrets signés</h2><span className="xs muted">{signed.length} période{signed.length > 1 ? "s" : ""}</span></div>
        {signed.length ? (
          <div className="list list-pad">
            {signed.map((s) => (
              <div className="list-item" key={s.e.id} style={{ alignItems: "flex-start" }}>
                <span className="ic-box ic-soft-emeraude" style={{ width: 30, height: 30, borderRadius: 8 }}><CheckCircle2 className="i i-sm" aria-hidden="true" /></span>
                <div className="col grow g2">
                  <span className="small strong">{s.firstName} {s.lastName} — {s.e.period}</span>
                  {s.e.tutorComment ? <span className="small muted">« {s.e.tutorComment} »</span> : null}
                </div>
                <span className="xs faint">Signé le {dateCourte(s.e.tutorSignedAt)}</span>
              </div>
            ))}
          </div>
        ) : <div className="p20"><Empty icon={BookOpen} title="Pas encore d'historique">Les livrets signés apparaîtront ici.</Empty></div>}
      </Card>
    </>
  );
}
