import { dateCourte } from "@trame/core";
import { Badge, Empty } from "@trame/ui";
import { BookOpen, Check, PenLine } from "lucide-react";
import type { Metadata } from "next";
import { getMyLearner } from "@/lib/public/portal-data";
import { moisAnnee } from "@/lib/public/time";
import { requireOrg } from "@/lib/session";
import { NoLearner } from "../_lib/blocks";
import { myLivret } from "../_lib/data";
import { SubmitButton } from "../_lib/ui";
import { signLivretEntry } from "./actions";
import { LivretForm } from "./livret-form";

export const metadata: Metadata = { title: "Livret d'apprentissage" };

const LEVELS = ["Non acquis", "En cours", "Acquis", "Maîtrisé"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export default async function LivretPage() {
  const ctx = await requireOrg(["apprenant"]);
  const me = await getMyLearner(ctx);
  if (!me) return <><h1 className="h1">Livret d'apprentissage</h1><NoLearner /></>;
  const entries = await myLivret(ctx, me);
  const signed = new Set(entries.filter((e) => e.learnerSignedAt).map((e) => e.period.toLowerCase()));
  const now = new Date();
  const periods = [0, 1, 2]
    .map((k) => cap(moisAnnee(new Date(now.getFullYear(), now.getMonth() - k, 15))))
    .filter((p) => !signed.has(p.toLowerCase()));
  const tutorName = me.tutor ? `${me.tutor.firstName} ${me.tutor.lastName}` : null;

  return (
    <>
      <div className="page-h">
        <div className="col g4"><span className="eyebrow">{me.company ? `En alternance chez ${me.company.name}` : me.formation?.title ?? "Votre formation"}</span><h1 className="h1">Livret d'apprentissage</h1></div>
        {tutorName ? <span className="small muted">Maître d'apprentissage : <span className="strong" style={{ color: "var(--text)" }}>{tutorName}</span></span> : null}
      </div>
      <p className="muted" style={{ maxWidth: 760 }}>Le livret fait le lien entre le centre et l'entreprise : chaque mois, vous décrivez vos missions, votre tuteur les valide et votre formateur référent les commente.</p>

      <div className="split-2-1">
        <section className="col g16" aria-label="Historique du livret">
          {entries.length ? entries.map((e) => {
            const done = !!e.learnerSignedAt && !!e.tutorSignedAt;
            return (
              <article key={e.id} className="card">
                <div className="card-h">
                  <h2 className="h3">{e.period}</h2>
                  {done ? <Badge tone="emeraude"><Check className="i i-sm" aria-hidden="true" />Signé par tous</Badge>
                    : !e.learnerSignedAt ? <Badge tone="mauve">À signer</Badge>
                    : <Badge tone="roi">En attente du tuteur</Badge>}
                </div>
                {e.activities ? <div className="card-sunk col g4"><span className="xs muted">Vos missions</span><p className="small" style={{ whiteSpace: "pre-wrap" }}>{e.activities}</p></div> : null}
                {e.skills?.length ? (
                  <div className="col g6">
                    <span className="eyebrow">Compétences évaluées</span>
                    {e.skills.map((s) => (
                      <div key={s.skill} className="row between g8">
                        <span className="small">{s.skill}</span>
                        <Badge tone={s.level >= 3 ? "emeraude" : s.level === 2 ? "roi" : "outline"}>{LEVELS[Math.max(0, Math.min(3, s.level - 1))]}</Badge>
                      </div>
                    ))}
                  </div>
                ) : null}
                {e.tutorComment ? <div className="col g2"><span className="xs muted">Appréciation du tuteur</span><p className="small">« {e.tutorComment} »</p></div> : null}
                {e.trainerComment ? <div className="col g2"><span className="xs muted">Commentaire du formateur référent</span><p className="small">« {e.trainerComment} »</p></div> : null}
                <div className="row between wrap g8">
                  <span className="xs faint">
                    {e.learnerSignedAt ? `Signé par vous le ${dateCourte(e.learnerSignedAt)}` : "Pas encore signé par vous"}
                    {" · "}
                    {e.tutorSignedAt ? `par le tuteur le ${dateCourte(e.tutorSignedAt)}` : "en attente du tuteur"}
                  </span>
                  {!e.learnerSignedAt ? (
                    <form action={signLivretEntry.bind(null, e.id)}>
                      <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Signature…"><PenLine className="i i-sm" aria-hidden="true" />Signer</SubmitButton>
                    </form>
                  ) : null}
                </div>
              </article>
            );
          }) : <Empty icon={BookOpen} title="Votre livret est vide">Rédigez votre première période avec le formulaire.</Empty>}
        </section>
        <section className="card" aria-labelledby="nouvelle-periode" style={{ alignSelf: "flex-start" }}>
          <h2 className="h3" id="nouvelle-periode">Rédiger une période</h2>
          {periods.length
            ? <LivretForm periods={periods} tutorName={tutorName} />
            : <p className="small muted">Vos trois dernières périodes sont déjà signées. Revenez le mois prochain.</p>}
        </section>
      </div>
    </>
  );
}
