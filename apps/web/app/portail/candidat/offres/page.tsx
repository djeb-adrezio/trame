import { initiales } from "@trame/core";
import { Badge, Empty } from "@trame/ui";
import { Briefcase, Check, MapPin } from "lucide-react";
import type { Metadata } from "next";
import { getMyLearner } from "@/lib/public/portal-data";
import { jourMoisAnnee } from "@/lib/public/time";
import { requireOrg } from "@/lib/session";
import { Flash, NoLearner, sp } from "../../apprenant/_lib/blocks";
import { SubmitButton } from "../../apprenant/_lib/ui";
import { expressInterest } from "../actions";
import { interestSubjects, myApplications, offerSubject, openOffers } from "../_lib/data";

export const metadata: Metadata = { title: "Offres d'alternance" };

export default async function OffresPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireOrg(["candidat"]);
  const me = await getMyLearner(ctx);
  if (!me) return <><h1 className="h1">Offres d'alternance</h1><NoLearner what="candidat" /></>;
  const q = await searchParams;
  const [offers, apps, sent] = await Promise.all([openOffers(ctx), myApplications(ctx, me), interestSubjects(ctx, me)]);
  const fid = apps[0]?.a.formationId;
  const sorted = [...offers].sort((a, b) => Number(b.o.formationId === fid) - Number(a.o.formationId === fid));
  const matching = offers.filter((o) => o.o.formationId === fid).length;

  return (
    <>
      <div className="page-h">
        <div className="col g4"><span className="eyebrow">Entreprises partenaires de {ctx.org.name}</span><h1 className="h1">Offres d'alternance</h1></div>
        <span className="small muted"><span className="strong" style={{ color: "var(--text)" }}>{offers.length} offre{offers.length > 1 ? "s" : ""}</span>{fid ? ` · dont ${matching} pour votre formation` : ""}</span>
      </div>
      <Flash ok={sp(q.ok)} erreur={sp(q.erreur)} messages={{ interet: "C'est noté : l'équipe d'admission transmet votre intérêt à l'entreprise." }} />
      <p className="small muted" style={{ maxWidth: 760 }}>Signalez les offres qui vous intéressent : l'équipe du centre fait le lien avec l'entreprise et vous accompagne jusqu'à la signature du contrat.</p>

      {sorted.length ? (
        <div className="grid cols-auto-l">
          {sorted.map(({ o, c, f }) => {
            const done = sent.has(offerSubject(o.id));
            const mine = !!fid && o.formationId === fid;
            return (
              <article key={o.id} id={`offre-${o.id}`} className="card" style={mine ? { outline: "2px solid var(--mauve-line)", outlineOffset: -1 } : undefined}>
                <div className="row g12" style={{ alignItems: "flex-start" }}>
                  <span className="avatar avatar-lg avatar-sq" aria-hidden="true">{initiales(c.name)}</span>
                  <div className="col g2 grow" style={{ minWidth: 0 }}>
                    <h2 className="h3">{o.title}</h2>
                    <span className="small muted">{c.name}{c.sector ? ` · ${c.sector}` : ""}</span>
                  </div>
                  {mine ? <Badge tone="mauve">Votre formation</Badge> : null}
                </div>
                <div className="grid cols-auto-s" style={{ gap: 8 }}>
                  <div className="card-sunk col g2"><span className="xs faint">Formation associée</span><span className="small strong">{f?.title ?? "Toutes formations"}</span></div>
                  <div className="card-sunk col g2"><span className="xs faint">Début du contrat</span><span className="small strong">{o.startDate ? jourMoisAnnee(o.startDate) : "À convenir"}</span></div>
                </div>
                {o.description ? <p className="small muted">{o.description}</p> : null}
                <div className="row between wrap g8">
                  <span className="row g6 xs faint"><MapPin className="i i-sm" aria-hidden="true" />{o.city ?? c.city ?? "La Réunion"}</span>
                  {done ? (
                    <Badge tone="emeraude"><Check className="i i-sm" aria-hidden="true" />Intérêt transmis</Badge>
                  ) : (
                    <form action={expressInterest.bind(null, o.id)}>
                      <SubmitButton className="btn btn-primary btn-sm" pendingLabel="Envoi…">Je suis intéressé·e</SubmitButton>
                    </form>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : <Empty icon={Briefcase} title="Aucune offre ouverte pour le moment">Revenez bientôt : les entreprises partenaires publient leurs offres tout au long de l'année.</Empty>}
    </>
  );
}
