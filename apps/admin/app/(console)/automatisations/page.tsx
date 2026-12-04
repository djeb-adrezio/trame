import { and, auditLog, count, db, eq, gte, ilike, licence } from "@trame/db";
import { configuredServices, env } from "@trame/env";
import { dateHeure, depuis, nombre } from "@trame/core";
import { Alert, Badge, Empty } from "@trame/ui";
import { Building2, ChevronRight, CloudLightning, CreditCard, Database, Eye, History, KeyRound, Mail, UserPlus, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { KpiCard, PageHeader, SectionTitle, str } from "@/components/page";
import { ActionSwitch, ConfirmButton, FormModal } from "@/components/ui";
import { can, requireConsole } from "@/lib/session";
import { runRule, setRuleDelay, setRuleEnabled } from "./actions";
import { computeTargets, history, isRuleKey, loadRules, RULE_BY_KEY, type TargetAction } from "./rules";

export const metadata: Metadata = { title: "Automatisations" };
export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<TargetAction, { label: string; tone: "roi" | "rouge" | "mauve" | "outline" }> = {
  email: { label: "E-mail", tone: "roi" },
  suspend: { label: "Suspension", tone: "rouge" },
  readonly: { label: "Lecture seule", tone: "mauve" },
  info: { label: "À l’activation", tone: "outline" },
};

type Q = Record<string, string | string[] | undefined>;

export default async function AutomatisationsPage({ searchParams }: { searchParams: Promise<Q> }) {
  const ctx = await requireConsole();
  const writable = can(ctx.role, "write");
  const sp = await searchParams;
  const now = new Date();
  const ago30 = new Date(now.getTime() - 30 * 86_400_000);

  const rules = await loadRules();
  const [sims, hist, runs30, [pendingAuto]] = await Promise.all([
    Promise.all(rules.map((r) => computeTargets(r.key, rules, now))),
    history(25),
    db.select({ action: auditLog.action, result: auditLog.result, meta: auditLog.meta }).from(auditLog)
      .where(and(ilike(auditLog.action, "Automatisation%"), gte(auditLog.createdAt, ago30))),
    db.select({ n: count() }).from(licence).where(and(eq(licence.status, "non_activee"), eq(licence.autoCreateTenant, true))),
  ]);

  const stats = new Map<string, { runs: number; ok: number; last: Date | null }>();
  for (const r of runs30) {
    const meta = (r.meta ?? {}) as { rule?: string; kind?: string };
    if (!meta.rule || meta.kind !== "execution") continue;
    const s = stats.get(meta.rule) ?? { runs: 0, ok: 0, last: null };
    s.runs++;
    if (r.result === "ok") s.ok++;
    stats.set(meta.rule, s);
  }
  const lastRun = new Map<string, Date>();
  for (const h of hist) {
    const meta = (h.meta ?? {}) as { rule?: string; kind?: string };
    if (meta.rule && meta.kind === "execution" && !lastRun.has(meta.rule)) lastRun.set(meta.rule, h.createdAt);
  }

  const activeCount = rules.filter((r) => r.enabled).length;
  const targetsToday = rules.reduce((a, r, i) => a + (r.runnable && r.enabled ? sims[i]!.targets.length : 0), 0);
  const execs30 = [...stats.values()].reduce((a, s) => a + s.runs, 0);
  const ok30 = [...stats.values()].reduce((a, s) => a + s.ok, 0);

  const simKey = str(sp.simuler);
  const simIndex = isRuleKey(simKey) ? rules.findIndex((r) => r.key === simKey) : -1;
  const sim = simIndex >= 0 ? { rule: rules[simIndex]!, data: sims[simIndex]! } : null;

  const creation = rules.find((r) => r.key === "auto_creation_espace_licence")!;
  const services = configuredServices();
  const flow = [
    { kind: "Déclencheur", title: "Activation d’une clé", sub: "Application desktop ou web", icon: KeyRound, cls: "ic-soft-roi", border: "var(--roi-line)" },
    { kind: "Action", title: "Créer l’espace", sub: "Mutualisé · plan de la licence", icon: Building2, cls: "ic-soft", border: "var(--line)" },
    { kind: "Action", title: "Rattacher la licence", sub: "Sièges, postes desktop, expiration", icon: KeyRound, cls: "ic-soft", border: "var(--line)" },
    { kind: "Action", title: "Inviter le gérant", sub: services.resend ? "E-mail Resend + lien de connexion" : "E-mail (boîte locale en développement)", icon: UserPlus, cls: "ic-soft", border: "var(--line)" },
    { kind: "Suivi", title: "Journal d’audit", sub: "Chaque étape est tracée", icon: History, cls: "ic-soft-emeraude", border: "var(--emeraude-line)" },
  ];

  return (
    <>
      <PageHeader
        eyebrow="Clients"
        title="Automatisations"
        description="Relancer les impayés, suspendre, prévenir de la fin d’essai, créer les espaces à l’activation des licences. Chaque exécution est tracée dans le journal d’audit."
        actions={<a className="btn btn-sm" href="#historique"><History className="i i-sm" />Historique</a>}
      />

      {!writable ? <Alert tone="roi" title="Lecture seule">Votre rôle (support) permet de consulter et de simuler les règles, pas de les modifier ni de les exécuter.</Alert> : null}

      <div className="grid cols-auto-s">
        <KpiCard label="Règles actives" value={<>{activeCount} <span className="muted" style={{ fontSize: 16 }}>/ {rules.length}</span></>} foot={activeCount === rules.length ? "Toutes les règles sont actives" : `${rules.length - activeCount} désactivée${rules.length - activeCount > 1 ? "s" : ""}`} />
        <KpiCard label="Cibles aujourd’hui" value={nombre(targetsToday)} tone={targetsToday ? "roi" : undefined} foot="Sur les règles actives exécutables" />
        <KpiCard label="Exécutions (30 j)" value={nombre(execs30)} foot={execs30 ? `${Math.round((ok30 / execs30) * 100)} % de succès` : "Aucune exécution récente"} tone={execs30 && ok30 < execs30 ? "rouge" : undefined} />
        <KpiCard label="Licences en attente" value={nombre(pendingAuto!.n)} foot="Créeront leur espace à l’activation" />
      </div>

      <div className="card" style={{ gap: 18 }}>
        <SectionTitle
          title="Flux · Activation d’une licence → espace prêt à l’emploi"
          sub={`${nombre(pendingAuto!.n)} clé${pendingAuto!.n > 1 ? "s" : ""} en attente avec création automatique de l’espace`}
          right={<Badge tone={creation.enabled ? "emeraude" : "outline"} dot>{creation.enabled ? "Actif" : "Désactivé"}</Badge>}
        />
        <ol className="row g8 wrap" style={{ alignItems: "stretch", listStyle: "none", margin: 0, padding: 0 }}>
          {flow.map((f, i) => {
            const Icon = f.icon;
            return (
              <li key={f.title} className="row g8" style={{ flex: "1 1 170px", alignItems: "center" }}>
                <div className="card card-tight grow" style={{ gap: 8, borderColor: f.border, opacity: creation.enabled ? 1 : 0.6 }}>
                  <span className={`ic-box ${f.cls}`}><Icon className="i i-sm" /></span>
                  <span className="eyebrow">{f.kind}</span>
                  <span className="small strong">{f.title}</span>
                  <span className="xs muted">{f.sub}</span>
                </div>
                {i < flow.length - 1 ? <ChevronRight className="i i-sm faint" aria-hidden /> : null}
              </li>
            );
          })}
        </ol>
      </div>

      <div className="card card-flush">
        <div className="card-h" style={{ padding: "16px 20px" }}>
          <h2 className="h3">Règles</h2>
          <span className="small muted">{rules.length} règles · {activeCount === rules.length ? "toutes actives" : `${activeCount} active${activeCount > 1 ? "s" : ""}`}</span>
        </div>
        <div className="table-wrap">
          <table className="table">
            <caption className="sr-only">Règles automatiques</caption>
            <thead><tr><th scope="col">Règle</th><th scope="col">Déclencheur</th><th scope="col">Actions</th><th scope="col" className="r">Cibles aujourd’hui</th><th scope="col" className="r">Exécutions 30 j</th><th scope="col">Active</th><th scope="col"><span className="sr-only">Commandes</span></th></tr></thead>
            <tbody>
              {rules.map((r, i) => {
                const s = stats.get(r.key);
                const last = lastRun.get(r.key);
                const n = sims[i]!.targets.length;
                return (
                  <tr key={r.key} className={sim?.rule.key === r.key ? "sel" : undefined}>
                    <td>
                      <div className="col g2">
                        <span className="strong">{r.name}</span>
                        <span className="xs faint">{!r.runnable ? "Se déclenche à chaque activation" : last ? `Dernière exécution ${depuis(last, now)}` : "Jamais exécutée à la demande"}</span>
                      </div>
                    </td>
                    <td><Badge tone="outline">{r.trigger(r.delayDays)}</Badge></td>
                    <td className="muted small" style={{ whiteSpace: "normal", minWidth: 200 }}>{r.actions}</td>
                    <td className="r num">{n ? <span className="strong">{n}</span> : <span className="faint">0</span>}</td>
                    <td className="r num">{s ? <>{s.runs}{s.ok < s.runs ? <span className="xs c-rouge"> · {s.runs - s.ok} échec{s.runs - s.ok > 1 ? "s" : ""}</span> : null}</> : <span className="faint">—</span>}</td>
                    <td><ActionSwitch on={r.enabled} action={setRuleEnabled.bind(null, r.key)} label={`Activer la règle ${r.name}`} disabled={!writable} /></td>
                    <td className="r">
                      <div className="row g4" style={{ justifyContent: "flex-end" }}>
                        <Link className="btn btn-sm" href={`/automatisations?simuler=${r.key}#simulation`} scroll={false} aria-label={`Simuler la règle ${r.name}`}><Eye className="i i-sm" />Simuler</Link>
                        {writable && r.delay ? (
                          <FormModal trigger={<>Délai<span className="sr-only"> de la règle {r.name}</span></>} title={`Délai · ${r.name}`} description={r.delay.help} action={setRuleDelay.bind(null, r.key)} submitLabel="Enregistrer" width={440}>
                            <div className="field">
                              <label className="label" htmlFor={`delai-${r.key}`}>{r.delay.label}</label>
                              <input id={`delai-${r.key}`} name="delai" type="number" className="input num" min={r.delay.min} max={r.delay.max} defaultValue={r.delayDays} required />
                              <span className="hint">Entre {r.delay.min} et {r.delay.max} jours · actuellement {r.trigger(r.delayDays)}</span>
                            </div>
                          </FormModal>
                        ) : null}
                        {writable && r.runnable ? (
                          <ConfirmButton action={runRule.bind(null, r.key)} ariaLabel={`Exécuter la règle ${r.name}`} variant="primary" confirmVariant={r.key === "auto_suspension_impayes" ? "danger" : "primary"} disabled={!r.enabled}
                            title={`Exécuter « ${r.name} » maintenant ?`} confirmLabel={n ? `Exécuter sur ${n} cible${n > 1 ? "s" : ""}` : "Exécuter"}
                            typeToConfirm={r.key === "auto_suspension_impayes" && n ? "SUSPENDRE" : undefined}
                            body={n ? `${n} cible${n > 1 ? "s" : ""} aujourd’hui : ${sims[i]!.targets.slice(0, 4).map((t) => t.orgName).join(", ")}${n > 4 ? "…" : ""}. Les e-mails partent réellement et l’action est tracée. Simulez d’abord en cas de doute.` : "Aucune cible aujourd’hui : l’exécution sera seulement tracée."}>
                            Exécuter
                          </ConfirmButton>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {sim ? (
        <div className="card card-flush" id="simulation" style={{ scrollMarginTop: 80 }}>
          <div className="card-h" style={{ padding: "16px 20px" }}>
            <div className="col g2">
              <h2 className="h3">Simulation · {sim.rule.name}</h2>
              <span className="small muted">Aperçu en lecture seule au {dateHeure(now)} : rien n’est envoyé ni modifié.{!sim.rule.enabled ? " La règle est désactivée." : ""}</span>
            </div>
            <Link className="btn btn-sm btn-ghost" href="/automatisations" scroll={false} aria-label="Fermer la simulation"><X className="i i-sm" />Fermer</Link>
          </div>
          {sim.data.targets.length ? (
            <div className="table-wrap">
              <table className="table">
                <caption className="sr-only">Cibles de la règle {sim.rule.name}</caption>
                <thead><tr><th scope="col">Espace</th><th scope="col">Objet</th><th scope="col">Détail</th><th scope="col">Action prévue</th><th scope="col">Destinataire</th></tr></thead>
                <tbody>
                  {sim.data.targets.map((t) => (
                    <tr key={t.ref}>
                      <td className="strong">{t.organizationId ? <Link href={`/espaces/${t.organizationId}`}>{t.orgName}</Link> : <span className="faint">{t.orgName}</span>}</td>
                      <td className={t.subject.startsWith("Clé ") ? "mono small" : "small"}>{t.subject}</td>
                      <td className="small muted">{t.detail || "—"}</td>
                      <td><Badge tone={ACTION_LABEL[t.action].tone}>{ACTION_LABEL[t.action].label}</Badge></td>
                      <td className="small">{t.action === "info" ? <span className="faint">—</span> : t.email ?? <span className="c-rouge">Aucun contact</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div style={{ padding: 20 }}><Empty icon={Eye} title="Aucune cible aujourd’hui">Si la règle s’exécutait maintenant, elle ne ferait rien.</Empty></div>
          )}
          {sim.data.skipped.length ? (
            <div className="col g6" style={{ padding: "14px 20px", borderTop: "1px solid var(--line)" }}>
              <span className="small strong">Écartés ({sim.data.skipped.length})</span>
              <ul className="col g4" style={{ margin: 0, paddingLeft: 18 }}>
                {sim.data.skipped.map((s, k) => <li key={k} className="xs muted">{s.label} — {s.reason}</li>)}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="split">
        <div className="card" id="historique" style={{ scrollMarginTop: 80 }}>
          <SectionTitle title="Historique" sub="Exécutions et changements de configuration" right={<Link className="small" href="/securite">Journal d’audit</Link>} />
          {hist.length ? (
            <div className="list">
              {hist.map((h) => {
                const meta = (h.meta ?? {}) as { rule?: string; kind?: string; detail?: string; from?: number; to?: number };
                const rule = meta.rule && isRuleKey(meta.rule) ? RULE_BY_KEY.get(meta.rule) : null;
                const config = meta.kind === "config";
                return (
                  <div key={h.id} className="list-item" style={{ alignItems: "flex-start" }}>
                    <Badge tone={config ? "outline" : h.result === "ok" ? "emeraude" : "rouge"}>{config ? "Réglage" : h.result === "ok" ? "Succès" : h.result === "bloque" ? "Bloqué" : "Échec"}</Badge>
                    <div className="grow col g2" style={{ minWidth: 0 }}>
                      <p className="small strong">{h.action.replace(/^Automatisation · /, "").replace(/^./, (c) => c.toUpperCase())}{h.target ? ` — ${h.target}` : ""}</p>
                      <p className="xs muted">{dateHeure(h.createdAt)} · {h.actorLabel}{rule && !config ? ` · ${rule.name}` : ""}{meta.detail ? ` · ${meta.detail}` : ""}{config && meta.from !== undefined ? ` · ${meta.from} j → ${meta.to} j` : ""}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <Empty icon={History} title="Aucune exécution">Les exécutions et les changements de réglage apparaîtront ici.</Empty>
          )}
        </div>

        <div className="card">
          <SectionTitle title="Connexions" sub="Services utilisés par les automatisations" />
          <div className="list">
            <Service icon={Mail} name="Resend" sub="Envoi des relances et rappels" ok={services.resend} offLabel={env.isProduction ? "Non configuré" : "Boîte locale (dév.)"} />
            <Service icon={CreditCard} name="Stripe" sub="Paiements et factures en ligne" ok={services.stripe} offLabel="Non configuré" extra={services.stripe && env.stripeTestMode ? "Mode test" : undefined} />
            <Service icon={Database} name="Neon" sub={services.neonApi ? "Base et création de projets dédiés via l’API" : "Base de données"} ok={services.neon} offLabel="Base locale" />
            <Service icon={CloudLightning} name="Vigilance cyclonique" sub="Bandeau d’alerte géré dans Sécurité" ok={true} okLabel="Manuel" tone="roi" />
          </div>
        </div>
      </div>
    </>
  );
}

function Service({ icon: Icon, name, sub, ok, offLabel = "Non configuré", okLabel = "Opérationnel", extra, tone }: {
  icon: React.ComponentType<{ className?: string }>; name: string; sub: string; ok: boolean; offLabel?: string; okLabel?: string; extra?: string; tone?: "roi";
}) {
  return (
    <div className="list-item">
      <span className={`ic-box ${ok ? "ic-soft" : "ic-soft-rouge"}`}><Icon className="i i-sm" /></span>
      <div className="grow"><p className="small strong">{name}</p><p className="xs muted">{sub}</p></div>
      {extra ? <Badge tone="mauve">{extra}</Badge> : null}
      <Badge tone={ok ? tone ?? "emeraude" : "outline"}>{ok ? okLabel : offLabel}</Badge>
    </div>
  );
}
