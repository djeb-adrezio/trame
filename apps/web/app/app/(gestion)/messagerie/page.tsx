import { dateCourte, dateHeure, dateLongue, depuis, fullName, heure, initiales, nombre, pourcent } from "@trame/core";
import { and, asc, campaign, company, count, db, desc, eq, isNull, learner, message, tutor } from "@trame/db";
import { Avatar, Empty, Field } from "@trame/ui";
import { ExternalLink, Inbox, Mail, MessageSquare, Plus, Search, Send, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { staffPage } from "@/lib/app/ctx";
import { ActionButton } from "../../_components/action-button";
import { CreatableSelect } from "../../_components/creatable-select";
import { Dialog } from "../../_components/dialog";
import { PageHeader } from "../../_components/page-header";
import { deleteCampaign, draftCampaign, draftThreadReply, markThreadRead, saveCampaign, sendCampaignNow, sendThreadMessage } from "./actions";
import { AUDIENCES, MAX_RECIPIENTS, audienceRecipients, resolveParticipants, type AudienceKey, type Participant } from "./_lib";
import { CampaignForm, Composer, MarkRead } from "./client";
import { KpiValue } from "@trame/ui/app-motion";

export const metadata: Metadata = { title: "Messagerie" };

type SP = Promise<{ vue?: string; fil?: string; nouveau?: string; filtre?: string; q?: string }>;

const CHANNEL_LABEL: Record<string, string> = { app: "trame", email: "E-mail", sms: "SMS" };
const KIND_LABEL: Record<Participant["kind"], string> = { apprenant: "Apprenant", tuteur: "Tuteur", entreprise: "Entreprise", autre: "Contact" };
const CAMPAIGN_STATUS: Record<string, { label: string; cls: string }> = {
  brouillon: { label: "Brouillon", cls: "badge badge-outline" },
  programmee: { label: "Programmée", cls: "badge badge-roi" },
  envoyee: { label: "Envoyée", cls: "badge badge-emeraude" },
};

function qs(base: Record<string, string | undefined>, patch: Record<string, string | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...patch })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `/app/messagerie?${s}` : "/app/messagerie";
}

export default async function MessageriePage({ searchParams }: { searchParams: SP }) {
  const ctx = await staffPage();
  const sp = await searchParams;
  if (sp.nouveau) redirect(`/app/messagerie?fil=${encodeURIComponent(`learner:${sp.nouveau}`)}`);
  const vue = sp.vue === "campagnes" ? "campagnes" : "conversations";

  return (
    <>
      <PageHeader
        title="Messagerie"
        subtitle="Conversations avec les apprenants, les tuteurs et les entreprises, et campagnes e-mail."
        breadcrumb={[{ label: "Qualité & admin" }, { label: "Messagerie" }]}
        actions={
          <>
            <div className="seg" role="tablist" aria-label="Vue">
              <Link href="/app/messagerie" role="tab" aria-selected={vue === "conversations"} className={vue === "conversations" ? "on" : undefined} style={segLink(vue === "conversations")}>Conversations</Link>
              <Link href="/app/messagerie?vue=campagnes" role="tab" aria-selected={vue === "campagnes"} className={vue === "campagnes" ? "on" : undefined} style={segLink(vue === "campagnes")}>Campagnes</Link>
            </div>
            {vue === "conversations" ? <NewThreadDialog orgId={ctx.org.id} /> : null}
          </>
        }
      />
      {vue === "campagnes" ? <Campaigns orgId={ctx.org.id} /> : <Conversations ctx={{ orgId: ctx.org.id, userId: ctx.user.id, orgName: ctx.org.name }} sp={sp} />}
    </>
  );
}

function segLink(on: boolean) {
  return { height: 28, padding: "0 11px", borderRadius: 7, display: "inline-flex", alignItems: "center", fontSize: 12.5, fontWeight: 500, color: on ? "var(--text)" : "var(--text-3)", background: on ? "var(--bg)" : "transparent", boxShadow: on ? "var(--sh-1)" : "none" } as const;
}

