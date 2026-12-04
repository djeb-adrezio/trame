import { PLANS, STAFF_ROLES, TENANT_STATUSES, dateCourte, euros, nombre, type Plan } from "@trame/core";
import { aiUsage, and, count, db, desc, eq, gte, inArray, learner, licence, member, platformInvoice } from "@trame/db";
import { Empty, Progress } from "@trame/ui";
import { CreditCard, ShieldCheck, Zap } from "lucide-react";
import type { OrgContext } from "@/lib/app/ctx";

const TEAM_ROLES = [...STAFF_ROLES, "formateur"] as string[];
const INV: Record<string, { cls: string; label: string }> = {
  payee: { cls: "badge badge-emeraude", label: "Payée" },
  en_attente: { cls: "badge badge-roi", label: "En attente" },
  impayee: { cls: "badge badge-rouge", label: "Impayée" },
  avoir: { cls: "badge badge-outline", label: "Avoir" },
};
const FEATURE_LABEL: Record<string, string> = {
  "dashboard.briefing": "Briefing du tableau de bord",
  "candidature.resume": "Résumés de candidatures",
  "contrat.cerfa": "Pré-remplissage CERFA",
  "bulletin.appreciation": "Appréciations de bulletins",
  "qualiopi.preuves": "Preuves Qualiopi",
  "message.redaction": "Rédaction de messages",
  "campagne.redaction": "Rédaction de campagnes",
  "catalogue.verification": "Vérification des fiches formation",
  "boost.chat": "Conversations avec Boost",
};

function Meter({ label, used, quota, foot }: { label: string; used: number; quota: number; foot?: string }) {
  const ratio = quota > 0 ? used / quota : 0;
  return (
    <div className="col g6">
      <div className="row between small"><span className="muted">{label}</span><span className="strong num">{nombre(used)}{quota > 0 ? ` / ${nombre(quota)}` : " (illimité)"}</span></div>
      {quota > 0 ? <Progress value={ratio * 100} tone={ratio >= 1 ? "rouge" : ratio >= 0.85 ? "mauve" : undefined} /> : null}
      {foot ? <span className="xs faint">{foot}</span> : null}
    </div>
  );
}

