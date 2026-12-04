import { and, asc, count, db, desc, eq, ilike, inArray, or, organization, platformInvoice, sql, supportMessage, supportTicket, tenant, user } from "@trame/db";
import { dateHeure, depuis, euros, heure, initiales, nombre } from "@trame/core";
import { Alert, Badge, Empty } from "@trame/ui";
import { Inbox, Lock, MessageCircle, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChipLink, hrefWith, str } from "@/components/page";
import { ActionForm, SubmitButton } from "@/components/ui";
import { APP_LABEL, PRIORITY_LABEL, TICKET_STATUS, TICKET_TONE, TYPE_SHORT, planLabel, statusLabel, STATUS_TONE } from "@/lib/labels";
import { requireConsole } from "@/lib/session";
import { replyTicket, setTicketStatus, suggestReply, takeTicket, updateTicket } from "./actions";
import { AutoSelect, QuickActions, ReplyBox } from "./client";

export const metadata: Metadata = { title: "Support" };

const PRIORITY_TONE: Record<string, "outline" | "roi" | "rouge"> = { basse: "outline", normale: "roi", haute: "rouge" };
const VIEWS = ["actifs", "ouvert", "en_cours", "resolu", "tous"] as const;
type View = (typeof VIEWS)[number];

/** Durée lisible : « 1 h 12 », « 35 min », « 2 j 4 h ». */
function duree(ms: number) {
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${String(min % 60).padStart(2, "0")}`;
  return `${Math.floor(h / 24)} j ${h % 24} h`;
}

export default async function SupportPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await requireConsole();
  const params = await searchParams;
  const view: View = (VIEWS as readonly string[]).includes(str(params.statut)) ? (str(params.statut) as View) : "actifs";
  const priorite = ["basse", "normale", "haute"].includes(str(params.priorite)) ? str(params.priorite) : "";
  const espace = str(params.espace);
  const q = str(params.q).trim().slice(0, 100);
  const mine = str(params.mine) === "1";

  /* ---------- Filtres ---------- */
  const conds = [];
  if (view === "actifs") conds.push(inArray(supportTicket.status, ["ouvert", "en_cours"]));
  else if (view !== "tous") conds.push(eq(supportTicket.status, view));
  if (priorite) conds.push(eq(supportTicket.priority, priorite));
  if (espace) conds.push(eq(supportTicket.organizationId, espace));
  if (mine) conds.push(eq(supportTicket.assigneeUserId, ctx.user.id));
  if (q) {
    const like = `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
    const num = Number(q.replace(/^#/, ""));
    conds.push(or(ilike(supportTicket.subject, like), ilike(supportTicket.authorName, like), ilike(organization.name, like), ...(Number.isInteger(num) && num > 0 ? [eq(supportTicket.number, num)] : []))!);
  }

  const lastAt = sql<string | null>`(select max(m.created_at) from "support_message" m where m.ticket_id = "support_ticket"."id")`;
  const [tickets, statusCounts, [mineCount], orgs, team, firstReplies] = await Promise.all([
    db.select({
      id: supportTicket.id, number: supportTicket.number, subject: supportTicket.subject, status: supportTicket.status, priority: supportTicket.priority,
      app: supportTicket.app, authorName: supportTicket.authorName, createdAt: supportTicket.createdAt, updatedAt: supportTicket.updatedAt,
      assignee: supportTicket.assigneeUserId, orgId: supportTicket.organizationId, orgName: organization.name, lastAt,
    })
      .from(supportTicket)
      .innerJoin(organization, eq(organization.id, supportTicket.organizationId))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(
        sql`case ${supportTicket.status} when 'ouvert' then 0 when 'en_cours' then 1 else 2 end`,
        sql`case ${supportTicket.priority} when 'haute' then 0 when 'normale' then 1 else 2 end`,
        desc(supportTicket.updatedAt),
      )
      .limit(150),
    db.select({ status: supportTicket.status, n: count() }).from(supportTicket).groupBy(supportTicket.status),
    db.select({ n: count() }).from(supportTicket).where(and(eq(supportTicket.assigneeUserId, ctx.user.id), inArray(supportTicket.status, ["ouvert", "en_cours"]))),
    db.selectDistinct({ id: organization.id, name: organization.name }).from(supportTicket).innerJoin(organization, eq(organization.id, supportTicket.organizationId)).orderBy(asc(organization.name)),
    db.select({ id: user.id, name: user.name, email: user.email, role: user.role }).from(user).where(inArray(user.role, ["superadmin", "support"])).orderBy(asc(user.name)),
    // Délai de première réponse publique de l'équipe (90 derniers jours)
    db.select({
      ms: sql<number>`extract(epoch from (min(${supportMessage.createdAt}) - ${supportTicket.createdAt})) * 1000`.mapWith(Number),
    })
      .from(supportTicket)
      .innerJoin(supportMessage, and(eq(supportMessage.ticketId, supportTicket.id), eq(supportMessage.fromStaff, true), eq(supportMessage.internal, false)))
      .where(sql`${supportTicket.createdAt} > now() - interval '90 days'`)
      .groupBy(supportTicket.id, supportTicket.createdAt),
  ]);

  const counts = Object.fromEntries(statusCounts.map((s) => [s.status, s.n])) as Record<string, number>;
  const activeCount = (counts.ouvert ?? 0) + (counts.en_cours ?? 0);
  const teamById = new Map(team.map((u) => [u.id, u]));
  const delays = firstReplies.map((r) => r.ms).filter((ms) => Number.isFinite(ms) && ms > 0).sort((a, b) => a - b);
  const medianDelay = delays.length ? delays[Math.floor(delays.length / 2)]! : null;

  /* ---------- Ticket sélectionné ---------- */
  const selectedId = str(params.ticket) || tickets[0]?.id || "";
  const detail = selectedId ? await loadDetail(selectedId) : null;
  const base = "/support";
  const viewHref = (v: View) => hrefWith(base, params, { statut: v === "actifs" ? null : v, ticket: null });

  return (
    <div className="col g24">
      <div className="page-h">
        <div className="col g6"><span className="eyebrow">Plateforme</span><h1 className="h1">Support & prise en main</h1></div>
        <div className="row g10 wrap">
          <Badge>{medianDelay !== null ? <>Délai médian de 1re réponse : {duree(medianDelay)}</> : <>Délai de 1re réponse : pas encore mesurable</>}</Badge>
          <Badge tone={activeCount ? "roi" : "emeraude"} dot>{nombre(activeCount)} ticket{activeCount > 1 ? "s" : ""} actif{activeCount > 1 ? "s" : ""}</Badge>
        </div>
      </div>

      <div className="row g16 wrap" style={{ alignItems: "stretch" }}>
        {/* ---------- Liste ---------- */}
        <section className="card card-flush" style={{ flex: "1 1 300px", maxWidth: 380, minWidth: 0 }} aria-label="Tickets">
          <form method="get" action={base} className="col g10" style={{ padding: "14px 16px", borderBottom: "1px solid var(--line)" }} role="search">
            {view !== "actifs" ? <input type="hidden" name="statut" value={view} /> : null}
            {mine ? <input type="hidden" name="mine" value="1" /> : null}
            <div className="input-wrap">
              <Search className="i i-sm" aria-hidden="true" />
              <input className="input" name="q" defaultValue={q} aria-label="Rechercher un ticket (sujet, auteur, espace, numéro)" placeholder="Rechercher…" />
            </div>
            <div className="row g6 wrap">
              <ChipLink href={viewHref("actifs")} on={view === "actifs" && !mine}>Actifs · {nombre(activeCount)}</ChipLink>
              <ChipLink href={hrefWith(base, params, { mine: mine ? null : "1", ticket: null })} on={mine}>Mes tickets · {nombre(mineCount!.n)}</ChipLink>
              <ChipLink href={viewHref("ouvert")} on={view === "ouvert"}>Ouverts · {nombre(counts.ouvert ?? 0)}</ChipLink>
              <ChipLink href={viewHref("en_cours")} on={view === "en_cours"}>En cours · {nombre(counts.en_cours ?? 0)}</ChipLink>
              <ChipLink href={viewHref("resolu")} on={view === "resolu"}>Résolus · {nombre(counts.resolu ?? 0)}</ChipLink>
              <ChipLink href={viewHref("tous")} on={view === "tous"}>Tous</ChipLink>
            </div>
            <div className="row g8">
              <AutoSelect name="priorite" label="Priorité" value={priorite} width={150}
                options={[{ value: "", label: "Toutes priorités" }, ...["haute", "normale", "basse"].map((p) => ({ value: p, label: PRIORITY_LABEL[p]! }))]} />
              <AutoSelect name="espace" label="Espace" value={espace} width={190}
                options={[{ value: "", label: "Tous les espaces" }, ...orgs.map((o) => ({ value: o.id, label: o.name }))]} />
            </div>
            <noscript><button className="btn btn-sm" type="submit">Filtrer</button></noscript>
          </form>
          {tickets.length ? (
            <nav className="list" aria-label="Liste des tickets">
              {tickets.map((t) => {
                const on = t.id === selectedId;
                return (
                  <Link key={t.id} href={hrefWith(base, params, { ticket: t.id })} scroll={false} aria-current={on ? "true" : undefined} className="col g4"
                    aria-label={`Ticket ${t.number} : ${t.subject} · ${t.orgName} · priorité ${(PRIORITY_LABEL[t.priority] ?? t.priority).toLowerCase()} · ${(TICKET_STATUS[t.status] ?? t.status).toLowerCase()}`}
                    style={{ padding: "12px 16px", borderBottom: "1px solid var(--line-2)", background: on ? "var(--bg-3)" : "transparent", color: "var(--text)" }}>
                    <div className="row between g8"><span className="xs faint truncate">#{t.number} · {t.orgName}</span><span className="xs faint" style={{ flex: "none" }}>{depuis(t.lastAt ?? t.updatedAt)}</span></div>
                    <span className="small strong" style={{ lineHeight: 1.35 }}>{t.subject}</span>
                    <div className="row g6 wrap">
                      <Badge tone={PRIORITY_TONE[t.priority] ?? "neutral"}>{PRIORITY_LABEL[t.priority] ?? t.priority}</Badge>
                      <Badge tone={TICKET_TONE[t.status] ?? "neutral"} dot>{TICKET_STATUS[t.status] ?? t.status}</Badge>
                      <Badge tone="outline">{APP_LABEL[t.app] ?? t.app}</Badge>
                      {t.assignee ? <span className="xs faint" title="Assigné à">{t.assignee === ctx.user.id ? "Vous" : teamById.get(t.assignee)?.name ?? "Assigné"}</span> : null}
                    </div>
                  </Link>
                );
              })}
            </nav>
          ) : (
            <div style={{ padding: 16 }}>
              <Empty icon={Inbox} title="Aucun ticket" action={<Link className="btn btn-sm" href={base}>Réinitialiser les filtres</Link>}>
                {q || priorite || espace || mine ? "Aucun ticket ne correspond à ces filtres." : "Aucune demande dans cette vue. Tout est traité."}
              </Empty>
            </div>
          )}
        </section>

        {/* ---------- Détail ---------- */}
        {detail ? (
          <>
            <section className="card" style={{ flex: "999 1 420px", minWidth: 0, gap: 16 }} aria-label={`Ticket #${detail.t.number}`}>
              <div className="card-h" style={{ alignItems: "flex-start" }}>
                <div className="col g2" style={{ minWidth: 0 }}>
                  <span className="xs faint mono">#{detail.t.number} · {detail.org?.name ?? "Espace supprimé"}</span>
                  <h2 className="h3">{detail.t.subject}</h2>
                  <span className="xs muted">Ouvert {depuis(detail.t.createdAt)} par {detail.t.authorName} · {APP_LABEL[detail.t.app] ?? detail.t.app}</span>
                </div>
                <div className="row g8 wrap">
                  <Badge tone={PRIORITY_TONE[detail.t.priority] ?? "neutral"}>Priorité {(PRIORITY_LABEL[detail.t.priority] ?? detail.t.priority).toLowerCase()}</Badge>
                  <Badge tone={TICKET_TONE[detail.t.status] ?? "neutral"} dot>{TICKET_STATUS[detail.t.status] ?? detail.t.status}</Badge>
                  <QuickActions
                    take={detail.t.status !== "resolu" && detail.t.assigneeUserId !== ctx.user.id ? takeTicket.bind(null, detail.t.id) : undefined}
                    resolve={detail.t.status !== "resolu" ? setTicketStatus.bind(null, detail.t.id, "resolu") : undefined}
                    reopen={detail.t.status === "resolu" ? setTicketStatus.bind(null, detail.t.id, "en_cours") : undefined}
                  />
                </div>
              </div>

              <ol className="col g12" aria-label="Fil de la conversation" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {detail.messages.length ? detail.messages.map((m) => (
                  <li key={m.id} className="row g10" style={{ alignItems: "flex-start" }}>
                    {m.internal ? (
                      <span className="avatar" style={{ background: "var(--bg-3)", border: "1px dashed var(--line)" }} aria-hidden="true"><Lock className="i i-sm" /></span>
                    ) : (
                      <span className={m.fromStaff ? "avatar avatar-ink" : "avatar"} aria-hidden="true">{initiales(m.authorName)}</span>
                    )}
                    <div className="card-sunk grow col g6" style={m.internal ? { borderStyle: "dashed", background: "transparent" } : m.fromStaff ? { borderColor: "var(--roi-line)" } : undefined}>
                      <div className="row between g8 wrap">
                        <span className="small strong row g6" style={{ alignItems: "center" }}>
                          {m.internal ? <>Note interne · {m.authorName}</> : <>{m.authorName}{m.fromStaff ? " · support trame" : detail.t.authorName === m.authorName ? " · auteur" : ""}</>}
                          {m.internal ? <Badge tone="outline">Invisible pour le client</Badge> : null}
                        </span>
                        <time className="xs faint" dateTime={new Date(m.createdAt).toISOString()} title={dateHeure(m.createdAt)}>{depuis(m.createdAt)} · {heure(m.createdAt)}</time>
                      </div>
                      <p className="small" style={{ whiteSpace: "pre-wrap", color: m.internal ? "var(--text-2)" : undefined }}>{m.body}</p>
                    </div>
                  </li>
                )) : <li><Empty icon={MessageCircle} title="Aucun message">Le fil de ce ticket est vide.</Empty></li>}
              </ol>

              <ReplyBox reply={replyTicket.bind(null, detail.t.id)} suggest={suggestReply.bind(null, detail.t.id)} authorEmail={detail.author?.email ?? null} authorName={detail.t.authorName} />
            </section>

            {/* ---------- Contexte ---------- */}
            <aside className="col g16" style={{ flex: "1 1 280px", maxWidth: 340, minWidth: 0 }} aria-label="Contexte du ticket">
              <div className="card" style={{ gap: 14 }}>
                {detail.org ? (
                  <>
                    <div className="row g10">
                      <span className="avatar avatar-sq avatar-lg" aria-hidden="true">{initiales(detail.org.name)}</span>
                      <div className="col" style={{ minWidth: 0 }}>
                        <span className="strong truncate">{detail.org.name}</span>
                        <span className="xs muted">{[detail.org.type ? TYPE_SHORT[detail.org.type] : null, detail.org.plan ? planLabel(detail.org.plan) : null, detail.org.city].filter(Boolean).join(" · ")}</span>
                      </div>
                    </div>
                    {detail.org.status ? <div className="row g6"><Badge tone={STATUS_TONE[detail.org.status] ?? "neutral"} dot>{statusLabel(detail.org.status)}</Badge></div> : null}
                    {detail.unpaid.n > 0 ? (
                      <Alert tone="rouge">{detail.unpaid.n} facture{detail.unpaid.n > 1 ? "s" : ""} impayée{detail.unpaid.n > 1 ? "s" : ""} · {euros(detail.unpaid.cents)}</Alert>
                    ) : null}
                    <Link className="btn btn-sm btn-block" href={`/espaces/${detail.org.id}`}>Ouvrir la fiche espace</Link>
                  </>
                ) : <p className="small muted">L’espace de ce ticket n’existe plus.</p>}
              </div>

              <div className="card" style={{ gap: 14 }}>
                <div className="col g2"><h2 className="h3">Traitement</h2><p className="xs muted">Statut, priorité et personne en charge.</p></div>
                <ActionForm action={updateTicket.bind(null, detail.t.id)} className="col g12" reset={false} key={`${detail.t.id}-${detail.t.updatedAt.toISOString()}`}>
                  <div className="field">
                    <label className="label" htmlFor="tk-status">Statut</label>
                    <select id="tk-status" name="status" className="select" defaultValue={detail.t.status}>
                      {Object.entries(TICKET_STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="tk-priority">Priorité</label>
                    <select id="tk-priority" name="priority" className="select" defaultValue={detail.t.priority}>
                      {["haute", "normale", "basse"].map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
                    </select>
                  </div>
                  <div className="field">
                    <label className="label" htmlFor="tk-assignee">Assigné à</label>
                    <select id="tk-assignee" name="assignee" className="select" defaultValue={detail.t.assigneeUserId ?? ""}>
                      <option value="">Personne</option>
                      {team.map((u) => <option key={u.id} value={u.id}>{u.name}{u.id === ctx.user.id ? " (vous)" : ""} · {u.role === "superadmin" ? "Super admin" : "Support"}</option>)}
                      {detail.t.assigneeUserId && !teamById.has(detail.t.assigneeUserId) ? <option value={detail.t.assigneeUserId}>Compte retiré de la console</option> : null}
                    </select>
                  </div>
                  <SubmitButton variant="default" className="btn-block">Enregistrer</SubmitButton>
                </ActionForm>
              </div>

              <div className="card" style={{ gap: 4 }}>
                <h2 className="h3" style={{ marginBottom: 6 }}>Demande</h2>
                <div className="list">
                  <div className="list-item"><span className="grow small muted">Auteur</span><span className="small strong" style={{ textAlign: "right" }}>{detail.t.authorName}</span></div>
                  <div className="list-item"><span className="grow small muted">E-mail</span><span className="small" style={{ textAlign: "right", wordBreak: "break-all" }}>{detail.author?.email ?? <span className="faint">Aucun compte relié</span>}</span></div>
                  <div className="list-item"><span className="grow small muted">Application</span><span className="small strong">{APP_LABEL[detail.t.app] ?? detail.t.app}</span></div>
                  <div className="list-item"><span className="grow small muted">Créé le</span><span className="small num">{dateHeure(detail.t.createdAt)}</span></div>
                  <div className="list-item"><span className="grow small muted">Dernière activité</span><span className="small num">{dateHeure(detail.t.updatedAt)}</span></div>
                  <div className="list-item"><span className="grow small muted">Messages</span><span className="small num">{detail.messages.filter((m) => !m.internal).length} publics · {detail.messages.filter((m) => m.internal).length} notes</span></div>
                </div>
              </div>
            </aside>
          </>
        ) : (
          <section className="card" style={{ flex: "999 1 420px", minWidth: 0 }}>
            <Empty icon={MessageCircle} title={str(params.ticket) ? "Ticket introuvable" : "Sélectionnez un ticket"}>
              {str(params.ticket) ? "Ce ticket n’existe pas ou a été supprimé." : "Choisissez une demande dans la liste pour afficher le fil et y répondre."}
            </Empty>
          </section>
        )}
      </div>
    </div>
  );
}

async function loadDetail(id: string) {
  const [t] = await db.select().from(supportTicket).where(eq(supportTicket.id, id)).limit(1);
  if (!t) return null;
  const [orgRows, messages, authorRows, [unpaid]] = await Promise.all([
    db.select({ id: organization.id, name: organization.name, type: tenant.type, plan: tenant.plan, status: tenant.status, city: tenant.city })
      .from(organization).leftJoin(tenant, eq(tenant.id, organization.id)).where(eq(organization.id, t.organizationId)).limit(1),
    db.select().from(supportMessage).where(eq(supportMessage.ticketId, id)).orderBy(asc(supportMessage.createdAt)),
    t.authorUserId ? db.select({ email: user.email, name: user.name }).from(user).where(eq(user.id, t.authorUserId)).limit(1) : Promise.resolve([]),
    db.select({ n: count(), cents: sql<number>`coalesce(sum(${platformInvoice.amountCents}), 0)`.mapWith(Number) })
      .from(platformInvoice).where(and(eq(platformInvoice.organizationId, t.organizationId), eq(platformInvoice.status, "impayee"))),
  ]);
  return { t, org: orgRows[0] ?? null, messages, author: authorRows[0] ?? null, unpaid: unpaid! };
}
