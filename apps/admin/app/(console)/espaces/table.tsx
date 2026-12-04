"use client";
import { Badge, Button, cn } from "@trame/ui";
import { ChevronRight, LogIn } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ActionLinkButton, Modal } from "@/components/ui";
import { useToast } from "@/components/toast";
import { actionGroupee, seConnecterEnTantQue } from "./actions";

export type SpaceRow = {
  id: string; name: string; slug: string; initials: string; type: string; city: string; plan: string; hosting: string; hostingDedicated: boolean;
  learners: number; quota: number | null; users: number; mrr: string; status: string; statusLabel: string; statusTone: "emeraude" | "roi" | "rouge" | "mauve" | "outline" | "neutral";
  inTrial: boolean; suspended: boolean;
};

export function SpacesTable({ rows, canWrite, canImpersonate }: { rows: SpaceRow[]; canWrite: boolean; canImpersonate: boolean }) {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [planOpen, setPlanOpen] = useState(false);
  const [plan, setPlan] = useState("pro");
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  const all = rows.length > 0 && rows.every((r) => sel.has(r.id));
  const toggle = (id: string) => setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const chosen = rows.filter((r) => sel.has(r.id));
  const run = (kind: "prolonger" | "suspendre" | "reactiver" | "offre", value?: string) => start(async () => {
    const r = await actionGroupee([...sel], kind, value);
    toast.result(r);
    if (r.ok) { setSel(new Set()); setPlanOpen(false); router.refresh(); }
  });

  return (
    <>
      {canWrite && sel.size > 0 ? (
        <div className="alert alert-ink" style={{ alignItems: "center", flexWrap: "wrap" }} role="region" aria-label="Actions groupées">
          <span className="small strong">{sel.size} espace{sel.size > 1 ? "s" : ""} sélectionné{sel.size > 1 ? "s" : ""}</span>
          <div className="grow" />
          <Link className="btn btn-sm" href="/communication">Envoyer une annonce</Link>
          <Button size="sm" onClick={() => setPlanOpen(true)} disabled={pending}>Changer de plan</Button>
          <Button size="sm" onClick={() => run("prolonger", "7")} loading={pending} disabled={!chosen.some((r) => r.inTrial)} title="Ajoute 7 jours aux espaces en essai">Prolonger l’essai de 7 j</Button>
          {chosen.some((r) => r.suspended)
            ? <Button size="sm" onClick={() => run("reactiver")} disabled={pending}>Réactiver</Button>
            : <Button size="sm" variant="danger-ghost" onClick={() => run("suspendre")} disabled={pending}>Suspendre</Button>}
          <Button size="sm" variant="ghost" onClick={() => setSel(new Set())}>Désélectionner</Button>
        </div>
      ) : null}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              {canWrite ? <th style={{ width: 36 }}><input type="checkbox" aria-label="Tout sélectionner" checked={all} onChange={() => setSel(all ? new Set() : new Set(rows.map((r) => r.id)))} /></th> : null}
              <th>Espace</th><th>Type</th><th>Commune</th><th>Plan</th><th>Hébergement</th><th>Apprenants</th><th className="r">Util.</th><th className="r">Revenu / mois</th><th>Statut</th><th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr><td colSpan={canWrite ? 11 : 10} className="muted small" style={{ padding: 28, textAlign: "center" }}>Aucun espace ne correspond à ces filtres.</td></tr>
            ) : rows.map((t) => {
              const ratio = t.quota ? t.learners / t.quota : 0.35;
              return (
                <tr key={t.id} className={cn(sel.has(t.id) && "sel")}>
                  {canWrite ? <td><input type="checkbox" aria-label={`Sélectionner ${t.name}`} checked={sel.has(t.id)} onChange={() => toggle(t.id)} /></td> : null}
                  <td>
                    <Link href={`/espaces/${t.id}`} className="row g10 row-link">
                      <span className="avatar avatar-sq" aria-hidden="true">{t.initials}</span>
                      <span className="col" style={{ minWidth: 0 }}><span className="strong">{t.name}</span><span className="xs faint mono">{t.slug}.trame.re</span></span>
                    </Link>
                  </td>
                  <td>{t.type}</td>
                  <td className="muted">{t.city}</td>
                  <td>{t.plan}</td>
                  <td>{t.hostingDedicated ? <Badge tone="roi">{t.hosting}</Badge> : <Badge>{t.hosting}</Badge>}</td>
                  <td style={{ minWidth: 150 }}>
                    <div className="col g4">
                      <span className="xs num">{t.quota ? `${t.learners.toLocaleString("fr-FR")} / ${t.quota.toLocaleString("fr-FR")}` : `${t.learners.toLocaleString("fr-FR")} · illimité`}</span>
                      <div className={cn("progress", ratio >= 0.9 && "rouge")} role="img" aria-label={t.quota ? `${Math.round(ratio * 100)} % du quota` : "Sans quota"}><span style={{ width: `${Math.round(Math.min(1, ratio) * 100)}%` }} /></div>
                    </div>
                  </td>
                  <td className="r num">{t.users}</td>
                  <td className="r num strong">{t.mrr}</td>
                  <td><Badge tone={t.statusTone} dot>{t.statusLabel}</Badge></td>
                  <td className="r">
                    <div className="row g4" style={{ justifyContent: "flex-end" }}>
                      {canImpersonate && !t.suspended ? (
                        <span title="Se connecter en tant que propriétaire de l’espace">
                          <ActionLinkButton action={seConnecterEnTantQue.bind(null, t.id)} variant="ghost" size="sm" className="btn-icon"><LogIn className="i i-sm" aria-hidden="true" /><span className="sr-only">Se connecter en tant que propriétaire de {t.name}</span></ActionLinkButton>
                        </span>
                      ) : null}
                      <Link className="btn btn-sm btn-ghost btn-icon" href={`/espaces/${t.id}`} aria-label={`Ouvrir la fiche de ${t.name}`}><ChevronRight className="i i-sm" /></Link>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <Modal open={planOpen} onClose={() => !pending && setPlanOpen(false)} title="Changer de plan" description={`${sel.size} espace${sel.size > 1 ? "s" : ""} : les quotas et modules suivent la nouvelle offre. L’offre Réseau se négocie depuis chaque fiche.`}
        footer={<><Button onClick={() => setPlanOpen(false)} disabled={pending}>Annuler</Button><Button variant="primary" loading={pending} onClick={() => run("offre", plan)}>Appliquer</Button></>}>
        <div className="col g8" role="radiogroup" aria-label="Nouvelle offre">
          {[["essai", "Essai", "14 jours, sans facturation"], ["essentiel", "Essentiel", "149 € / mois HT · 150 apprenants · 10 sièges"], ["pro", "Pro", "349 € / mois HT · 600 apprenants · 40 sièges"]].map(([v, l, h]) => (
            <label key={v} className="card card-tight row g10" style={{ cursor: "pointer", flexDirection: "row", alignItems: "center", borderColor: plan === v ? "var(--ink)" : undefined }}>
              <input type="radio" name="bulk-plan" value={v} checked={plan === v} onChange={() => setPlan(v!)} />
              <span className="col"><span className="small strong">{l}</span><span className="xs muted">{h}</span></span>
            </label>
          ))}
        </div>
      </Modal>
    </>
  );
}
