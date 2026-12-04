"use client";
import { Button, cn } from "@trame/ui";
import { Bell, CalendarClock, Save, Search, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useMemo, useState, useTransition, type FormEvent } from "react";
import type { Result } from "@/components/ui";
import { useToast } from "@/components/toast";
import { ANNOUNCEMENT_KIND, planLabel, TYPE_SHORT } from "@/lib/labels";
import { estimate, type AnnouncementTarget, type TargetTenant } from "./target";

type Initial = { id: string; title: string; body: string; kind: string; channels: string[]; target: AnnouncementTarget; scheduledAt: string | null };

const KINDS = ["nouveaute", "maintenance", "alerte", "commercial"] as const;
const PLANS = ["essai", "essentiel", "pro", "reseau"] as const;
const TYPES = ["cfa", "of", "cfa_of"] as const;
const CHANNELS = [
  { value: "bandeau", label: "Bandeau dans le web et le desktop" },
  { value: "push", label: "Notification push mobile" },
  { value: "email", label: "E-mail via Resend" },
] as const;

/** Palette du bandeau de l'app web, par type et par thème. */
const BANNER: Record<string, { light: [string, string, string, string]; dark: [string, string, string, string]; badge: string }> = {
  // fond, bordure, texte, pastille
  nouveaute: { light: ["#F5F0FF", "#DDD0FB", "#5B21B6", "#6D28D9"], dark: ["#1E1533", "#3B2A66", "#C4B5FD", "#7C3AED"], badge: "Nouveau" },
  maintenance: { light: ["#EFF4FF", "#C7D7FE", "#1D4ED8", "#2563EB"], dark: ["#0F1B33", "#1E3A6E", "#93B4FD", "#2563EB"], badge: "Maintenance" },
  alerte: { light: ["#FEF2F2", "#FECACA", "#B91C1C", "#DC2626"], dark: ["#2A1212", "#5C1F1F", "#FCA5A5", "#DC2626"], badge: "Alerte" },
  commercial: { light: ["#F4F4F5", "#E4E4E7", "#18181B", "#0A0A0B"], dark: ["#18181B", "#2E2E33", "#E4E4E7", "#3F3F46"], badge: "Offre" },
};

/** Valeur « datetime-local » à l'heure de La Réunion (UTC+4). */
function toReunionLocal(iso: string) {
  return new Date(new Date(iso).getTime() + 4 * 3_600_000).toISOString().slice(0, 16);
}

