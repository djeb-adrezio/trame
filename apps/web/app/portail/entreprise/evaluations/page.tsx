import { dateCourte } from "@trame/core";
import { Badge, Card, Empty } from "@trame/ui";
import { ClipboardCheck } from "lucide-react";
import type { Metadata } from "next";
import { requireOrg } from "@/lib/session";
import { EVAL_PREFIX, loadTutorSpace, signedLivrets } from "../_lib/data";
import { EvaluationForm } from "../_lib/forms";
import { NoApprentice, NoTutor } from "../_lib/ui";

export const metadata: Metadata = { title: "Évaluations en entreprise" };

const GENERIC = [
  "Accueillir et comprendre le besoin du client ou de l'usager",
  "Organiser son travail et respecter les consignes",
  "Mettre en œuvre les techniques du métier",
  "Utiliser les outils numériques de l'entreprise",
];
const SAVOIR_ETRE = "Savoir-être professionnel (ponctualité, implication, travail en équipe)";
const LEVELS = ["", "Non acquis", "En cours", "Acquis", "Maîtrisé"];

export default async function EvaluationsPage() {
  const ctx = await requireOrg(["tuteur"]);
  const { tutors, apprentices, learnerIds } = await loadTutorSpace(ctx);
  const head = (
    <div className="page-h">
      <div className="col g4"><span className="eyebrow">Positionnement trimestriel</span><h1 className="h1">Évaluations en entreprise</h1></div>
    </div>
  );
  if (!tutors.length) return <>{head}<NoTutor orgName={ctx.org.name} /></>;
  if (!apprentices.length) return <>{head}<NoApprentice /></>;

  const skillsByLearner: Record<string, string[]> = {};
  for (const a of apprentices) {
    const blocks = (a.f?.programme ?? []).map((b) => b.title).filter(Boolean).slice(0, 4);
    skillsByLearner[a.l.id] = [...(blocks.length ? blocks : GENERIC), SAVOIR_ETRE];
  }
  const done = (await signedLivrets(ctx.org.id, learnerIds)).filter((r) => r.e.period.startsWith(EVAL_PREFIX));

  return (
    <>
      {head}
      <div className="split-2-1">
        <Card>
          <div className="card-h"><h2 className="h3">Nouvelle évaluation</h2><Badge tone="roi">Envoyée au formateur référent</Badge></div>
          <p className="small muted">Positionnez l'apprenti sur les compétences travaillées en entreprise. L'évaluation est jointe à son livret d'apprentissage.</p>
          <EvaluationForm learners={apprentices.map((a) => ({ id: a.l.id, name: `${a.l.firstName} ${a.l.lastName}${a.f ? ` — ${a.f.title}` : ""}` }))} skillsByLearner={skillsByLearner} />
        </Card>
        <Card>
          <div className="card-h"><h2 className="h3">Évaluations rendues</h2><span className="xs muted">{done.length}</span></div>
          {done.length ? (
            <div className="list">
              {done.map((d) => (
                <details className="list-item" key={d.e.id} style={{ display: "block" }}>
                  <summary className="row between g8" style={{ cursor: "pointer" }}>
                    <span className="col g2"><span className="small strong">{d.firstName} {d.lastName}</span><span className="xs muted">{d.e.period.replace(`${EVAL_PREFIX} — `, "")} · envoyée le {dateCourte(d.e.tutorSignedAt ?? d.e.createdAt)}</span></span>
                    <Badge tone="emeraude">Envoyée</Badge>
                  </summary>
                  <ul className="col g4" style={{ margin: "10px 0 0", paddingLeft: 18 }}>
                    {(d.e.skills ?? []).map((s) => <li key={s.skill} className="small">{s.skill} : <span className="strong">{LEVELS[s.level] ?? s.level}</span></li>)}
                  </ul>
                  {d.e.tutorComment ? <p className="small muted" style={{ marginTop: 8 }}>« {d.e.tutorComment} »</p> : null}
                </details>
              ))}
            </div>
          ) : <Empty icon={ClipboardCheck} title="Aucune évaluation rendue">Vos évaluations envoyées apparaîtront ici.</Empty>}
        </Card>
      </div>
    </>
  );
}
