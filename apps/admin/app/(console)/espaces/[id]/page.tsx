import { FIL_STEPS, MODULES, PLANS, STAFF_ROLES, dateCourte, dateHeure, dateLongue, depuis, euros, nombre, type ModuleKey } from "@trame/core";
import {
  aiUsage, and, auditLog, contract, count, db, desc, document, eq, gte, inArray, invitation, learner, licence, member, organization, platformInvoice,
  sql, site, supportTicket, tenant, user,
} from "@trame/db";
import { Badge, buttonClass, cn } from "@trame/ui";
import { AlertTriangle, Check, Download, Globe, MapPin, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Gauge, Sparkline } from "@/components/charts";
import { KV, Pagination, SectionTitle, TenantStatus, pageParam, str } from "@/components/page";
import { ActionButton, ActionForm, ActionLinkButton, ActionSwitch, ConfirmButton, FormModal, SubmitButton } from "@/components/ui";
import { HOSTING_LABEL, INVOICE_LABEL, INVOICE_TONE, LICENCE_LABEL, LICENCE_TONE, METHOD_LABEL, PRIORITY_LABEL, ROLE_LABEL, TICKET_STATUS, TICKET_TONE, TYPE_LABEL, TYPE_SHORT, planLabel } from "@/lib/labels";
import { actionLabel, looksLikeId } from "@/lib/metrics";
import { can, requireConsole } from "@/lib/session";
import { BOOST_PLUS_FACTOR, OPTION_KEYS, daysUntil, includedIn, initials } from "@/lib/tenants";
import { creerFacture, marquerPayee, relancerFacture } from "../../revenus/actions";
import {
  basculerModule, changerOffre, enregistrerNote, lectureSeule, modifierIdentite, modifierQuotas, prolongerEssai, provisionnerNeon, reactiver, renvoyerInvitation,
  seConnecterEnTantQue, suspendre,
} from "../actions";
import { DeleteSpaceButton } from "./client";
import { KpiValue } from "@trame/ui/app-motion";

export const metadata = { title: "Fiche espace" };

const TABS = [
  { key: "apercu", label: "Aperçu" },
  { key: "utilisateurs", label: "Utilisateurs" },
  { key: "modules", label: "Modules" },
  { key: "facturation", label: "Licence & facturation" },
  { key: "donnees", label: "Données & isolation" },
  { key: "journal", label: "Journal" },
  { key: "notes", label: "Notes internes" },
] as const;
type Tab = (typeof TABS)[number]["key"];
const TEAM = [...STAFF_ROLES, "formateur"];
const PAGE = 25;

/** Début du mois courant à La Réunion (UTC+4). */
function monthStartReunion() {
  const now = new Date(Date.now() + 4 * 3_600_000);
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) - 4 * 3_600_000);
}
const maskSiret = (s: string | null) => {
  if (!s) return null;
  const d = s.replace(/\s/g, "");
  return d.length === 14 ? `${d.slice(0, 3)} ••• ••• ${d.slice(9)}` : s;
};
const moisAnnee = (d: Date) => d.toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "Indian/Reunion" });