async function NewThreadDialog({ orgId }: { orgId: string }) {
  const [ls, ts, cs] = await Promise.all([
    db.select({ id: learner.id, firstName: learner.firstName, lastName: learner.lastName }).from(learner).where(eq(learner.organizationId, orgId)).orderBy(asc(learner.lastName), asc(learner.firstName)),
    db.select({ id: tutor.id, firstName: tutor.firstName, lastName: tutor.lastName, companyName: company.name }).from(tutor).innerJoin(company, eq(company.id, tutor.companyId)).where(eq(tutor.organizationId, orgId)).orderBy(asc(tutor.lastName)),
    db.select({ id: company.id, name: company.name }).from(company).where(eq(company.organizationId, orgId)).orderBy(asc(company.name)),
  ]);
  return (
    <Dialog trigger={<><Plus className="i i-sm" />Nouveau message</>} triggerClassName="btn btn-primary" title="Nouveau message" description="Choisissez le destinataire : la conversation s'ouvre, vous pourrez écrire ou demander à Boost de rédiger.">
      <form action="/app/messagerie" method="get" className="col g12">
        <Field label="Destinataire" htmlFor="nt-fil">
          <CreatableSelect id="nt-fil" name="fil" required placeholder="Choisir un destinataire"
            options={[
              ...ls.map((l) => ({ value: `learner:${l.id}`, label: `${l.lastName} ${l.firstName}`, group: "Apprenants" })),
              ...ts.map((t) => ({ value: `tutor:${t.id}`, label: fullName(t), hint: t.companyName, group: "Tuteurs" })),
              ...cs.map((c) => ({ value: `company:${c.id}`, label: c.name, group: "Entreprises" })),
            ]}
            create={{ kind: "apprenant", valuePrefix: "learner:", label: "Nouvel apprenant…" }} />
        </Field>
        <div className="row" style={{ justifyContent: "flex-end" }}><button type="submit" className="btn btn-primary">Ouvrir la conversation</button></div>
      </form>
    </Dialog>
  );
}

