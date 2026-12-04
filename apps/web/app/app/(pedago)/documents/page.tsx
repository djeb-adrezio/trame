import { PageHeader } from "@/app/app/_components/page-header";
import { ACTIVE_STEPS, param, sessionOptions } from "@/lib/pedago/data";
import { DOC_KIND_LABEL, DOC_KINDS, DOC_STATUS_LABEL, STANDARD_TEMPLATES, variablesIn } from "@/lib/pedago/templates";
import { requireOrg } from "@/lib/session";
import { dateCourte, fullName, nombre } from "@trame/core";
import { and, count, db, desc, document, documentTemplate, eq, gte, ilike, inArray, learner, or, sql } from "@trame/db";
import { Badge, buttonClass, Card, cn, Empty, Kpi, StatusBadge } from "@trame/ui";
import { Archive, ArchiveRestore, ChevronLeft, ChevronRight, Download, FileCheck2, FileClock, FileText, Files, PenLine, Search, Trash2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ActionButton } from "../_ui/forms";
import { deleteTemplate, installStandardTemplates, setDocumentStatus } from "./actions";
import { BulkBar, GenerateButton, TemplateButton } from "./documents-client";

export const metadata: Metadata = { title: "Documents" };

type SP = Promise<Record<string, string | string[] | undefined>>;
const PAGE = 25;
const STATUSES = ["genere", "a_signer", "signe", "archive"] as const;