export default async function EspacePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireConsole();
  const { id } = await params;
  const sp = await searchParams;
  const tab: Tab = (TABS.find((t) => t.key === str(sp.onglet))?.key ?? "apercu") as Tab;
  const page = pageParam(sp.page);
  if (!/^[\w-]{8,80}$/.test(id)) notFound();

  const [row] = await db.select({ t: tenant, o: organization }).from(tenant).innerJoin(organization, eq(organization.id, tenant.id)).where(eq(tenant.id, id)).limit(1);
  if (!row) notFound();
  const { t, o } = row;
  const write = can(ctx.role, "write");
  const monthStart = monthStartReunion();
  const d30 = new Date(Date.now() - 30 * 86_400_000);

  const [[learners], [seats], [boostMonth], boostDaily, sites, [owner], lics, [docs], [members], [ticketsMonth], [lastSeen], [awaitingOpco], fil, [alerts]] = await Promise.all([
    db.select({ n: count() }).from(learner).where(eq(learner.organizationId, id)),
    db.select({ n: count() }).from(member).where(and(eq(member.organizationId, id), inArray(member.role, TEAM))),
    db.select({ n: count() }).from(aiUsage).where(and(eq(aiUsage.organizationId, id), gte(aiUsage.createdAt, monthStart))),
    db.select({ day: sql<string>`to_char(${aiUsage.createdAt} at time zone 'Indian/Reunion', 'YYYY-MM-DD')`, n: count() }).from(aiUsage)
      .where(and(eq(aiUsage.organizationId, id), gte(aiUsage.createdAt, d30))).groupBy(sql`1`),
    db.select().from(site).where(eq(site.organizationId, id)).orderBy(desc(site.isHeadquarters), site.name),
    db.select({ id: user.id, name: user.name, email: user.email, phone: user.phone, verified: user.emailVerified }).from(member).innerJoin(user, eq(user.id, member.userId))
      .where(and(eq(member.organizationId, id), eq(member.role, "owner"))).limit(1),
    db.select({ l: licence, act: sql<number>`(select count(*) from licence_activation la where la.licence_id = "licence"."id" and la.revoked_at is null)`.mapWith(Number) })
      .from(licence).where(eq(licence.organizationId, id)).orderBy(desc(licence.createdAt)),
    db.select({ n: count() }).from(document).where(eq(document.organizationId, id)),
    db.select({ n: count() }).from(member).where(eq(member.organizationId, id)),
    db.select({ n: count() }).from(supportTicket).where(and(eq(supportTicket.organizationId, id), gte(supportTicket.createdAt, monthStart))),
    db.select({ at: sql<Date | null>`max(s.updated_at)` }).from(sql`session s join member m on m.user_id = s.user_id`).where(sql`m.organization_id = ${id} and s.impersonated_by is null`),
    db.select({ n: count() }).from(contract).where(and(eq(contract.organizationId, id), eq(contract.status, "signe"), sql`${contract.depositedAt} is null`, sql`${contract.updatedAt} < now() - interval '5 days'`)),
    db.select({ step: learner.filStep, n: count() }).from(learner).where(eq(learner.organizationId, id)).groupBy(learner.filStep),
    db.select({ n: count() }).from(learner).where(and(eq(learner.organizationId, id), eq(learner.filAlert, true))),
  ]);

  const modules = new Set<string>(t.modules ?? []);
  const boostPlus = modules.has("boost_plus");
  const trialLeft = t.status === "essai" ? daysUntil(t.trialEndsAt) : null;
  const meta = (() => { try { return JSON.parse(o.metadata ?? "{}") as { facturation?: string; connexion?: { methodes?: string[]; doubleFacteur?: boolean }; creePar?: string }; } catch { return {}; } })();
  const hq = sites.find((s) => s.isHeadquarters) ?? sites[0];
  const quotaLearners = t.plan === "reseau" ? null : t.quotaLearners;
  const learnerPct = quotaLearners ? Math.round((learners!.n / quotaLearners) * 100) : null;
  const seatPct = Math.round((seats!.n / Math.max(1, t.quotaSeats)) * 100);
  const boostPct = Math.round((boostMonth!.n / Math.max(1, t.boostQuota)) * 100);
  const days30 = Array.from({ length: 30 }, (_, i) => new Date(Date.now() + 4 * 3_600_000 - (29 - i) * 86_400_000).toISOString().slice(0, 10));
  const boostSeries = days30.map((d) => boostDaily.find((b) => b.day === d)?.n ?? 0);
  const filTotal = fil.reduce((a, f) => a + f.n, 0);
  const filMax = Math.max(1, ...fil.map((f) => f.n));
  const planText = `${t.status === "essai" && t.plan !== "essai" ? "Essai · " : ""}${planLabel(t.plan)}${boostPlus ? " + Boost+" : ""}`;
  const healthFoot = [
    lastSeen?.at ? `dernière connexion ${depuis(lastSeen.at)}` : "aucune connexion récente",
    `${ticketsMonth!.n} ticket${ticketsMonth!.n > 1 ? "s" : ""} ce mois`,
  ].join(" · ");
  const tabHref = (k: string) => (k === "apercu" ? `/espaces/${id}` : `/espaces/${id}?onglet=${k}`);
  const suspended = t.status === "suspendu" || t.status === "lecture_seule";

  /* ---------- Formulaires partagés ---------- */
  const planForm = (
    <FormModal trigger="Changer de plan" title={`Changer l’offre de ${o.name}`} description="Les quotas, les modules inclus et la licence suivent la nouvelle offre. Les options souscrites sont conservées." action={changerOffre.bind(null, id)} submitLabel="Appliquer l’offre" disabled={!write}>
      <div className="col g8" role="radiogroup" aria-label="Offre">
        {(Object.keys(PLANS) as (keyof typeof PLANS)[]).map((k) => (
          <label key={k} className="card card-tight row g10" style={{ cursor: "pointer", flexDirection: "row", alignItems: "center" }}>
            <input type="radio" name="plan" value={k} defaultChecked={t.plan === k} required />
            <span className="col grow"><span className="small strong">{PLANS[k].label}{t.plan === k ? " (actuelle)" : ""}</span>
              <span className="xs muted">{k === "reseau" ? "Sur devis · multi-sites, quotas étendus" : k === "essai" ? "14 jours, sans facturation" : `${euros(PLANS[k].priceCents)} / mois HT · ${PLANS[k].learners} apprenants · ${PLANS[k].seats} sièges`}</span></span>
          </label>
        ))}
      </div>
      <div className="field"><label className="label" htmlFor="mrr-reseau">Montant mensuel négocié (offre Réseau, € HT)</label><input id="mrr-reseau" name="mrr" className="input num" inputMode="decimal" placeholder={t.plan === "reseau" ? String(t.mrrCents / 100) : "ex. 1290"} defaultValue={t.plan === "reseau" ? String(t.mrrCents / 100) : ""} /></div>
      {t.status === "essai" ? <label className="check"><input type="checkbox" name="endTrial" defaultChecked />Mettre fin à l’essai et démarrer la facturation</label> : null}
      <label className="check"><input type="checkbox" name="keepQuotas" />Conserver les quotas actuels (personnalisés)</label>
    </FormModal>
  );
  const trialForm = t.status === "essai" ? (
    <FormModal trigger="Prolonger l’essai" triggerIcon="CalendarPlus" title="Prolonger la période d’essai" description={t.trialEndsAt ? `Fin actuelle : ${dateLongue(t.trialEndsAt)}.` : undefined} action={prolongerEssai.bind(null, id)} submitLabel="Prolonger" disabled={!write}>
      <div className="field"><label className="label" htmlFor="trial-days">Durée supplémentaire</label>
        <select id="trial-days" name="days" className="select" defaultValue="7"><option value="7">7 jours</option><option value="14">14 jours</option><option value="30">30 jours</option></select></div>
    </FormModal>
  ) : null;
  const suspendForm = suspended ? (
    <ConfirmButton action={reactiver.bind(null, id)} icon="Play" title={`Réactiver ${o.name} ?`} body="L’espace retrouve son statut normal (actif, essai ou impayé selon ses factures et son essai)." confirmLabel="Réactiver" disabled={!write}>Réactiver</ConfirmButton>
  ) : (
    <FormModal trigger="Suspendre" triggerVariant="danger-ghost" triggerIcon="Pause" title={`Suspendre ${o.name} ?`} description="Plus aucun utilisateur ne pourra se connecter, le catalogue public et l’application desktop seront bloqués. Les données sont conservées." action={suspendre.bind(null, id)} submitLabel="Suspendre l’espace" submitVariant="danger" disabled={!write}>
      <div className="field"><label className="label" htmlFor="suspend-reason">Motif (journal interne)</label><textarea id="suspend-reason" name="reason" className="textarea" rows={3} placeholder="ex. impayé depuis 60 jours, demande du client…" /></div>
    </FormModal>
  );

  return (
    <>
      <div className="card" style={{ padding: 24, gap: 18 }}>
        <div className="row g16 wrap" style={{ alignItems: "flex-start" }}>
          <span className="avatar avatar-xl avatar-sq" aria-hidden="true" style={t.brandColor ? { background: t.brandColor, color: "#fff" } : undefined}>{initials(o.name)}</span>
          <div className="col g8 grow" style={{ minWidth: 260 }}>
            <div className="row g10 wrap">
              <h1 className="h1">{o.name}</h1>
              <TenantStatus status={t.status} suffix={trialLeft !== null ? (trialLeft >= 0 ? `J-${trialLeft}` : "échu") : undefined} />
              <Badge>{TYPE_SHORT[t.type] ?? t.type}</Badge>
              <Badge tone={boostPlus || t.plan === "reseau" ? "mauve" : "neutral"}>{planText}</Badge>
              <Badge tone={t.hosting === "dedie" ? "roi" : "outline"}>{HOSTING_LABEL[t.hosting] ?? t.hosting}</Badge>
            </div>
            <div className="row g16 wrap small muted">
              <span className="row g6"><Globe className="i i-sm" aria-hidden="true" /><span className="mono">{o.slug}.trame.re</span></span>
              {hq ? <span className="row g6"><MapPin className="i i-sm" aria-hidden="true" />{sites.length} site{sites.length > 1 ? "s" : ""} · {hq.city} (siège)</span> : t.city ? <span className="row g6"><MapPin className="i i-sm" aria-hidden="true" />{t.city}</span> : null}
              {t.siret ? <span>SIRET <span className="mono">{maskSiret(t.siret)}</span></span> : null}
              <span>Client depuis {moisAnnee(o.createdAt)}</span>
            </div>
          </div>
          <div className="row g8 wrap">
            {can(ctx.role, "impersonate") ? <ActionLinkButton action={seConnecterEnTantQue.bind(null, id)} variant="roi" icon="LogIn" disabled={t.status === "suspendu" || !owner}>Se connecter en tant que…</ActionLinkButton> : null}
            {write ? planForm : null}
            {write ? trialForm : null}
            {write ? suspendForm : null}
            <Link className={buttonClass("default", "sm", "btn-icon")} href={`${tabHref("donnees")}#zone-sensible`} aria-label="Plus d’actions"><MoreHorizontal className="i i-sm" /></Link>
          </div>
        </div>
        <nav className="tabs" aria-label="Sections de la fiche">
          {TABS.map((x) => (
            <Link key={x.key} href={tabHref(x.key)} scroll={false} className={cn("tab", tab === x.key && "on")} aria-current={tab === x.key ? "page" : undefined}>
              {x.label}{x.key === "utilisateurs" ? <Badge>{members!.n}</Badge> : null}
            </Link>
          ))}
        </nav>
      </div>

      {t.status === "suspendu" ? <div className="alert alert-rouge" role="status"><AlertTriangle className="i" /><p className="small">Espace <span className="strong">suspendu</span> : ses utilisateurs ne peuvent plus se connecter et son catalogue est masqué.</p></div> : null}
      {t.status === "lecture_seule" ? <div className="alert alert-roi" role="status"><AlertTriangle className="i" /><p className="small">Espace en <span className="strong">lecture seule</span> : consultation possible, aucune modification.</p></div> : null}

      {tab === "apercu" ? (
        <>
          <div className="grid cols-auto-s">
            <div className="card kpi"><span className="kpi-label">Apprenants</span><span className="kpi-value">{nombre(learners!.n)} {quotaLearners ? <span className="muted" style={{ fontSize: 16 }}>/ {nombre(quotaLearners)}</span> : <span className="muted" style={{ fontSize: 14 }}>· illimité</span>}</span>
              {learnerPct !== null ? <div className={cn("progress", learnerPct >= 90 && "rouge")}><span style={{ width: `${Math.min(100, learnerPct)}%` }} /></div> : null}</div>
            <div className="card kpi"><span className="kpi-label">Sièges utilisateurs</span><span className="kpi-value">{seats!.n} <span className="muted" style={{ fontSize: 16 }}>/ {t.quotaSeats}</span></span><div className={cn("progress", seatPct >= 90 && "rouge")}><span style={{ width: `${Math.min(100, seatPct)}%` }} /></div></div>
            <div className="card kpi"><span className="kpi-label">Requêtes Boost ce mois</span><span className="kpi-value"><KpiValue value={nombre(boostMonth!.n)} /></span><div className="progress mauve"><span style={{ width: `${Math.min(100, boostPct)}%` }} /></div><span className="kpi-foot">{boostPct} % du quota {boostPlus ? "Boost+" : "Boost"} ({nombre(t.boostQuota)})</span></div>
            <div className="card kpi"><span className="kpi-label">Documents générés</span><span className="kpi-value"><KpiValue value={nombre(docs!.n)} /></span><Sparkline values={boostSeries} color="mauve" height={28} ariaLabel="Requêtes Boost par jour sur 30 jours" /><span className="kpi-foot">Boost, 30 derniers jours</span></div>
            <div className="card kpi"><span className="kpi-label">Santé du client</span>
              <div className="row g12" style={{ alignItems: "center" }}>{t.healthScore !== null ? <Gauge value={t.healthScore} size={52} label={`Santé ${t.healthScore} sur 100`} /> : <span className="kpi-value muted">—</span>}<span className="kpi-foot" style={{ margin: 0 }}>{healthFoot}</span></div></div>
          </div>

          <div className="split-2-1">
            <div className="col g16">
              <div className="card">
                <SectionTitle title="Le Fil de l’espace" sub={`Où en sont les ${nombre(filTotal)} personnes suivies par ${o.name}`} right={<Badge tone="outline">Vue anonymisée</Badge>} />
                {filTotal ? (
                  <>
                    <div className="row g8" style={{ alignItems: "flex-end", height: 160 }} role="img" aria-label={FIL_STEPS.map((s) => `${s.short} : ${fil.find((f) => f.step === s.key)?.n ?? 0}`).join(", ")}>
                      {FIL_STEPS.map((s) => {
                        const n = fil.find((f) => f.step === s.key)?.n ?? 0;
                        const bg = s.key === "contrat" && awaitingOpco!.n ? "var(--rouge)" : s.key === "formation" ? "var(--mauve)" : "var(--ink)";
                        return (
                          <div key={s.key} className="col g6 grow" style={{ height: "100%", justifyContent: "flex-end", alignItems: "stretch" }}>
                            <span className="xs num strong" style={{ textAlign: "center" }}>{n}</span>
                            <div style={{ height: `${Math.max(4, Math.round((n / filMax) * 100))}%`, background: n ? bg : "var(--bg-4)", borderRadius: 6 }} />
                          </div>
                        );
                      })}
                    </div>
                    <div className="row g8" aria-hidden="true">{FIL_STEPS.map((s) => <span key={s.key} className="grow xs faint" style={{ textAlign: "center" }}>{s.short}</span>)}</div>
                  </>
                ) : <p className="small muted">Aucune personne suivie pour l’instant.</p>}
                {awaitingOpco!.n ? <div className="alert alert-rouge"><AlertTriangle className="i" /><p className="small"><span className="strong">{awaitingOpco!.n} contrat{awaitingOpco!.n > 1 ? "s" : ""}</span> signé{awaitingOpco!.n > 1 ? "s" : ""} attend{awaitingOpco!.n > 1 ? "ent" : ""} leur dépôt OPCO depuis plus de 5 jours. Un e-mail d’accompagnement peut être proposé à l’espace.</p></div> : null}
                {alerts!.n ? <p className="xs muted">{alerts!.n} personne{alerts!.n > 1 ? "s" : ""} en alerte sur Le Fil (décrochage, absence, pièce manquante).</p> : null}
              </div>
              <ModulesCard id={id} plan={t.plan} modules={modules} write={write} />
            </div>

            <div className="col g16">
              <IsolationCard t={t} id={id} write={write} />
              <div className="card">
                <SectionTitle title="Contacts" />
                <div className="list">
                  {owner ? <Contact name={owner.name} role="Propriétaire · administrateur de l’espace" sub={owner.email} /> : <p className="small muted">Aucun propriétaire.</p>}
                  {t.referents?.qualite ? <Contact name={t.referents.qualite} role="Référent qualité Qualiopi" /> : null}
                  {t.referents?.handicap ? <Contact name={t.referents.handicap} role="Référent handicap" /> : null}
                  {t.email && t.email !== owner?.email ? <Contact name={t.email} role="Contact facturation" /> : null}
                </div>
              </div>
              <LicenceCard lics={lics} id={id} />
              <div className="card">
                <SectionTitle title="Note interne" right={<Link className="small link" href={tabHref("notes")}>Modifier</Link>} />
                <p className="small" style={{ whiteSpace: "pre-wrap", color: t.internalNote ? "var(--text-2)" : "var(--text-3)" }}>{t.internalNote || "Aucune note pour cet espace."}</p>
              </div>
            </div>
          </div>
        </>
      ) : null}

      {tab === "utilisateurs" ? <UsersTab id={id} page={page} sp={sp} write={write} ownerVerified={!!owner?.verified} /> : null}

      {tab === "modules" ? (
        <div className="split-2-1">
          <ModulesCard id={id} plan={t.plan} modules={modules} write={write} />
          <div className="card">
            <SectionTitle title="Quotas" sub="Par défaut, ceux de l’offre ; ajustables au cas par cas." />
            <ActionForm action={modifierQuotas.bind(null, id)} className="col g12" reset={false}>
              <div className="field"><label className="label" htmlFor="q-l">Apprenants</label><input id="q-l" name="quotaLearners" type="number" min={1} className="input num" defaultValue={t.quotaLearners} disabled={!write} /></div>
              <div className="field"><label className="label" htmlFor="q-s">Sièges utilisateurs</label><input id="q-s" name="quotaSeats" type="number" min={1} className="input num" defaultValue={t.quotaSeats} disabled={!write} /></div>
              <div className="field"><label className="label" htmlFor="q-b">Requêtes Boost par mois</label><input id="q-b" name="boostQuota" type="number" min={0} className="input num" defaultValue={t.boostQuota} disabled={!write} />
                <span className="xs faint">Boost+ multiplie le quota de l’offre par {String(BOOST_PLUS_FACTOR).replace(".", ",")}.</span></div>
              {write ? <SubmitButton>Enregistrer les quotas</SubmitButton> : null}
            </ActionForm>
          </div>
        </div>
      ) : null}

      {tab === "facturation" ? <BillingTab id={id} t={t} lics={lics} cycle={meta.facturation} write={write} planForm={write ? planForm : null} /> : null}

      {tab === "donnees" ? (
        <div className="split-2-1">
          <div className="col g16">
            <div className="card">
              <SectionTitle title="Identité de l’espace" sub="Informations légales et contact." />
              <ActionForm action={modifierIdentite.bind(null, id)} className="col g12" reset={false}>
                <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(220px, 100%), 1fr))" }}>
                  <div className="field"><label className="label" htmlFor="i-name">Raison sociale</label><input id="i-name" name="name" className="input" defaultValue={o.name} required disabled={!write} /></div>
                  <div className="field"><label className="label" htmlFor="i-type">Type</label><select id="i-type" name="type" className="select" defaultValue={t.type} disabled={!write}>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                  <div className="field"><label className="label" htmlFor="i-city">Commune du siège</label><input id="i-city" name="city" className="input" defaultValue={t.city ?? ""} disabled={!write} /></div>
                  <div className="field"><label className="label" htmlFor="i-siret">SIRET</label><input id="i-siret" name="siret" className="input mono" defaultValue={t.siret ?? ""} disabled={!write} /></div>
                  <div className="field"><label className="label" htmlFor="i-nda">N° de déclaration d’activité</label><input id="i-nda" name="nda" className="input mono" defaultValue={t.nda ?? ""} disabled={!write} /></div>
                  <div className="field"><label className="label" htmlFor="i-uai">UAI</label><input id="i-uai" name="uai" className="input mono" defaultValue={t.uai ?? ""} disabled={!write} /></div>
                  <div className="field"><label className="label" htmlFor="i-email">E-mail de contact</label><input id="i-email" name="email" type="email" className="input" defaultValue={t.email ?? ""} disabled={!write} /></div>
                  <div className="field"><label className="label" htmlFor="i-phone">Téléphone</label><input id="i-phone" name="phone" className="input" defaultValue={t.phone ?? ""} disabled={!write} /></div>
                  <div className="field"><label className="label" htmlFor="i-dom">Domaine personnalisé</label><input id="i-dom" name="customDomain" className="input mono" defaultValue={t.customDomain ?? ""} placeholder="formations.exemple.re" disabled={!write} /></div>
                  <div className="field"><label className="label" htmlFor="i-q">Échéance Qualiopi</label><input id="i-q" name="qualiopiExpiresAt" type="date" className="input" defaultValue={t.qualiopiExpiresAt ?? ""} disabled={!write} /></div>
                </div>
                {write ? <div><SubmitButton>Enregistrer la fiche</SubmitButton></div> : null}
              </ActionForm>
            </div>
            <div className="card">
              <SectionTitle title="Sites de formation" sub={`${sites.length} site${sites.length > 1 ? "s" : ""}`} />
              <div className="list">
                {sites.length ? sites.map((s) => <div key={s.id} className="list-item"><span className="grow small strong">{s.name}</span><span className="small muted">{s.city}</span>{s.isHeadquarters ? <Badge>Siège</Badge> : null}</div>) : <p className="small muted">Aucun site déclaré.</p>}
              </div>
            </div>
          </div>
          <div className="col g16">
            <IsolationCard t={t} id={id} write={write} />
            <div className="card" id="zone-sensible">
              <SectionTitle title="Zone sensible" sub="Chaque action est inscrite au journal d’audit." />
              <div className="col g8">
                {ctx.role === "superadmin" ? <a className={buttonClass("default", "sm", "btn-block")} href={`/api/espaces/${id}/export`}><Download className="i i-sm" />Exporter toutes les données (JSON)</a> : null}
                {write && owner ? <ActionButton action={renvoyerInvitation.bind(null, id)} icon="Mail" className="btn-block">Renvoyer l’invitation au propriétaire</ActionButton> : null}
                {write && t.status !== "lecture_seule" && t.status !== "suspendu" ? (
                  <ConfirmButton action={lectureSeule.bind(null, id)} icon="Lock" className="btn-block" title={`Passer ${o.name} en lecture seule ?`} body="Les utilisateurs pourront consulter leurs données et les exporter, mais plus rien modifier. Utile en fin de contrat ou en cas d’impayé prolongé." confirmLabel="Passer en lecture seule">Passer en lecture seule</ConfirmButton>
                ) : null}
                {write ? <div className="row g8 wrap">{suspendForm}{trialForm}</div> : null}
                {ctx.role === "superadmin" ? <DeleteSpaceButton id={id} slug={o.slug} name={o.name} /> : null}
                {!write ? <p className="small muted">Votre rôle (support) est en lecture seule sur les espaces.</p> : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {tab === "journal" ? <JournalTab id={id} page={page} sp={sp} /> : null}

      {tab === "notes" ? (
        <div className="split-2-1">
          <div className="card">
            <SectionTitle title="Notes internes" sub="Visibles uniquement par l’équipe trame, jamais par l’espace." />
            <ActionForm action={enregistrerNote.bind(null, id)} className="col g12" reset={false}>
              <label className="sr-only" htmlFor="note">Note interne</label>
              <textarea id="note" name="note" className="textarea" rows={10} defaultValue={t.internalNote ?? ""} placeholder="Contexte commercial, engagements, points d’attention…" disabled={!write} maxLength={4000} />
              {write ? <div><SubmitButton>Enregistrer la note</SubmitButton></div> : null}
            </ActionForm>
          </div>
          <TicketsCard id={id} />
        </div>
      ) : null}
    </>
  );
}

