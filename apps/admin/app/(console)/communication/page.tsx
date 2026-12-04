import { and, announcement, asc, db, desc, eq, inArray, isNotNull, isNull, member, organization, tenant, count } from "@trame/db";
import { dateHeure, STAFF_ROLES } from "@trame/core";
import { Alert, Badge, Empty } from "@trame/ui";
import { CalendarClock, FileText, Megaphone } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ChipLink, hrefWith, PageHeader, str } from "@/components/page";
import { ConfirmButton } from "@/components/ui";
import { ANNOUNCEMENT_KIND } from "@/lib/labels";
import { can, requireConsole } from "@/lib/session";
import { deleteAnnouncement, saveAnnouncement, sendAnnouncementNow } from "./actions";
import { Composer } from "./composer";
import { CHANNEL_NAME, estimate, KIND_TONE, targetLabel, type AnnouncementTarget, type TargetTenant } from "./target";

type SQL = NonNullable<ReturnType<typeof and>>;

export const metadata: Metadata = { title: "Communication" };

type Q = Record<string, string | string[] | undefined>;
type Row = typeof announcement.$inferSelect;
const BASE = "/communication";
const STATUTS = [
  { value: "", label: "Toutes" },
  { value: "programmees", label: "Programmées" },
  { value: "brouillons", label: "Brouillons" },
  { value: "envoyees", label: "Envoyées" },
];

/** Demain, 8:00 à La Réunion, au format datetime-local. */
function defaultSchedule(now: Date) {
  const d = new Date(now.getTime() + 4 * 3_600_000 + 86_400_000);
  return `${d.toISOString().slice(0, 10)}T08:00`;
}