export default async function DocumentsPage({ searchParams }: { searchParams: SP }) {
  const ctx = await requireOrg("staff");
  const sp = await searchParams;
  const vue = param(sp, "vue") === "modeles" ? "modeles" : "documents";
  const type = DOC_KINDS.find((k) => k.key === param(sp, "type"))?.key;
  const statut = STATUSES.find((s) => s === param(sp, "statut"));
  const q = (param(sp, "q") ?? "").trim().slice(0, 80);
  const page = Math.max(1, Number(param(sp, "page")) || 1);

  const where: Array<ReturnType<typeof eq>> = [eq(document.organizationId, ctx.org.id)];
  if (type) where.push(eq(document.kind, type));
  if (statut) where.push(eq(document.status, statut));
  else where.push(sql`${document.status} <> 'archive'`);
  if (q) {
    const like = `%${q.replace(/[%_]/g, "")}%`;
    where.push(or(ilike(document.title, like), ilike(learner.lastName, like), ilike(learner.firstName, like))!);
  }
  const monthStart = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), 1) - 4 * 3_600_000);

  const [docs, [{ total }], byStatus, [{ signedMonth }], templates, sessions, sessionCounts] = await Promise.all([
    db.select({ d: document, firstName: learner.firstName, lastName: learner.lastName })
      .from(document).leftJoin(learner, eq(learner.id, document.learnerId))
      .where(and(...where)).orderBy(desc(document.createdAt), desc(document.id)).limit(PAGE).offset((page - 1) * PAGE),
    db.select({ total: count() }).from(document).leftJoin(learner, eq(learner.id, document.learnerId)).where(and(...where)),
    db.select({ status: document.status, n: count() }).from(document).where(eq(document.organizationId, ctx.org.id)).groupBy(document.status),
    db.select({ signedMonth: count() }).from(document).where(and(eq(document.organizationId, ctx.org.id), eq(document.status, "signe"), gte(document.signedAt, monthStart))),
    db.select().from(documentTemplate).where(eq(documentTemplate.organizationId, ctx.org.id)).orderBy(documentTemplate.kind, documentTemplate.name),
    sessionOptions(ctx.org.id),
    db.select({ id: learner.sessionId, n: count() }).from(learner).where(and(eq(learner.organizationId, ctx.org.id), inArray(learner.filStep, ACTIVE_STEPS))).groupBy(learner.sessionId),
  ]);
  const st = Object.fromEntries(byStatus.map((s) => [s.status, s.n])) as Record<string, number>;
  const all = byStatus.reduce((a, s) => a + s.n, 0);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const nb = new Map(sessionCounts.map((s) => [s.id, s.n]));
  const genSessions = sessions.filter((s) => s.status !== "terminee").map((s) => ({ id: s.id, name: s.name, learners: nb.get(s.id) ?? 0 }));
  const tplLite = templates.map((t) => ({ id: t.id, name: t.name, kind: t.kind }));
  const missingStandard = STANDARD_TEMPLATES.filter((t) => !templates.some((e) => e.name === t.name)).length;

  const href = (patch: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ vue: vue === "modeles" ? "modeles" : undefined, type, statut, q: q || undefined, ...patch })) if (v !== undefined && v !== "") p.set(k, String(v));
    const s = p.toString();
    return `/app/documents${s ? `?${s}` : ""}`;
  };

  return (
    <div className="col g20">
      <PageHeader
        title="Documents"
        breadcrumb={[{ label: "Pédagogie" }, { label: "Documents" }]}
        subtitle="Convocations, attestations, certificats de réalisation : modèles, génération en masse et suivi des signatures."
        actions={
          <>
            <TemplateButton label="Nouveau modèle" />
            {templates.length ? <GenerateButton templates={tplLite} sessions={genSessions} /> : null}
          </>
        }
      />

      <div className="grid cols-auto">
        <Card><Kpi icon={Files} label="Documents actifs" value={nombre(all - (st.archive ?? 0))} foot={`${nombre(st.archive ?? 0)} archivé${(st.archive ?? 0) > 1 ? "s" : ""}`} /></Card>
        <Card><Kpi icon={FileClock} label="En attente de signature" value={nombre(st.a_signer ?? 0)} foot={st.a_signer ? <Link className="link" href={href({ vue: undefined, statut: "a_signer", page: undefined })}>Voir la liste</Link> : "Rien en attente"} tone={st.a_signer ? "mauve" : undefined} /></Card>
        <Card><Kpi icon={FileCheck2} label="Signés ce mois-ci" value={nombre(signedMonth)} foot={`${nombre(st.signe ?? 0)} signés au total`} tone="emeraude" /></Card>
        <Card><Kpi icon={FileText} label="Modèles" value={templates.length} foot={`${new Set(templates.map((t) => t.kind)).size} types de documents`} /></Card>
      </div>

      <nav className="tabs" aria-label="Vues">
        <Link href="/app/documents" className={cn("tab", vue === "documents" && "on")} aria-current={vue === "documents" ? "page" : undefined}>Documents</Link>
        <Link href="/app/documents?vue=modeles" className={cn("tab", vue === "modeles" && "on")} aria-current={vue === "modeles" ? "page" : undefined}>Modèles <span className="faint">{templates.length}</span></Link>
      </nav>

      {vue === "modeles" ? (
        <>
          {missingStandard ? (
            <div className="alert alert-mauve row between wrap g12">
              <span className="small">{missingStandard} modèle{missingStandard > 1 ? "s" : ""} standard disponible{missingStandard > 1 ? "s" : ""} : convocation, attestation d&apos;assiduité, certificat de réalisation (Qualiopi, indicateur 9).</span>
              <ActionButton action={installStandardTemplates} variant="mauve" icon={<FileText className="i i-sm" />}>Ajouter les modèles standard</ActionButton>
            </div>
          ) : null}
          {templates.length === 0 ? (
            <Card><Empty icon={FileText} title="Aucun modèle" action={<TemplateButton label="Créer un modèle" variant="primary" />}>Rédigez un modèle avec des variables : il sera complété pour chaque apprenant.</Empty></Card>
          ) : (
            <div className="grid cols-auto-l">
              {templates.map((t) => {
                const vars = variablesIn(t.body);
                return (
                  <Card key={t.id} className="col g12">
                    <div className="row between g8">
                      <Badge tone="outline">{DOC_KIND_LABEL[t.kind] ?? t.kind}</Badge>
                      <span className="xs faint">Modifié le {dateCourte(t.updatedAt)}</span>
                    </div>
                    <div className="h3">{t.name}</div>
                    <p className="small muted" style={{ whiteSpace: "pre-wrap", display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{t.body}</p>
                    <div className="row g4 wrap">{vars.map((v) => <span key={v} className="chip xs mono">{v}</span>)}</div>
                    <div className="row g6" style={{ marginTop: "auto" }}>
                      <GenerateButton templates={tplLite} sessions={genSessions} presetTemplateId={t.id} label="Générer" variant="default" />
                      <TemplateButton tpl={{ id: t.id, kind: t.kind, name: t.name, body: t.body }} label="Modifier" variant="ghost" />
                      <span className="grow" />
                      <ActionButton action={deleteTemplate.bind(null, t.id)} variant="ghost" iconOnly title={`Supprimer « ${t.name} »`} icon={<Trash2 className="i i-sm" />}
                        confirm={{ title: "Supprimer ce modèle ?", body: "Les documents déjà générés à partir de ce modèle sont conservés.", label: "Supprimer", danger: true }} />
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <Card flush>
          <div className="row between wrap g12" style={{ padding: 16, borderBottom: "1px solid var(--line-2)" }}>
            <form method="get" action="/app/documents" className="row g8 wrap">
              <div className="input-wrap" style={{ width: 240 }}>
                <Search className="i i-sm" aria-hidden="true" />
                <input name="q" className="input" placeholder="Titre ou apprenant…" defaultValue={q} aria-label="Rechercher" />
              </div>
              <select name="type" className="select" defaultValue={type ?? ""} aria-label="Type" style={{ width: 200 }}>
                <option value="">Tous les types</option>
                {DOC_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
              </select>
              <select name="statut" className="select" defaultValue={statut ?? ""} aria-label="Statut" style={{ width: 170 }}>
                <option value="">Actifs (hors archives)</option>
                {STATUSES.map((s) => <option key={s} value={s}>{DOC_STATUS_LABEL[s]}</option>)}
              </select>
              <button type="submit" className="btn">Filtrer</button>
              {type || statut || q ? <Link href="/app/documents" className="btn btn-ghost">Effacer</Link> : null}
            </form>
            <BulkBar />
          </div>
          {docs.length === 0 ? (
            <Empty icon={Files} title="Aucun document" action={templates.length ? <GenerateButton templates={tplLite} sessions={genSessions} /> : <TemplateButton label="Créer un modèle" variant="primary" />}>
              {type || statut || q ? "Aucun document ne correspond à ces filtres." : "Générez des documents à partir d'un modèle."}
            </Empty>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr><th aria-label="Sélection" style={{ width: 36 }} /><th>Document</th><th>Type</th><th>Créé le</th><th>Statut</th><th className="r">Actions</th></tr>
                </thead>
                <tbody>
                  {docs.map(({ d, firstName, lastName }) => {
                    const pdf = d.url ?? `/app/documents/${d.id}/pdf`;
                    const official = d.kind === "pv" || d.kind === "releve";
                    return (
                      <tr key={d.id}>
                        <td><input type="checkbox" name="ids" value={d.id} form="bulk-docs" aria-label={`Sélectionner ${d.title}`} /></td>
                        <td style={{ whiteSpace: "normal", minWidth: 260 }}>
                          <a href={pdf} target="_blank" rel="noreferrer" className="strong link">{d.title}</a>
                          <div className="xs faint">{firstName ? fullName({ firstName, lastName }) : "Document de l'espace"}{d.signedAt ? ` · signé le ${dateCourte(d.signedAt)}` : ""}</div>
                        </td>
                        <td className="small">{DOC_KIND_LABEL[d.kind] ?? d.kind}</td>
                        <td className="small num">{dateCourte(d.createdAt)}</td>
                        <td><StatusBadge status={d.status} label={DOC_STATUS_LABEL[d.status] ?? d.status} /></td>
                        <td className="r">
                          <div className="row g4" style={{ justifyContent: "flex-end" }}>
                            <a className="btn btn-ghost btn-sm btn-icon" href={pdf} target="_blank" rel="noreferrer" title="Ouvrir le PDF" aria-label={`Ouvrir ${d.title}`}><Download className="i i-sm" /></a>
                            {d.status === "genere" && !official ? <ActionButton action={setDocumentStatus.bind(null, d.id, "a_signer")} variant="ghost" iconOnly title="Demander la signature" icon={<PenLine className="i i-sm" />} /> : null}
                            {d.status === "a_signer" ? <ActionButton action={setDocumentStatus.bind(null, d.id, "signe")} variant="ghost" iconOnly title="Marquer comme signé" icon={<FileCheck2 className="i i-sm" />} /> : null}
                            {d.status !== "archive" ? <ActionButton action={setDocumentStatus.bind(null, d.id, "archive")} variant="ghost" iconOnly title="Archiver" icon={<Archive className="i i-sm" />} /> : (
                              <ActionButton action={setDocumentStatus.bind(null, d.id, official ? "signe" : "genere")} variant="ghost" iconOnly title="Restaurer" icon={<ArchiveRestore className="i i-sm" />} />
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="row between wrap g8" style={{ padding: "12px 16px", borderTop: "1px solid var(--line-2)" }}>
            <span className="xs faint">{nombre(total)} document{total > 1 ? "s" : ""}{pages > 1 ? ` · page ${page} sur ${pages}` : ""}</span>
            {pages > 1 ? (
              <div className="row g6">
                <Link aria-disabled={page <= 1} className={buttonClass("default", "sm", page <= 1 ? "is-disabled" : undefined)} style={page <= 1 ? { pointerEvents: "none", opacity: 0.5 } : undefined} href={href({ page: page - 1 })}><ChevronLeft className="i i-sm" />Précédente</Link>
                <Link aria-disabled={page >= pages} className={buttonClass("default", "sm")} style={page >= pages ? { pointerEvents: "none", opacity: 0.5 } : undefined} href={href({ page: page + 1 })}>Suivante<ChevronRight className="i i-sm" /></Link>
              </div>
            ) : null}
          </div>
        </Card>
      )}
    </div>
  );
}