/* =====================================================================
 * Blocs
 * ===================================================================== */

function Contact({ name, role, sub }: { name: string; role: string; sub?: string }) {
  return (
    <div className="list-item">
      <span className="avatar" aria-hidden="true">{initials(name)}</span>
      <div className="col grow" style={{ minWidth: 0 }}><span className="small strong" style={{ overflowWrap: "anywhere" }}>{name}</span><span className="xs muted">{role}{sub ? ` · ${sub}` : ""}</span></div>
    </div>
  );
}

function ModulesCard({ id, plan, modules, write }: { id: string; plan: string; modules: Set<string>; write: boolean }) {
  return (
    <div className="card">
      <SectionTitle title="Modules activés" sub={`Inclus dans ${planLabel(plan)} · options en mauve`} />
      <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(230px, 100%), 1fr))", gap: 8 }}>
        {(Object.keys(MODULES) as ModuleKey[]).map((k) => {
          const on = modules.has(k);
          const option = (OPTION_KEYS as string[]).includes(k) || !includedIn(plan, k);
          const tag = includedIn(plan, k) ? "Inclus" : on ? "Option" : "Non souscrit";
          return (
            <div key={k} className="card-sunk row g10" style={{ padding: "10px 12px" }}>
              <span className="grow small">{MODULES[k]}</span>
              <Badge tone={tag === "Option" ? "mauve" : "neutral"}>{tag}</Badge>
              <ActionSwitch on={on} action={basculerModule.bind(null, id, k)} label={`${on ? "Désactiver" : "Activer"} ${MODULES[k]}`} tone={option ? "mauve" : undefined} disabled={!write} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function IsolationCard({ t, id, write }: { t: typeof tenant.$inferSelect; id: string; write: boolean }) {
  const dedicated = t.hosting === "dedie";
  return (
    <div className="card">
      <SectionTitle title="Isolation & données" right={<Badge tone="emeraude"><Check className="i i-sm" />Isolé</Badge>} />
      <div className="list">
        <KV k="Hébergement">{dedicated ? "Projet Neon dédié · Francfort (UE)" : "Base mutualisée · UE"}</KV>
        <KV k="Identifiant d’espace"><span className="mono">tn_{id.slice(0, 4)}…{id.slice(-4)}</span></KV>
        {dedicated ? <KV k="Projet Neon"><span className="mono">{t.neonProjectId ?? "non provisionné"}</span></KV> : null}
        <KV k="Isolation des requêtes">Filtre par espace (applicatif)</KV>
        <KV k="Row Level Security">Non activée en base</KV>
        <KV k="Domaine personnalisé"><span className="mono">{t.customDomain ?? "—"}</span></KV>
      </div>
      <div className="col g8">
        {!dedicated && write ? (
          <ConfirmButton action={provisionnerNeon.bind(null, id)} className="btn-block" title="Créer un projet Neon dédié ?" confirmLabel="Lancer"
            body="Un projet Neon séparé (région aws-eu-central-1) est créé pour cet espace. Hors production, la requête est seulement simulée et journalisée. La migration des données se planifie ensuite.">
            Migrer vers un projet Neon dédié
          </ConfirmButton>
        ) : null}
      </div>
    </div>
  );
}

type LicRow = { l: typeof licence.$inferSelect; act: number };
function LicenceCard({ lics, id }: { lics: LicRow[]; id: string }) {
  const main = lics.find((x) => x.l.status === "active") ?? lics[0];
  return (
    <div className="card">
      <SectionTitle title="Licence" right={<Link className="small link" href={`/espaces/${id}?onglet=facturation`}>Gérer</Link>} />
      {main ? (
        <>
          <span className="mono strong" style={{ fontSize: 15 }}>{main.l.key}</span>
          <div className="list">
            <KV k="Statut"><Badge tone={LICENCE_TONE[main.l.status] ?? "outline"}>{LICENCE_LABEL[main.l.status] ?? main.l.status}</Badge></KV>
            <KV k="Activations desktop">{main.act} / {main.l.maxActivations}</KV>
            <KV k="Renouvellement">{main.l.expiresAt ? dateLongue(main.l.expiresAt) : "Sans échéance"}</KV>
          </div>
          {lics.length > 1 ? <span className="xs muted">+ {lics.length - 1} autre{lics.length > 2 ? "s" : ""} licence{lics.length > 2 ? "s" : ""}</span> : null}
        </>
      ) : <p className="small muted">Aucune licence rattachée. <Link className="link" href="/licences">Générer une clé</Link></p>}
    </div>
  );
}

async function UsersTab({ id, page, sp, write, ownerVerified }: { id: string; page: number; sp: Record<string, string | string[] | undefined>; write: boolean; ownerVerified: boolean }) {
  const role = str(sp.role);
  const where = role ? and(eq(member.organizationId, id), eq(member.role, role)) : eq(member.organizationId, id);
  const [rows, roles, invites] = await Promise.all([
    db.select({
      id: member.id, role: member.role, since: member.createdAt, name: user.name, email: user.email, verified: user.emailVerified, banned: user.banned, tfa: user.twoFactorEnabled,
      last: sql<Date | null>`(select max(s.updated_at) from session s where s.user_id = "user"."id" and s.impersonated_by is null)`,
    }).from(member).innerJoin(user, eq(user.id, member.userId)).where(where)
      .orderBy(sql`case ${member.role} when 'owner' then 0 when 'direction' then 1 when 'formateur' then 5 when 'apprenant' then 8 else 3 end`, user.name)
      .limit(PAGE).offset((page - 1) * PAGE),
    db.select({ role: member.role, n: count() }).from(member).where(eq(member.organizationId, id)).groupBy(member.role),
    db.select().from(invitation).where(and(eq(invitation.organizationId, id), eq(invitation.status, "pending"))).orderBy(desc(invitation.createdAt)).limit(20),
  ]);
  const total = role ? roles.find((r) => r.role === role)?.n ?? 0 : roles.reduce((a, r) => a + r.n, 0);
  const base = `/espaces/${id}`;
  const q = { ...sp, onglet: "utilisateurs" };
  return (
    <div className="col g16">
      <div className="row g8 wrap">
        <Link className={cn("chip", !role && "on")} href={`${base}?onglet=utilisateurs`} style={{ color: !role ? "var(--on-ink)" : "var(--text-2)" }}>Tous · {roles.reduce((a, r) => a + r.n, 0)}</Link>
        {roles.sort((a, b) => b.n - a.n).map((r) => (
          <Link key={r.role} className={cn("chip", role === r.role && "on")} href={`${base}?onglet=utilisateurs&role=${r.role}`} style={{ color: role === r.role ? "var(--on-ink)" : "var(--text-2)" }}>{ROLE_LABEL[r.role] ?? r.role} · {r.n}</Link>
        ))}
      </div>
      <div className="card card-flush">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Utilisateur</th><th>Rôle</th><th>Membre depuis</th><th>Dernière connexion</th><th>Sécurité</th></tr></thead>
            <tbody>
              {rows.map((u) => (
                <tr key={u.id}>
                  <td><div className="row g10"><span className="avatar" aria-hidden="true">{initials(u.name)}</span><div className="col" style={{ minWidth: 0 }}><span className="strong">{u.name}</span><span className="xs faint" style={{ overflowWrap: "anywhere" }}>{u.email}</span></div></div></td>
                  <td>{u.role.split(",").map((r) => ROLE_LABEL[r.trim()] ?? r).join(" · ")}</td>
                  <td className="muted small">{dateCourte(u.since)}</td>
                  <td className="muted small">{u.last ? depuis(u.last) : "Jamais"}</td>
                  <td>{u.banned ? <Badge tone="rouge">Bloqué</Badge> : u.tfa ? <Badge tone="emeraude">2FA</Badge> : u.verified ? <Badge>E-mail vérifié</Badge> : <Badge tone="outline">Non vérifié</Badge>}</td>
                </tr>
              ))}
              {!rows.length ? <tr><td colSpan={5} className="muted small" style={{ padding: 24, textAlign: "center" }}>Aucun utilisateur.</td></tr> : null}
            </tbody>
          </table>
        </div>
        <Pagination base={base} params={q} page={page} pageSize={PAGE} total={total} label="utilisateurs" />
      </div>
      <div className="card">
        <SectionTitle title="Invitations en attente" right={write && !ownerVerified ? <ActionButton action={renvoyerInvitation.bind(null, id)} icon="Mail">Renvoyer l’invitation du propriétaire</ActionButton> : undefined} />
        {invites.length ? (
          <div className="list">{invites.map((i) => <div key={i.id} className="list-item"><span className="grow small strong">{i.email}</span><span className="small muted">{ROLE_LABEL[i.role ?? ""] ?? i.role}</span><span className="xs faint">expire le {dateCourte(i.expiresAt)}</span></div>)}</div>
        ) : <p className="small muted">Aucune invitation en attente.</p>}
      </div>
    </div>
  );
}

async function BillingTab({ id, t, lics, cycle, write, planForm }: { id: string; t: typeof tenant.$inferSelect; lics: LicRow[]; cycle?: string; write: boolean; planForm: React.ReactNode }) {
  const invoices = await db.select().from(platformInvoice).where(eq(platformInvoice.organizationId, id)).orderBy(desc(platformInvoice.dueAt)).limit(36);
  const paid = invoices.filter((i) => i.status === "payee").reduce((a, i) => a + i.amountCents, 0);
  const due = invoices.filter((i) => i.status === "impayee").reduce((a, i) => a + i.amountCents, 0);
  const today = new Date(Date.now() + 4 * 3_600_000).toISOString().slice(0, 10);
  return (
    <div className="col g16">
      <div className="grid cols-auto-s">
        <div className="card kpi"><span className="kpi-label">Revenu mensuel</span><span className="kpi-value"><KpiValue value={euros(t.mrrCents)} /></span><span className="kpi-foot">{t.status === "essai" ? "Essai : facturation à la conversion" : `ARR ${euros(t.mrrCents * 12)}`}</span></div>
        <div className="card kpi"><span className="kpi-label">Encaissé (factures listées)</span><span className="kpi-value"><KpiValue value={euros(paid)} /></span><span className="kpi-foot">Facturation {cycle === "annuel" ? "annuelle" : "mensuelle"}</span></div>
        <div className="card kpi"><span className="kpi-label">Impayés</span><span className={cn("kpi-value", due > 0 && "c-rouge")}><KpiValue value={euros(due)} /></span><span className="kpi-foot">{invoices.filter((i) => i.status === "impayee").length} facture(s)</span></div>
        <div className="card kpi"><span className="kpi-label">Offre</span><span className="kpi-value" style={{ fontSize: 22 }}>{planLabel(t.plan)}</span><span className="kpi-foot">{t.trialEndsAt && t.status === "essai" ? `Essai jusqu’au ${dateCourte(t.trialEndsAt)}` : `${nombre(t.quotaLearners)} apprenants · ${t.quotaSeats} sièges`}</span></div>
      </div>
      <div className="card card-flush">
        <div style={{ padding: "16px 20px 0" }}>
          <SectionTitle title="Licences" sub="Clés desktop et droits rattachés à l’espace" right={<>{planForm}<Link className={buttonClass("default", "sm")} href="/licences">Gérer les licences</Link></>} />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Clé</th><th>Offre</th><th className="r">Sièges</th><th>Activations</th><th>Canal</th><th>Échéance</th><th>Statut</th></tr></thead>
            <tbody>
              {lics.map(({ l, act }) => (
                <tr key={l.id}>
                  <td className="mono strong">{l.key}</td><td>{planLabel(l.plan)}</td><td className="r num">{l.seats}</td>
                  <td style={{ minWidth: 120 }}><div className="col g4"><span className="xs num">{act} / {l.maxActivations}</span><div className="progress"><span style={{ width: `${Math.min(100, Math.round((act / Math.max(1, l.maxActivations)) * 100))}%` }} /></div></div></td>
                  <td className="small muted">{l.channel ?? "—"}</td><td className="small muted">{l.expiresAt ? dateCourte(l.expiresAt) : "—"}</td>
                  <td><Badge tone={LICENCE_TONE[l.status] ?? "outline"}>{LICENCE_LABEL[l.status] ?? l.status}</Badge></td>
                </tr>
              ))}
              {!lics.length ? <tr><td colSpan={7} className="muted small" style={{ padding: 24, textAlign: "center" }}>Aucune licence.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>
      <div className="card card-flush">
        <div style={{ padding: "16px 20px 0" }}>
          <SectionTitle title="Factures trame" sub={`${invoices.length} dernière${invoices.length > 1 ? "s" : ""} facture${invoices.length > 1 ? "s" : ""}`}
            right={write ? (
              <FormModal trigger="Nouvelle facture" triggerIcon="Plus" title="Créer une facture ou un avoir" action={creerFacture} submitLabel="Créer">
                <input type="hidden" name="organizationId" value={id} />
                <div className="field"><span className="label">Type</span><div className="row g12"><label className="check"><input type="radio" name="kind" value="facture" defaultChecked />Facture</label><label className="check"><input type="radio" name="kind" value="avoir" />Avoir</label></div></div>
                <div className="field"><label className="label" htmlFor="f-label">Libellé</label><input id="f-label" name="label" className="input" required defaultValue={`Abonnement ${planLabel(t.plan)} — ${new Date().toLocaleDateString("fr-FR", { month: "long", year: "numeric", timeZone: "Indian/Reunion" })}`} /></div>
                <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(160px, 100%), 1fr))" }}>
                  <div className="field"><label className="label" htmlFor="f-amount">Montant (€ HT)</label><input id="f-amount" name="amount" className="input num" inputMode="decimal" required defaultValue={t.mrrCents ? String(t.mrrCents / 100) : ""} /></div>
                  <div className="field"><label className="label" htmlFor="f-due">Échéance</label><input id="f-due" name="dueAt" type="date" className="input" required defaultValue={today} /></div>
                  <div className="field"><label className="label" htmlFor="f-method">Moyen</label><select id="f-method" name="method" className="select" defaultValue="sepa">{Object.entries(METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
                </div>
              </FormModal>
            ) : undefined} />
        </div>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>N°</th><th>Libellé</th><th className="r">Montant</th><th>Échéance</th><th>Moyen</th><th>Statut</th><th><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id}>
                  <td className="mono small">{i.number}</td><td className="small">{i.label}</td><td className="r num strong">{euros(i.amountCents, { decimals: true })}</td>
                  <td className="small muted">{dateCourte(i.dueAt)}</td><td className="small muted">{i.method ? METHOD_LABEL[i.method] ?? i.method : "—"}</td>
                  <td><Badge tone={INVOICE_TONE[i.status] ?? "outline"}>{INVOICE_LABEL[i.status] ?? i.status}</Badge></td>
                  <td className="r">{write && (i.status === "impayee" || i.status === "en_attente") ? (
                    <div className="row g4" style={{ justifyContent: "flex-end" }}>
                      <ActionButton action={relancerFacture.bind(null, i.id)} icon="Send" variant="ghost">Relancer</ActionButton>
                      <ConfirmButton action={marquerPayee.bind(null, i.id)} icon="Check" variant="ghost" title={`Marquer ${i.number} payée ?`} confirmLabel="Marquer payée">Payée</ConfirmButton>
                    </div>
                  ) : null}</td>
                </tr>
              ))}
              {!invoices.length ? <tr><td colSpan={7} className="muted small" style={{ padding: 24, textAlign: "center" }}>Aucune facture pour cet espace.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

async function JournalTab({ id, page, sp }: { id: string; page: number; sp: Record<string, string | string[] | undefined> }) {
  const [rows, [{ n }]] = await Promise.all([
    db.select().from(auditLog).where(eq(auditLog.organizationId, id)).orderBy(desc(auditLog.createdAt)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ n: count() }).from(auditLog).where(eq(auditLog.organizationId, id)) as unknown as Promise<[{ n: number }]>,
  ]);
  return (
    <div className="card card-flush">
      <div style={{ padding: "16px 20px 0" }}><SectionTitle title="Journal de l’espace" sub="Actions de la console et des utilisateurs de l’espace" /></div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Date</th><th>Auteur</th><th>Action</th><th>Cible</th><th>Résultat</th><th>IP</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="small muted" style={{ whiteSpace: "nowrap" }}>{dateHeure(r.createdAt)}</td>
                <td className="small strong">{r.actorLabel}</td>
                <td className="small">{actionLabel(r.action)}</td>
                <td className="small muted">{r.target && !looksLikeId(r.target) ? r.target : "—"}</td>
                <td><Badge tone={r.result === "ok" ? "emeraude" : r.result === "bloque" ? "mauve" : "rouge"}>{r.result === "ok" ? "OK" : r.result === "bloque" ? "Bloqué" : "Erreur"}</Badge></td>
                <td className="mono xs faint">{r.ip ?? "—"}</td>
              </tr>
            ))}
            {!rows.length ? <tr><td colSpan={6} className="muted small" style={{ padding: 24, textAlign: "center" }}>Aucune entrée au journal.</td></tr> : null}
          </tbody>
        </table>
      </div>
      <Pagination base={`/espaces/${id}`} params={{ ...sp, onglet: "journal" }} page={page} pageSize={PAGE} total={n} label="entrées" />
    </div>
  );
}

async function TicketsCard({ id }: { id: string }) {
  const tickets = await db.select().from(supportTicket).where(eq(supportTicket.organizationId, id)).orderBy(desc(supportTicket.createdAt)).limit(8);
  return (
    <div className="card">
      <SectionTitle title="Tickets de support" right={<Link className="small link" href="/support">Tout le support</Link>} />
      {tickets.length ? (
        <div className="list">
          {tickets.map((k) => (
            <Link key={k.id} href={`/support?ticket=${k.id}`} className="list-item row-link">
              <div className="col grow" style={{ minWidth: 0 }}><span className="small strong">#{k.number} · {k.subject}</span><span className="xs muted">{k.authorName} · {dateCourte(k.createdAt)} · priorité {PRIORITY_LABEL[k.priority]?.toLowerCase() ?? k.priority}</span></div>
              <Badge tone={TICKET_TONE[k.status] ?? "roi"}>{TICKET_STATUS[k.status] ?? k.status}</Badge>
            </Link>
          ))}
        </div>
      ) : <p className="small muted">Aucun ticket.</p>}
    </div>
  );
}