export default async function CommunicationPage({ searchParams }: { searchParams: Promise<Q> }) {
  const ctx = await requireConsole();
  const writable = can(ctx.role, "write");
  const sp = await searchParams;
  const onglet = str(sp.onglet) === "historique" ? "historique" : "nouvelle";
  const statut = STATUTS.some((s) => s.value === str(sp.statut)) ? str(sp.statut) : "";
  const kind = str(sp.type) in ANNOUNCEMENT_KIND ? str(sp.type) : "";
  const editId = str(sp.modifier);
  const now = new Date();

  const where: SQL[] = [];
  if (statut === "programmees") where.push(isNull(announcement.sentAt), isNotNull(announcement.scheduledAt));
  if (statut === "brouillons") where.push(isNull(announcement.sentAt), isNull(announcement.scheduledAt));
  if (statut === "envoyees") where.push(isNotNull(announcement.sentAt));
  if (kind) where.push(eq(announcement.kind, kind));

  const [tenantRows, people, upcoming, sent, all, editRows] = await Promise.all([
    db.select({ id: tenant.id, name: organization.name, plan: tenant.plan, type: tenant.type, status: tenant.status })
      .from(tenant).innerJoin(organization, eq(organization.id, tenant.id)).orderBy(asc(organization.name)),
    db.select({ orgId: member.organizationId, n: count() }).from(member).where(inArray(member.role, STAFF_ROLES)).groupBy(member.organizationId),
    db.select().from(announcement).where(isNull(announcement.sentAt)).orderBy(asc(announcement.scheduledAt), desc(announcement.createdAt)),
    db.select().from(announcement).where(isNotNull(announcement.sentAt)).orderBy(desc(announcement.sentAt)).limit(6),
    onglet === "historique" ? db.select().from(announcement).where(where.length ? and(...where) : undefined).orderBy(desc(announcement.createdAt)).limit(200) : Promise.resolve([] as Row[]),
    editId ? db.select().from(announcement).where(eq(announcement.id, editId)).limit(1) : Promise.resolve([] as Row[]),
  ]);

  const peopleBy = new Map(people.map((p) => [p.orgId, p.n]));
  const tenants: TargetTenant[] = tenantRows.map((t) => ({ ...t, people: peopleBy.get(t.id) ?? 0 }));
  const names = new Map(tenants.map((t) => [t.id, t.name]));
  const edit = editRows[0] && !editRows[0].sentAt ? editRows[0] : null;
  const scheduled = upcoming.filter((a) => a.scheduledAt);
  const drafts = upcoming.filter((a) => !a.scheduledAt);

  const tabs = (
    <nav className="tabs" style={{ border: 0 }} aria-label="Sections de la communication">
      <Link href={BASE} className={`tab${onglet === "nouvelle" ? " on" : ""}`} aria-current={onglet === "nouvelle" ? "page" : undefined}>{edit ? "Modifier l’annonce" : "Nouvelle annonce"}</Link>
      <Link href={`${BASE}?onglet=historique`} className={`tab${onglet === "historique" ? " on" : ""}`} aria-current={onglet === "historique" ? "page" : undefined}>Historique</Link>
    </nav>
  );

  const rowActions = (a: Row, opts: { edit?: boolean } = {}) => writable ? (
    <div className="row g4" style={{ justifyContent: "flex-end" }}>
      {!a.sentAt && opts.edit !== false ? <Link className="btn btn-sm" href={`${BASE}?modifier=${a.id}#composer`}>Modifier<span className="sr-only"> « {a.title} »</span></Link> : null}
      {!a.sentAt ? (
        <ConfirmButton action={sendAnnouncementNow.bind(null, a.id)} ariaLabel={`Envoyer « ${a.title} » maintenant`} title="Envoyer cette annonce maintenant ?" confirmLabel="Envoyer maintenant"
          body={`« ${a.title} » sera publiée tout de suite (${a.channels.map((c) => CHANNEL_NAME[c] ?? c).join(", ").toLowerCase()}) pour ${targetLabel(a.target, names).toLowerCase()} — ${estimate(tenants, a.target).spaces} espace(s).`}>Envoyer</ConfirmButton>
      ) : null}
      <ConfirmButton action={deleteAnnouncement.bind(null, a.id)} ariaLabel={`Supprimer « ${a.title} »`} variant="danger-ghost" title="Supprimer cette annonce ?" confirmLabel="Supprimer"
        body={a.sentAt ? `« ${a.title} » disparaîtra de l’historique et des bandeaux encore affichés. Cette action est irréversible.` : `« ${a.title} » sera supprimée définitivement.`}>Supprimer</ConfirmButton>
    </div>
  ) : null;

  const sentTable = (rows: Row[], caption: string) => (
    <div className="table-wrap">
      <table className="table">
        <caption className="sr-only">{caption}</caption>
        <thead><tr><th scope="col">Annonce</th><th scope="col">Type</th><th scope="col">Cible</th><th scope="col">Canaux</th><th scope="col">Date</th><th scope="col" className="r">Ouverture</th>{writable ? <th scope="col"><span className="sr-only">Actions</span></th> : null}</tr></thead>
        <tbody>
          {rows.map((a) => {
            const state = a.sentAt ? null : a.scheduledAt ? "Programmée" : "Brouillon";
            return (
              <tr key={a.id}>
                <td style={{ whiteSpace: "normal", minWidth: 240 }}>
                  <div className="col g2"><span className="strong">{a.title}</span>{state ? <span className="xs faint">{state}</span> : null}</div>
                </td>
                <td><Badge tone={KIND_TONE[a.kind] ?? "neutral"}>{ANNOUNCEMENT_KIND[a.kind] ?? a.kind}</Badge></td>
                <td className="small">{targetLabel(a.target, names)}</td>
                <td className="small muted">{a.channels.map((c) => CHANNEL_NAME[c] ?? c).join(", ")}</td>
                <td className="num small">{a.sentAt ? dateHeure(a.sentAt) : a.scheduledAt ? dateHeure(a.scheduledAt) : "—"}</td>
                <td className="r num">{a.openRate !== null && a.openRate !== undefined ? `${a.openRate} %` : "—"}</td>
                {writable ? <td className="r">{rowActions(a)}</td> : null}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <PageHeader eyebrow="Produit" title="Communication" description="Annonces dans les applications et e-mails envoyés aux équipes des espaces clients." actions={tabs} />

      {!writable ? <Alert tone="roi" title="Lecture seule">Votre rôle (support) permet de consulter les annonces, pas d’en publier ni d’en supprimer.</Alert> : null}

      {onglet === "nouvelle" ? (
        <>
          {editId && !edit ? <Alert tone="rouge" title="Modification impossible">Cette annonce n’existe plus ou a déjà été envoyée.</Alert> : null}
          <div id="composer" style={{ scrollMarginTop: 80 }}>
            <Composer
              key={edit?.id ?? "nouvelle"}
              action={saveAnnouncement}
              tenants={tenants}
              readOnly={!writable}
              defaultSchedule={defaultSchedule(now)}
              initial={edit ? { id: edit.id, title: edit.title, body: edit.body, kind: edit.kind, channels: edit.channels, target: (edit.target ?? {}) as AnnouncementTarget, scheduledAt: edit.scheduledAt?.toISOString() ?? null } : null}
            />
          </div>

          <div className="card card-flush">
            <div className="card-h" style={{ padding: "16px 20px" }}>
              <div className="col g2"><h2 className="h3">À venir</h2><span className="small muted">{scheduled.length} programmée{scheduled.length > 1 ? "s" : ""} · {drafts.length} brouillon{drafts.length > 1 ? "s" : ""}</span></div>
            </div>
            {upcoming.length ? (
              <div className="list" style={{ padding: "4px 20px 12px" }}>
                {[...scheduled, ...drafts].map((a) => {
                  const est = estimate(tenants, a.target);
                  return (
                    <div key={a.id} className="list-item" style={{ alignItems: "center", flexWrap: "wrap" }}>
                      <span className={`ic-box ${a.scheduledAt ? "ic-soft-roi" : "ic-soft"}`}>{a.scheduledAt ? <CalendarClock className="i i-sm" /> : <FileText className="i i-sm" />}</span>
                      <div className="grow col g2" style={{ minWidth: 220 }}>
                        <p className="small strong">{a.title}</p>
                        <p className="xs muted">
                          {a.scheduledAt ? `Programmée le ${dateHeure(a.scheduledAt)}` : "Brouillon"} · {ANNOUNCEMENT_KIND[a.kind] ?? a.kind} · {targetLabel(a.target, names)} ({est.spaces} espace{est.spaces > 1 ? "s" : ""}) · {a.channels.map((c) => CHANNEL_NAME[c] ?? c).join(", ")}
                          {a.scheduledAt && a.scheduledAt < now ? " · échéance dépassée" : ""}
                        </p>
                      </div>
                      {rowActions(a)}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ padding: 20 }}><Empty icon={CalendarClock} title="Rien de prévu">Les annonces programmées et les brouillons apparaîtront ici.</Empty></div>
            )}
          </div>

          <div className="card card-flush">
            <div className="card-h" style={{ padding: "16px 20px" }}>
              <h2 className="h3">Derniers envois</h2>
              <Link className="small" href={`${BASE}?onglet=historique&statut=envoyees`}>Tout l’historique</Link>
            </div>
            {sent.length ? sentTable(sent, "Dernières annonces envoyées") : (
              <div style={{ padding: 20 }}><Empty icon={Megaphone} title="Aucun envoi">Les annonces envoyées apparaîtront ici.</Empty></div>
            )}
          </div>
        </>
      ) : (
        <div className="card card-flush">
          <div className="col g10" style={{ padding: "16px 20px", borderBottom: "1px solid var(--line)" }}>
            <div className="row g8 wrap" role="group" aria-label="Filtrer par statut">
              {STATUTS.map((s) => <ChipLink key={s.value} href={hrefWith(BASE, sp, { statut: s.value || null })} on={statut === s.value}>{s.label}</ChipLink>)}
            </div>
            <div className="row g8 wrap" role="group" aria-label="Filtrer par type">
              <ChipLink href={hrefWith(BASE, sp, { type: null })} on={!kind}>Tous les types</ChipLink>
              {Object.entries(ANNOUNCEMENT_KIND).map(([k, l]) => <ChipLink key={k} href={hrefWith(BASE, sp, { type: k })} on={kind === k}>{l}</ChipLink>)}
            </div>
          </div>
          {all.length ? sentTable(all, "Historique des annonces") : (
            <div style={{ padding: 20 }}>
              <Empty icon={Megaphone} title="Aucune annonce" action={statut || kind ? <Link className="btn btn-sm" href={`${BASE}?onglet=historique`}>Effacer les filtres</Link> : undefined}>
                {statut || kind ? "Aucune annonce ne correspond à ces filtres." : "Rédigez une première annonce depuis l’onglet « Nouvelle annonce »."}
              </Empty>
            </div>
          )}
        </div>
      )}
    </>
  );
}
