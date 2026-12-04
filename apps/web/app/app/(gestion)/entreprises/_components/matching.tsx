import { dateCourte } from "@trame/core";
import { Avatar, Badge, Empty } from "@trame/ui";
import { AlertTriangle, Handshake, MapPin } from "lucide-react";
import Link from "next/link";
import { rankOffers, type MatchCandidate, type MatchOffer, type MatchTutor } from "@/lib/app/entreprises";
import { PlaceDialog } from "./place-dialog";

/** Liste des candidats admis sans entreprise et des offres les plus compatibles. */
export function MatchingList({ candidates, offers, tutors }: { candidates: MatchCandidate[]; offers: MatchOffer[]; tutors: MatchTutor[] }) {
  if (candidates.length === 0) {
    return <Empty icon={Handshake} title="Tous les admis ont une entreprise">Aucun candidat admis n'attend d'entreprise d'accueil pour le moment.</Empty>;
  }
  return (
    <div className="list list-pad">
      {candidates.map((c) => {
        const pairs = rankOffers(c, offers).slice(0, 3);
        return (
          <div key={c.id} className="list-item" style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
            <div className="row g10" style={{ flex: "1 1 260px", minWidth: 0, alignItems: "flex-start" }}>
              <Avatar name={c.name} />
              <div className="col g2" style={{ minWidth: 0 }}>
                <Link href={`/app/apprenants/${c.id}`} className="small strong" style={{ color: "var(--text)" }}>{c.name}</Link>
                <span className="xs muted truncate">{c.formationTitle ?? "Formation non renseignée"}</span>
                <span className="row g6 wrap">
                  <Badge tone="mauve">{c.stepLabel}</Badge>
                  {c.city ? <span className="xs faint row g4"><MapPin className="i i-sm" style={{ width: 12, height: 12 }} />{c.city}</span> : null}
                  {c.alert ? <Badge tone="rouge"><AlertTriangle className="i i-sm" style={{ width: 12, height: 12 }} />{c.alertReason ?? "Alerte"}</Badge> : null}
                </span>
              </div>
            </div>
            <div className="col g6" style={{ flex: "2 1 420px", minWidth: 0 }}>
              {pairs.length === 0 ? (
                <span className="small muted">Aucune offre ouverte compatible. Prospectez une entreprise du secteur ou publiez une offre.</span>
              ) : pairs.map((p) => (
                <div key={p.offer.id} className="card-sunk row g10 wrap" style={{ padding: 10 }}>
                  <div className="col g2 grow" style={{ minWidth: 200 }}>
                    <span className="small strong">{p.offer.title}</span>
                    <span className="xs muted">
                      <Link href={`/app/entreprises/${p.offer.companyId}`}>{p.offer.companyName}</Link>
                      {p.offer.city ? ` · ${p.offer.city}` : ""}{p.offer.startDate ? ` · dès le ${dateCourte(p.offer.startDate)}` : ""}
                    </span>
                    <span className="row g4 wrap">{p.reasons.map((r) => <span key={r.label} className="badge badge-outline">{r.label}</span>)}</span>
                  </div>
                  <div className="row g8">
                    <div className="row g6" title="Compatibilité">
                      <div className="progress mauve" style={{ width: 56 }}><span style={{ width: `${p.score}%` }} /></div>
                      <span className="xs num strong c-mauve">{p.score}</span>
                    </div>
                    <PlaceDialog candidate={c} offer={p.offer} tutors={tutors} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
