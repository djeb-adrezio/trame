import { COMMUNES_REUNION } from "@trame/core";
import { Badge } from "@trame/ui";
import { Phone } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { fundingLabel, getCentre, getFormationBySlug, kindModes, levelLabel, trackPageView } from "@/lib/public/catalog";
import { CentrePage } from "@/lib/public/chrome";
import { fromYmd, jourMoisAnnee } from "@/lib/public/time";
import { PreRegistrationForm } from "./form";

type Props = { params: Promise<{ slug: string; formation: string }>; searchParams: Promise<{ session?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, formation } = await params;
  const centre = await getCentre(slug);
  const f = centre ? await getFormationBySlug(centre.org.id, formation) : null;
  return { title: f && centre ? `Pré-inscription — ${f.title} · ${centre.org.name}` : "Pré-inscription" };
}

export default async function InscriptionPage({ params, searchParams }: Props) {
  const { slug, formation } = await params;
  const { session } = await searchParams;
  const centre = await getCentre(slug);
  if (!centre || centre.tenant.status === "suspendu") notFound();
  const f = await getFormationBySlug(centre.org.id, formation);
  if (!f) notFound();
  trackPageView(centre.org.id, `/c/${slug}/${formation}/inscription`, await headers());

  const sessions = f.sessions.map((s) => ({ id: s.id, label: `${jourMoisAnnee(fromYmd(s.startDate))} — ${s.city ?? centre.tenant.city ?? "La Réunion"}${s.placesLeft === 0 ? " (liste d'attente)" : ""}` }));
  const selected = sessions.find((s) => s.id === session)?.id ?? sessions[0]?.id ?? "";
  const fundKeys = Array.from(new Set(f.fundings.map((x) => (x === "apprentissage" ? "opco" : x))));
  const funds = fundKeys.map((k) => ({ key: k, label: k === "opco" ? (f.kind === "continue" ? "OPCO (employeur)" : "Apprentissage (OPCO)") : fundingLabel(k) }));
  const next = f.sessions.find((s) => s.id === selected) ?? f.next;

  return (
    <CentrePage centre={centre} active="catalogue" cta={{ href: `/c/${slug}/${f.slug}`, label: "Revoir la fiche" }}>
      <div style={{ maxWidth: 1180, width: "100%", margin: "0 auto", padding: "28px 24px 56px", display: "flex", flexDirection: "column", gap: 22 }}>
        <PreRegistrationForm
          slug={slug}
          formation={{ id: f.id, slug: f.slug, title: f.title, kind: f.kind }}
          sessions={sessions}
          defaultSession={selected}
          funds={funds}
          communes={COMMUNES_REUNION.map((c) => c.name)}
          aside={(
            <aside style={{ flex: "1 1 300px", maxWidth: 380, display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="card">
                <span className="eyebrow">Formation choisie</span>
                <div className="col g4">
                  <span className="strong">{f.title}</span>
                  <span className="small muted">{[next ? `Rentrée ${jourMoisAnnee(fromYmd(next.startDate))}` : null, next?.city ?? f.cities[0], kindModes(f.kind).join(" ou ")].filter(Boolean).join(" · ")}</span>
                </div>
                <div className="row g6 wrap">
                  {levelLabel(f.level) ? <Badge tone="ink">{levelLabel(f.level)}</Badge> : null}
                  {f.fundings.filter((x) => x !== "apprentissage").slice(0, 3).map((x) => <Badge key={x} tone="roi">{fundingLabel(x)}</Badge>)}
                </div>
                <Link className="small" href={`/c/${slug}/${f.slug}`}>Revoir la fiche formation</Link>
              </div>
              <div className="card">
                <span className="eyebrow">Et ensuite ?</span>
                <ol className="col g10" style={{ margin: 0, paddingLeft: 18 }}>
                  <li className="small">Vous recevez un e-mail de confirmation et l'accès à votre espace candidat.</li>
                  <li className="small">Vous déposez vos pièces justificatives depuis votre espace.</li>
                  <li className="small">L'équipe d'admission vous propose un entretien de motivation.</li>
                </ol>
              </div>
              {centre.tenant.phone ? (
                <div className="card card-tight row g12" style={{ flexDirection: "row", alignItems: "center" }}>
                  <span className="ic-box ic-soft"><Phone className="i" aria-hidden="true" /></span>
                  <span className="small muted">Besoin d'aide ? Appelez l'accueil au <a href={`tel:${centre.tenant.phone.replace(/\s/g, "")}`}>{centre.tenant.phone}</a>, du lundi au vendredi.</span>
                </div>
              ) : null}
            </aside>
          )}
        />
      </div>
    </CentrePage>
  );
}