export async function Abonnement({ ctx }: { ctx: OrgContext }) {
  const t = ctx.tenant;
  const org = ctx.org.id;
  const plan = PLANS[t.plan as Plan];
  // Début du mois courant à l'heure de La Réunion (UTC+4).
  const local = new Date(Date.now() + 4 * 3600_000);
  const monthStart = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), 1) - 4 * 3600_000);
  const monthWhere = and(eq(aiUsage.organizationId, org), gte(aiUsage.createdAt, monthStart));
  const [[learners], [seats], [boost], features, invoices, licences] = await Promise.all([
    db.select({ n: count() }).from(learner).where(eq(learner.organizationId, org)),
    db.select({ n: count() }).from(member).where(and(eq(member.organizationId, org), inArray(member.role, TEAM_ROLES))),
    db.select({ n: count() }).from(aiUsage).where(monthWhere),
    db.select({ feature: aiUsage.feature, n: count() }).from(aiUsage).where(monthWhere).groupBy(aiUsage.feature).orderBy(desc(count())).limit(8),
    db.select().from(platformInvoice).where(eq(platformInvoice.organizationId, org)).orderBy(desc(platformInvoice.dueAt)).limit(12),
    db.select().from(licence).where(eq(licence.organizationId, org)),
  ]);
  const used = boost?.n ?? 0;
  const trialDays = t.status === "essai" && t.trialEndsAt ? Math.ceil((new Date(t.trialEndsAt).getTime() - Date.now()) / 86_400_000) : null;
  const price = plan && plan.priceCents ? `${euros(plan.priceCents)} HT / mois` : t.plan === "reseau" ? "Sur devis" : "Gratuit pendant l'essai";

  return (
    <>
      <div className="grid cols-auto-l">
        <section className="card">
          <div className="card-h"><h2 className="h3">Offre</h2><span className="badge badge-ink">{plan?.label ?? t.plan}</span></div>
          <div className="col g6 small">
            <div className="row between"><span className="muted">Statut</span><span className="strong">{TENANT_STATUSES[t.status as keyof typeof TENANT_STATUSES] ?? t.status}</span></div>
            <div className="row between"><span className="muted">Tarif</span><span className="strong">{price}</span></div>
            {trialDays !== null ? (
              <div className="row between"><span className="muted">Fin de l'essai</span><span className={trialDays <= 3 ? "strong c-rouge" : "strong"}>{dateCourte(t.trialEndsAt)} ({trialDays > 0 ? `${trialDays} j restants` : "terminé"})</span></div>
            ) : null}
            <div className="row between"><span className="muted">Hébergement</span><span className="strong">{t.hosting === "dedie" ? "Base dédiée" : "Mutualisé"}</span></div>
            <div className="row between"><span className="muted">Postes desktop inclus</span><span className="strong">{plan ? nombre(plan.desktop) : "—"}</span></div>
          </div>
          {t.status === "essai" || t.status === "impaye" ? (
            <div className={t.status === "impaye" ? "alert alert-rouge" : "alert alert-roi"}>
              <CreditCard className="i" />
              <span className="small grow">
                {t.status === "impaye"
                  ? "Une facture de votre abonnement est impayée. Contactez l'équipe trame pour régulariser et éviter la suspension de l'espace."
                  : "Pour passer à une offre payante avant la fin de l'essai, contactez l'équipe trame (paiement par carte ou prélèvement SEPA)."}
              </span>
            </div>
          ) : null}
        </section>
        <section className="card">
          <div className="card-h"><h2 className="h3">Quotas et usage</h2><span className="xs faint">Mois en cours</span></div>
          <Meter label="Apprenants" used={learners?.n ?? 0} quota={t.quotaLearners} />
          <Meter label="Sièges de l'équipe" used={seats?.n ?? 0} quota={t.quotaSeats} foot="Membres de l'équipe et formateurs." />
          <Meter label="Requêtes Boost ce mois-ci" used={used} quota={t.boostQuota} foot="Chaque appel à Boost (briefing, résumé, rédaction…) compte pour une requête." />
        </section>
      </div>

      <section className="card">
        <div className="card-h">
          <div className="row g8"><span className="boost-mark"><Zap className="i" /></span><h2 className="h3">Usage de Boost ce mois-ci</h2></div>
          <span className="badge badge-mauve">{nombre(used)} requête{used > 1 ? "s" : ""}</span>
        </div>
        {features.length === 0 ? (
          <p className="small muted">Boost n'a pas encore été sollicité ce mois-ci.</p>
        ) : (
          <div className="col g8">
            {features.map((f) => (
              <div key={f.feature} className="row g10">
                <span className="xs muted" style={{ width: 220 }}>{FEATURE_LABEL[f.feature] ?? f.feature}</span>
                <span className="progress mauve"><span style={{ width: `${Math.max(4, Math.round((f.n / (used || 1)) * 100))}%` }} /></span>
                <span className="xs num strong" style={{ width: 40, textAlign: "right" }}>{f.n}</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card card-flush">
        <div className="row between" style={{ padding: 16, borderBottom: "1px solid var(--line)" }}>
          <span className="h3">Factures trame</span><span className="xs faint">Abonnement de l'espace</span>
        </div>
        {invoices.length === 0 ? (
          <Empty icon={CreditCard} title="Aucune facture">Les factures de votre abonnement apparaîtront ici.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Numéro</th><th>Libellé</th><th>Échéance</th><th className="r">Montant</th><th>Statut</th></tr></thead>
              <tbody>
                {invoices.map((i) => (
                  <tr key={i.id}>
                    <td className="mono">{i.number}</td>
                    <td>{i.label}</td>
                    <td className="muted">{dateCourte(i.dueAt)}</td>
                    <td className="r num strong">{euros(i.amountCents, { decimals: true })}</td>
                    <td><span className={INV[i.status]?.cls ?? "badge"}>{INV[i.status]?.label ?? i.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {licences.length ? (
        <section className="card">
          <div className="card-h"><h2 className="h3">Licences de l'application desktop</h2><ShieldCheck className="i faint" /></div>
          {licences.map((l) => (
            <div key={l.id} className="row between small wrap g8">
              <span className="mono">{l.key.slice(0, 8)}••••{l.key.slice(-4)}</span>
              <span className="muted">{nombre(l.seats)} sièges · {nombre(l.maxActivations)} postes · expire le {dateCourte(l.expiresAt)}</span>
              <span className={l.status === "active" ? "badge badge-emeraude" : "badge badge-outline"}>{l.status === "active" ? "Active" : l.status}</span>
            </div>
          ))}
        </section>
      ) : null}
    </>
  );
}