export function Composer({ action, tenants, initial, defaultSchedule, readOnly }: {
  action: (fd: FormData) => Promise<Result>; tenants: TargetTenant[]; initial?: Initial | null; defaultSchedule: string; readOnly?: boolean;
}) {
  const id = useId();
  const router = useRouter();
  const toast = useToast();
  const [pending, start] = useTransition();
  const t0 = initial?.target ?? {};
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [kind, setKind] = useState(initial?.kind ?? "nouveaute");
  const [channels, setChannels] = useState<string[]>(initial?.channels ?? ["bandeau"]);
  const [mode, setMode] = useState<"tous" | "segment" | "espaces">(t0.orgIds?.length ? "espaces" : t0.plans?.length || t0.types?.length ? "segment" : "tous");
  const [plans, setPlans] = useState<string[]>(t0.plans ?? []);
  const [types, setTypes] = useState<string[]>(t0.types ?? []);
  const [orgIds, setOrgIds] = useState<string[]>(t0.orgIds ?? []);
  const [orgQuery, setOrgQuery] = useState("");
  const [when, setWhen] = useState<"programmer" | "maintenant">("programmer");
  const [scheduledAt, setScheduledAt] = useState(initial?.scheduledAt ? toReunionLocal(initial.scheduledAt) : defaultSchedule);
  const [theme, setTheme] = useState<"light" | "dark">("light");

  const target: AnnouncementTarget = mode === "espaces" ? { orgIds } : mode === "segment" ? { plans, types } : {};
  const est = useMemo(() => estimate(tenants, target), [tenants, mode, plans, types, orgIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const visibleOrgs = tenants.filter((t) => !orgQuery || t.name.toLowerCase().includes(orgQuery.toLowerCase()));

  const reset = () => {
    setTitle(""); setBody(""); setKind("nouveaute"); setChannels(["bandeau"]); setMode("tous"); setPlans([]); setTypes([]); setOrgIds([]); setWhen("programmer"); setScheduledAt(defaultSchedule);
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const fd = new FormData(e.currentTarget, submitter);
    start(async () => {
      const r = await action(fd);
      toast.result(r);
      if (r.ok) {
        if (initial) router.push("/communication");
        else { reset(); router.refresh(); }
      }
    });
  };

  const palette = BANNER[kind] ?? BANNER.nouveaute!;
  const [bg, border, fg, badgeBg] = palette[theme];
  const shell = theme === "light" ? { bg: "#FAFAFA", card: "#FFFFFF", line: "#E4E4E7" } : { bg: "#0B0B0D", card: "#151518", line: "#26262B" };
  const firstSentence = body.split(/(?<=[.!?])\s/)[0] ?? "";

  return (
    <div className="split">
      <form className="card" style={{ gap: 16 }} onSubmit={onSubmit} aria-labelledby={`${id}-h`}>
        <div className="card-h">
          <h2 className="h3" id={`${id}-h`}>{initial ? "Modifier l’annonce" : "Rédiger une annonce"}</h2>
          {initial ? <a className="btn btn-sm btn-ghost" href="/communication"><X className="i i-sm" />Annuler</a> : null}
        </div>
        {initial ? <input type="hidden" name="id" value={initial.id} /> : null}
        <fieldset disabled={readOnly || pending} className="col g16" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <div className="field">
            <label className="label" htmlFor={`${id}-t`}>Titre</label>
            <input id={`${id}-t`} name="title" className="input" required minLength={3} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex. Nouveau : signature du livret sur mobile" />
          </div>
          <div className="field">
            <label className="label" htmlFor={`${id}-b`}>Message</label>
            <textarea id={`${id}-b`} name="body" className="textarea" required minLength={3} maxLength={1000} rows={4} value={body} onChange={(e) => setBody(e.target.value)} aria-describedby={`${id}-bh`} />
            <span className="hint" id={`${id}-bh`}>{body.length} / 1 000 caractères · la première phrase s’affiche dans le bandeau</span>
          </div>

          <div className="field" role="radiogroup" aria-label="Type d’annonce">
            <span className="label">Type</span>
            <input type="hidden" name="kind" value={kind} />
            <div className="row g8 wrap">
              {KINDS.map((k) => (
                <button key={k} type="button" role="radio" aria-checked={kind === k} className={cn("chip", kind === k && "on")} onClick={() => setKind(k)}>{ANNOUNCEMENT_KIND[k]}</button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="label" id={`${id}-dest`}>Destinataires</span>
            <input type="hidden" name="mode" value={mode} />
            <div className="row g8 wrap" role="radiogroup" aria-labelledby={`${id}-dest`}>
              {([["tous", "Tous les espaces"], ["segment", "Par offre et type"], ["espaces", "Espaces choisis…"]] as const).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={mode === v} className={cn("chip", mode === v && "on")} onClick={() => setMode(v)}>{l}</button>
              ))}
            </div>
            {mode === "segment" ? (
              <div className="card-sunk col g10" style={{ marginTop: 6 }}>
                <div className="col g6">
                  <span className="xs muted">Offres (aucune = toutes)</span>
                  <div className="row g6 wrap">
                    {PLANS.map((p) => (
                      <label key={p} className={cn("chip", plans.includes(p) && "on")} style={{ cursor: "pointer" }}>
                        <input type="checkbox" name="plans" value={p} checked={plans.includes(p)} onChange={() => toggle(plans, setPlans, p)} className="sr-only" />{planLabel(p)}
                      </label>
                    ))}
                  </div>
                </div>
                <div className="col g6">
                  <span className="xs muted">Types d’espace (aucun = tous)</span>
                  <div className="row g6 wrap">
                    {TYPES.map((t) => (
                      <label key={t} className={cn("chip", types.includes(t) && "on")} style={{ cursor: "pointer" }}>
                        <input type="checkbox" name="types" value={t} checked={types.includes(t)} onChange={() => toggle(types, setTypes, t)} className="sr-only" />{TYPE_SHORT[t]}
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            ) : null}
            {mode === "espaces" ? (
              <div className="card-sunk col g8" style={{ marginTop: 6 }}>
                <div className="input-wrap">
                  <Search className="i i-sm" />
                  <input className="input" value={orgQuery} onChange={(e) => setOrgQuery(e.target.value)} placeholder="Rechercher un espace" aria-label="Rechercher un espace" style={{ height: 34 }} />
                </div>
                <div className="col g4" style={{ maxHeight: 180, overflowY: "auto" }}>
                  {visibleOrgs.length ? visibleOrgs.map((t) => (
                    <label key={t.id} className="check" style={{ justifyContent: "space-between", padding: "4px 2px" }}>
                      <span className="row g8"><input type="checkbox" name="orgIds" value={t.id} checked={orgIds.includes(t.id)} onChange={() => toggle(orgIds, setOrgIds, t.id)} />{t.name}</span>
                      <span className="xs faint">{planLabel(t.plan)} · {TYPE_SHORT[t.type] ?? t.type}{t.status === "suspendu" ? " · suspendu" : ""}</span>
                    </label>
                  )) : <span className="xs muted">Aucun espace ne correspond.</span>}
                </div>
                {/* Garde les espaces cochés hors du filtre de recherche */}
                {orgIds.filter((o) => !visibleOrgs.some((t) => t.id === o)).map((o) => <input key={o} type="hidden" name="orgIds" value={o} />)}
              </div>
            ) : null}
            <span className="hint" aria-live="polite">
              {est.spaces ? `${est.spaces} espace${est.spaces > 1 ? "s" : ""} · équipes administratives (${est.people} personne${est.people > 1 ? "s" : ""})` : "Aucun espace visé"} · hors espaces suspendus
            </span>
          </div>

          <div className="field">
            <span className="label">Canaux</span>
            <div className="col g8">
              {CHANNELS.map((c) => {
                const on = channels.includes(c.value);
                return (
                  <div key={c.value} className="row between card-sunk" style={{ padding: "10px 14px" }}>
                    <span className="small" id={`${id}-ch-${c.value}`}>{c.label}</span>
                    {on ? <input type="hidden" name="channels" value={c.value} /> : null}
                    <button type="button" role="switch" aria-checked={on} aria-labelledby={`${id}-ch-${c.value}`} className={cn("switch", on && "on")} style={{ cursor: "pointer" }}
                      onClick={() => setChannels(on ? channels.filter((x) => x !== c.value) : [...channels, c.value])} />
                  </div>
                );
              })}
            </div>
          </div>

          <div className="row g8 wrap" style={{ alignItems: "flex-end" }}>
            <div className="field" style={{ flex: "1 1 180px" }}>
              <label className="label" htmlFor={`${id}-w`}>Envoi</label>
              <select id={`${id}-w`} className="select" value={when} onChange={(e) => setWhen(e.target.value as "programmer" | "maintenant")}>
                <option value="programmer">Programmer</option>
                <option value="maintenant">Maintenant</option>
              </select>
            </div>
            {when === "programmer" ? (
              <div className="field" style={{ flex: "1 1 200px" }}>
                <label className="label" htmlFor={`${id}-d`}>Date et heure (UTC+4)</label>
                <input id={`${id}-d`} name="scheduledAt" type="datetime-local" className="input" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} required />
              </div>
            ) : null}
          </div>
        </fieldset>

        <div className="row g8 wrap" style={{ justifyContent: "flex-end" }}>
          {readOnly ? <span className="small muted grow">Lecture seule : votre rôle ne permet pas de publier d’annonce.</span> : null}
          <Button type="submit" name="intent" value="brouillon" icon={Save} disabled={readOnly || pending || !channels.length} loading={pending}>Enregistrer le brouillon</Button>
          <Button type="submit" name="intent" value={when} variant="primary" icon={when === "maintenant" ? Send : CalendarClock} disabled={readOnly || pending || !channels.length || !est.spaces} loading={pending}>
            {when === "maintenant" ? "Envoyer maintenant" : "Programmer"}
          </Button>
        </div>
      </form>

      <div className="col g16">
        <div className="card" style={{ gap: 14 }}>
          <div className="card-h">
            <h2 className="h3">Aperçu · application web</h2>
            <div className="seg" role="group" aria-label="Thème de l’aperçu">
              <button type="button" className={cn(theme === "light" && "on")} aria-pressed={theme === "light"} onClick={() => setTheme("light")}>Clair</button>
              <button type="button" className={cn(theme === "dark" && "on")} aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}>Sombre</button>
            </div>
          </div>
          <div className="col" style={{ borderRadius: 12, overflow: "hidden", border: "1px solid var(--line)", background: shell.bg }} role="region" aria-label="Aperçu du bandeau dans l’application web">
            {channels.includes("bandeau") ? (
              <div className="row g10" style={{ background: bg, borderBottom: `1px solid ${border}`, padding: "10px 14px", color: fg, alignItems: "center" }}>
                <span className="badge" style={{ background: badgeBg, color: "#fff", border: 0 }}>{palette.badge}</span>
                <span className="small grow" style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  <span className="strong">{title || "Titre de l’annonce"}</span>{firstSentence ? ` ${firstSentence}` : ""}
                </span>
                <span className="small strong" style={{ color: fg }}>Découvrir</span>
                <X className="i i-sm" style={{ color: fg, opacity: 0.6 }} aria-hidden />
              </div>
            ) : (
              <div className="xs" style={{ padding: "10px 14px", color: theme === "light" ? "#6B6B73" : "#8A8A93", borderBottom: `1px solid ${shell.line}` }}>Le canal « Bandeau » est désactivé : rien ne s’affiche dans l’application.</div>
            )}
            <div className="row" style={{ padding: 16, gap: 12 }}>
              <div style={{ width: 110, height: 130, borderRadius: 8, background: shell.card, border: `1px solid ${shell.line}`, flex: "none" }} />
              <div className="col g8 grow">
                <div style={{ height: 14, width: "40%", background: shell.line, borderRadius: 4 }} />
                <div style={{ height: 52, background: shell.card, border: `1px solid ${shell.line}`, borderRadius: 8 }} />
                <div style={{ height: 52, background: shell.card, border: `1px solid ${shell.line}`, borderRadius: 8 }} />
              </div>
            </div>
          </div>
        </div>

        {channels.includes("push") ? (
          <div className="card" style={{ gap: 14 }}>
            <h2 className="h3">Aperçu · notification mobile</h2>
            <div className="row g10" style={{ borderRadius: 14, background: "var(--bg-2)", border: "1px solid var(--line)", padding: 12, alignItems: "flex-start" }}>
              <span className="ic-box ic-soft" style={{ width: 30, height: 30, borderRadius: 8 }}><Bell className="i i-sm" /></span>
              <div className="col g2 grow" style={{ minWidth: 0 }}>
                <div className="row between"><span className="xs strong">trame</span><span className="xs faint">maintenant</span></div>
                <span className="small strong truncate">{title || "Titre de l’annonce"}</span>
                <span className="xs muted" style={{ display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{body || "Le message s’affiche ici."}</span>
              </div>
            </div>
          </div>
        ) : null}

        {channels.includes("email") ? (
          <div className="card" style={{ gap: 14 }}>
            <h2 className="h3">Aperçu · e-mail</h2>
            <div className="col g12" style={{ borderRadius: 12, border: "1px solid var(--line)", background: "#FFFFFF", color: "#0A0A0B", padding: 24 }}>
              <div className="row g8">
                <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#0A0A0B" /><path d="M9 10.5H23M16 10.5V18.6C16 21.4 17.6 23 20.4 23" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /><circle cx="23.7" cy="23" r="2.1" fill="#8B5CF6" /></svg>
                <span className="logo-word" style={{ fontSize: 16, color: "#0A0A0B" }}>trame</span>
              </div>
              <p className="strong" style={{ fontSize: 17 }}>{title || "Titre de l’annonce"}</p>
              <p className="small" style={{ color: "#52525B", whiteSpace: "pre-wrap" }}>{body || "Le message s’affiche ici."}</p>
              <span className="btn btn-sm" style={{ alignSelf: "flex-start", background: "#0A0A0B", color: "#FFFFFF", borderColor: "#0A0A0B" }}>Ouvrir trame</span>
              <p className="xs" style={{ color: "#6B6B73" }}>Vous recevez cet e-mail en tant que membre de l’équipe d’un espace trame. Se désabonner des {kind === "commercial" ? "offres" : "nouveautés"}.</p>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