async function Conversations({ ctx, sp }: { ctx: { orgId: string; userId: string; orgName: string }; sp: Awaited<SP> }) {
  const { orgId, userId } = ctx;
  const [lasts, unreadRows, camps] = await Promise.all([
    db.selectDistinctOn([message.threadKey], { threadKey: message.threadKey, body: message.body, fromName: message.fromName, fromUserId: message.fromUserId, channel: message.channel, createdAt: message.createdAt })
      .from(message).where(eq(message.organizationId, orgId)).orderBy(message.threadKey, desc(message.createdAt)),
    db.select({ threadKey: message.threadKey, n: count() }).from(message)
      .where(and(eq(message.organizationId, orgId), eq(message.toUserId, userId), isNull(message.readAt))).groupBy(message.threadKey),
    db.select().from(campaign).where(eq(campaign.organizationId, orgId)).orderBy(desc(campaign.createdAt)).limit(3),
  ]);
  const unread = new Map(unreadRows.map((u) => [u.threadKey, u.n]));
  const selectedKey = sp.fil ?? null;
  const keys = [...new Set([...lasts.map((l) => l.threadKey), ...(selectedKey ? [selectedKey] : [])])];
  const people = await resolveParticipants(orgId, keys);
  const participantOf = (key: string, fallbackName?: string): Participant =>
    people.get(key) ?? { key, kind: "autre", name: fallbackName ?? "Conversation", sub: null, email: null, userId: null, learnerId: null, href: null };

  let threads = lasts
    .map((l) => ({ ...l, p: participantOf(l.threadKey, l.fromName), unread: unread.get(l.threadKey) ?? 0 }))
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const totalUnread = threads.reduce((a, t) => a + (t.unread > 0 ? 1 : 0), 0);
  if (sp.filtre === "apprenants") threads = threads.filter((t) => t.p.kind === "apprenant");
  if (sp.filtre === "entreprises") threads = threads.filter((t) => t.p.kind === "tuteur" || t.p.kind === "entreprise");
  if (sp.filtre === "non-lus") threads = threads.filter((t) => t.unread > 0);
  if (sp.q) {
    const q = sp.q.toLowerCase();
    threads = threads.filter((t) => t.p.name.toLowerCase().includes(q) || t.body.toLowerCase().includes(q));
  }

  const selected = selectedKey ? participantOf(selectedKey) : null;
  const validSelected = selected && (people.has(selected.key) || lasts.some((l) => l.threadKey === selected.key)) ? selected : null;
  const msgs = validSelected
    ? await db.select().from(message).where(and(eq(message.organizationId, orgId), eq(message.threadKey, validSelected.key))).orderBy(asc(message.createdAt))
    : [];
  const base = { fil: sp.fil, filtre: sp.filtre, q: sp.q };
  const chips = [
    { key: undefined, label: "Tous" },
    { key: "apprenants", label: "Apprenants" },
    { key: "entreprises", label: "Employeurs" },
    { key: "non-lus", label: `Non lus · ${totalUnread}` },
  ];

  let lastDay = "";
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", border: "1px solid var(--line)", borderRadius: 14, overflow: "hidden", background: "var(--bg)", minHeight: 560 }}>
      <section aria-label="Conversations" style={{ flex: "1 1 300px", borderRight: "1px solid var(--line)", minWidth: 0, display: "flex", flexDirection: "column" }}>
        <div className="col g8" style={{ padding: 12, borderBottom: "1px solid var(--line)" }}>
          <form action="/app/messagerie" method="get" className="input-wrap">
            {sp.filtre ? <input type="hidden" name="filtre" value={sp.filtre} /> : null}
            <Search className="i i-sm" aria-hidden="true" />
            <input className="input" type="search" name="q" defaultValue={sp.q ?? ""} aria-label="Rechercher une conversation" placeholder="Rechercher" />
          </form>
          <div className="row g6 wrap">
            {chips.map((c) => (
              <Link key={c.label} href={qs(base, { filtre: c.key })} className={`chip${sp.filtre === c.key ? " on" : ""}`} style={{ color: sp.filtre === c.key ? "var(--on-ink)" : "var(--text-2)" }}>{c.label}</Link>
            ))}
          </div>
        </div>
        <div className="list" style={{ overflowY: "auto", maxHeight: 640 }}>
          {threads.length === 0 ? <Empty icon={Inbox} title="Aucune conversation">Démarrez un échange avec « Nouveau message ».</Empty> : null}
          {threads.map((t) => {
            const on = validSelected?.key === t.threadKey;
            return (
              <Link key={t.threadKey} href={qs(base, { fil: t.threadKey })} className="list-item" aria-current={on ? "true" : undefined}
                style={{ alignItems: "flex-start", padding: "12px 14px", background: on ? "var(--mauve-tint)" : "transparent", color: "var(--text)" }}>
                <Avatar name={t.p.name} />
                <div className="col g2 grow" style={{ minWidth: 0 }}>
                  <div className="row between g8"><span className="small truncate" style={{ fontWeight: t.unread ? 600 : 500 }}>{t.p.name}</span><span className="xs faint" style={{ whiteSpace: "nowrap" }}>{depuis(t.createdAt)}</span></div>
                  <span className="xs muted truncate">{t.fromUserId === userId ? "Vous : " : ""}{t.body}</span>
                  <div className="row g6">
                    <span className="badge badge-outline" style={{ height: 18, fontSize: 10.5 }}>{KIND_LABEL[t.p.kind]}</span>
                    <span className="badge badge-outline" style={{ height: 18, fontSize: 10.5 }}>{CHANNEL_LABEL[t.channel] ?? t.channel}</span>
                    {t.unread ? <span className="dot dot-roi" aria-label={`${t.unread} non lu${t.unread > 1 ? "s" : ""}`} /> : null}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <section aria-label="Conversation" style={{ flex: "999 1 520px", display: "flex", flexDirection: "column", minWidth: 0 }}>
        {validSelected ? (
          <>
            {(unread.get(validSelected.key) ?? 0) > 0 ? <MarkRead key={validSelected.key} action={markThreadRead.bind(null, validSelected.key)} /> : null}
            <div className="row between g12 wrap" style={{ padding: "14px 18px", borderBottom: "1px solid var(--line)" }}>
              <div className="row g10">
                <Avatar name={validSelected.name} />
                <div className="col" style={{ lineHeight: 1.3 }}>
                  <span className="strong">{validSelected.name}</span>
                  <span className="xs faint">{[KIND_LABEL[validSelected.kind], validSelected.sub].filter(Boolean).join(" · ")}</span>
                </div>
              </div>
              {validSelected.href ? <Link href={validSelected.href} className="btn btn-sm"><ExternalLink className="i i-sm" />Voir le dossier</Link> : null}
            </div>
            <div className="col g16" style={{ flex: 1, padding: "20px 18px", background: "var(--bg-2)", overflowY: "auto", maxHeight: 520 }}>
              {msgs.length === 0 ? <Empty icon={MessageSquare} title="Nouvelle conversation">Aucun message échangé avec {validSelected.name} pour le moment.</Empty> : null}
              {msgs.map((m) => {
                const incoming = validSelected.userId ? m.fromUserId === validSelected.userId : !m.fromUserId;
                const day = dateCourte(m.createdAt);
                const sep = day !== lastDay ? (lastDay = day) : null;
                return (
                  <div key={m.id} className="col g16">
                    {sep ? <div className="row g8 center xs faint"><span className="hr" style={{ width: 60 }} />{dateLongue(m.createdAt)}<span className="hr" style={{ width: 60 }} /></div> : null}
                    <div className="row g10" style={{ alignItems: "flex-start", maxWidth: "80%", ...(incoming ? {} : { alignSelf: "flex-end", flexDirection: "row-reverse" }) }}>
                      <span className={`avatar${incoming ? "" : " avatar-ink"}`}>{initiales(m.fromName)}</span>
                      <div className="card card-tight" style={{ gap: 4, ...(incoming ? {} : { background: "var(--ink)", color: "var(--on-ink)", borderColor: "var(--ink)" }) }}>
                        <span className="xs" style={{ opacity: incoming ? 1 : 0.7, color: incoming ? "var(--text-4)" : undefined }}>
                          {m.fromName} · {CHANNEL_LABEL[m.channel] ?? m.channel} · {heure(m.createdAt)}{!incoming && m.readAt ? " · lu" : ""}
                        </span>
                        {m.subject ? <span className="small strong">{m.subject}</span> : null}
                        <span className="small" style={{ whiteSpace: "pre-wrap" }}>{m.body}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <div style={{ padding: "12px 18px 16px", borderTop: "1px solid var(--line)" }}>
              <Composer
                send={sendThreadMessage.bind(null, validSelected.key)}
                draft={draftThreadReply.bind(null, validSelected.key)}
                canEmail={!!validSelected.email}
                email={validSelected.email}
                defaultSubject={`${ctx.orgName} — suivi de votre parcours`}
              />
            </div>
          </>
        ) : (
          <div className="col center" style={{ flex: 1, padding: 32 }}>
            <Empty icon={Mail} title={selectedKey ? "Conversation introuvable" : "Sélectionnez une conversation"}>
              {selectedKey ? "Ce destinataire n'existe pas dans votre espace." : "Choisissez un fil à gauche ou démarrez un nouveau message."}
            </Empty>
          </div>
        )}
      </section>

      <aside aria-label="Campagnes récentes" style={{ flex: "1 1 260px", borderLeft: "1px solid var(--line)", padding: 16, display: "flex", flexDirection: "column", gap: 14, minWidth: 0 }}>
        <div className="row between"><span className="h3">Campagnes récentes</span><Link href="/app/messagerie?vue=campagnes" className="btn btn-ghost btn-sm">Toutes</Link></div>
        {camps.length === 0 ? <span className="small muted">Aucune campagne pour le moment.</span> : null}
        {camps.map((c) => {
          const st = CAMPAIGN_STATUS[c.status] ?? { label: c.status, cls: "badge" };
          return (
            <div key={c.id} className="card-sunk col g8">
              <div className="row between g8"><span className="small strong">{c.name}</span><span className={st.cls}>{st.label}</span></div>
              <span className="xs faint">{c.audience} · {CHANNEL_LABEL[c.channel] ?? c.channel}</span>
              <div className="row g12 xs">
                <span><span className="strong num">{nombre(c.recipients)}</span> <span className="muted">destinataires</span></span>
                <span><span className="strong num">{c.status === "envoyee" && c.recipients ? pourcent(c.opens / c.recipients) : "—"}</span> <span className="muted">ouverts</span></span>
              </div>
            </div>
          );
        })}
      </aside>
    </div>
  );
}

async function Campaigns({ orgId }: { orgId: string }) {
  const rows = await db.select().from(campaign).where(eq(campaign.organizationId, orgId)).orderBy(desc(campaign.createdAt));
  const keys = Object.keys(AUDIENCES) as AudienceKey[];
  const counts = await Promise.all(keys.map(async (k) => ({ key: k, label: AUDIENCES[k], count: (await audienceRecipients(orgId, k)).length })));
  const sent = rows.filter((r) => r.status === "envoyee");
  const totalSent = sent.reduce((a, r) => a + r.recipients, 0);
  const totalOpens = sent.reduce((a, r) => a + r.opens, 0);
  return (
    <>
      <div className="grid cols-auto-s">
        <div className="card card-tight kpi"><span className="kpi-label">Campagnes</span><span className="kpi-value"><KpiValue value={nombre(rows.length)} /></span><span className="kpi-foot">dont {rows.filter((r) => r.status === "programmee").length} programmée(s)</span></div>
        <div className="card card-tight kpi"><span className="kpi-label">Messages envoyés</span><span className="kpi-value"><KpiValue value={nombre(totalSent)} /></span><span className="kpi-foot">{sent.length} campagne(s) envoyée(s)</span></div>
        <div className="card card-tight kpi"><span className="kpi-label">Taux d'ouverture</span><span className="kpi-value"><KpiValue value={totalSent ? pourcent(totalOpens / totalSent) : "—"} /></span><span className="kpi-foot">sur les campagnes envoyées</span></div>
      </div>
      <section className="card card-flush">
        <div className="row between wrap g12" style={{ padding: 16, borderBottom: "1px solid var(--line)" }}>
          <div className="col g2"><span className="h3">Campagnes</span><span className="xs faint">Envoi par e-mail, {MAX_RECIPIENTS} destinataires au maximum par campagne.</span></div>
          <Dialog trigger={<><Plus className="i i-sm" />Nouvelle campagne</>} triggerClassName="btn btn-primary btn-sm" title="Nouvelle campagne" width={640}>
            <CampaignForm save={saveCampaign} draft={draftCampaign} audiences={counts} max={MAX_RECIPIENTS} />
          </Dialog>
        </div>
        {rows.length === 0 ? (
          <Empty icon={Send} title="Aucune campagne">Informez vos prospects, candidats ou entreprises en un envoi.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Campagne</th><th>Canal</th><th>Statut</th><th>Date</th><th className="r">Destinataires</th><th className="r">Ouvertures</th><th className="r">Actions</th></tr></thead>
              <tbody>
                {rows.map((c) => {
                  const st = CAMPAIGN_STATUS[c.status] ?? { label: c.status, cls: "badge" };
                  return (
                    <tr key={c.id}>
                      <td style={{ whiteSpace: "normal", minWidth: 240 }}>
                        <div className="col" style={{ lineHeight: 1.3 }}><span className="strong">{c.name}</span><span className="xs faint">{c.audience}</span></div>
                      </td>
                      <td><span className="badge badge-outline">{CHANNEL_LABEL[c.channel] ?? c.channel}</span></td>
                      <td><span className={st.cls}>{st.label}</span></td>
                      <td className="muted num">{c.sentAt ? dateHeure(c.sentAt) : c.scheduledAt ? dateHeure(c.scheduledAt) : dateCourte(c.createdAt)}</td>
                      <td className="r num">{nombre(c.recipients)}</td>
                      <td className="r num">{c.status === "envoyee" ? `${nombre(c.opens)}${c.recipients ? ` (${pourcent(c.opens / c.recipients)})` : ""}` : "—"}</td>
                      <td className="r" style={{ whiteSpace: "nowrap" }}>
                        {c.status !== "envoyee" && c.channel === "email" ? (
                          <ActionButton action={sendCampaignNow.bind(null, c.id)} className="btn btn-sm" confirm={`Envoyer maintenant « ${c.name} » à ${c.audience.toLowerCase()} ?`}><Send className="i i-sm" />Envoyer</ActionButton>
                        ) : null}
                        {c.status !== "envoyee" ? (
                          <ActionButton action={deleteCampaign.bind(null, c.id)} className="btn btn-ghost btn-icon btn-sm" ariaLabel={`Supprimer la campagne ${c.name}`} confirm={`Supprimer la campagne « ${c.name} » ?`}><Trash2 className="i i-sm" /></ActionButton>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
