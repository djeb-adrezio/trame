/**
 * Composants React partagés de trame (web, admin, desktop).
 * Ils reprennent les classes de trame.css : importer "@trame/ui/styles.css".
 */
import { FIL_STEPS, filStates, initiales, type FilStepKey } from "@trame/core";
import { Check, Zap, type LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes, CSSProperties, HTMLAttributes, ReactNode } from "react";
import { KpiValue } from "./app-motion";

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(" ");
}

/* ---------- Marque ---------- */
export function LogoMark({ size = 32, inverse = false }: { size?: number; inverse?: boolean }) {
  const bg = inverse ? "#FFFFFF" : "#0A0A0B";
  const fg = inverse ? "#0A0A0B" : "#FFFFFF";
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="9" fill={bg} />
      <path d="M9 10.5H23M16 10.5V18.6C16 21.4 17.6 23 20.4 23" fill="none" stroke={fg} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="23.7" cy="23" r="2.1" fill="#8B5CF6" />
    </svg>
  );
}

export function Logo({ tag, inverse, size = 28 }: { tag?: string; inverse?: boolean; size?: number }) {
  return (
    <span className="logo">
      <LogoMark size={size} inverse={inverse} />
      <span className="logo-word">trame</span>
      {tag ? <span className="logo-tag">{tag}</span> : null}
    </span>
  );
}

/* ---------- Boutons ---------- */
export type ButtonVariant = "default" | "primary" | "mauve" | "roi" | "danger" | "danger-ghost" | "ghost" | "soft-mauve" | "emeraude";
export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant; size?: "sm" | "md" | "lg"; icon?: LucideIcon; iconOnly?: boolean; block?: boolean; loading?: boolean;
};
export function buttonClass(variant: ButtonVariant = "default", size: "sm" | "md" | "lg" = "md", extra?: string) {
  return cn("btn", variant !== "default" && `btn-${variant}`, size === "sm" && "btn-sm", size === "lg" && "btn-lg", extra);
}
export function Button({ variant = "default", size = "md", icon: Icon, iconOnly, block, loading, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      className={buttonClass(variant, size, cn(iconOnly && "btn-icon", block && "btn-block", className))}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Spinner /> : Icon ? <Icon className="i i-sm" /> : null}
      {iconOnly ? null : children}
    </button>
  );
}

export function Spinner({ size = 15 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className="animate-spin" aria-label="Chargement">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" fill="none" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}

/* ---------- Badges ---------- */
export type Tone = "neutral" | "ink" | "outline" | "mauve" | "roi" | "rouge" | "emeraude";
export function Badge({ tone = "neutral", dot, children, className }: { tone?: Tone; dot?: boolean; children: ReactNode; className?: string }) {
  return (
    <span className={cn("badge", tone !== "neutral" && `badge-${tone}`, className)}>
      {dot ? <span className="dot" /> : null}
      {children}
    </span>
  );
}

/* ---------- Cartes ---------- */
export function Card({ className, tight, flush, ...rest }: HTMLAttributes<HTMLDivElement> & { tight?: boolean; flush?: boolean }) {
  return <div className={cn("card", tight && "card-tight", flush && "card-flush", className)} {...rest} />;
}
export function CardHeader({ title, subtitle, actions, icon: Icon }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; icon?: LucideIcon }) {
  return (
    <div className="card-h">
      <div className="row g10">
        {Icon ? <span className="ic-box ic-soft"><Icon className="i" /></span> : null}
        <div className="col g2">
          <h3 className="h3">{title}</h3>
          {subtitle ? <span className="small muted">{subtitle}</span> : null}
        </div>
      </div>
      {actions ? <div className="row g8">{actions}</div> : null}
    </div>
  );
}

export function Kpi({ label, value, foot, icon: Icon, tone }: { label: ReactNode; value: ReactNode; foot?: ReactNode; icon?: LucideIcon; tone?: "rouge" | "emeraude" | "mauve" }) {
  return (
    <Card tight className="kpi">
      <span className="kpi-label">{Icon ? <Icon className="i i-sm" /> : null}{label}</span>
      <span className={cn("kpi-value", tone && `c-${tone}`)}><KpiValue value={value} /></span>
      {foot ? <span className="kpi-foot">{foot}</span> : null}
    </Card>
  );
}

/* ---------- Avatars, progression ---------- */
export function Avatar({ name, size, ink, square }: { name: string; size?: "lg" | "xl"; ink?: boolean; square?: boolean }) {
  return <span className={cn("avatar", size && `avatar-${size}`, ink && "avatar-ink", square && "avatar-sq")} title={name}>{initiales(name)}</span>;
}
export function Progress({ value, tone }: { value: number; tone?: "mauve" | "roi" | "rouge" | "emeraude" }) {
  const pct = Math.max(0, Math.min(100, value));
  return <div className={cn("progress", tone)} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${pct}%` }} /></div>;
}

/* ---------- Alertes ---------- */
export function Alert({ tone = "neutral", title, icon: Icon, children, action }: { tone?: "neutral" | "rouge" | "roi" | "mauve" | "ink" | "emeraude"; title?: ReactNode; icon?: LucideIcon; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={cn("alert", tone !== "neutral" && `alert-${tone}`)} role={tone === "rouge" ? "alert" : "status"}>
      {Icon ? <Icon className="i" /> : null}
      <div className="col g2 grow">
        {title ? <span className="alert-t">{title}</span> : null}
        {children ? <span>{children}</span> : null}
      </div>
      {action}
    </div>
  );
}

/* ---------- Le Fil ---------- */
export function Fil({ current, alert, compact, dates }: { current: FilStepKey; alert?: boolean; compact?: boolean; dates?: Partial<Record<FilStepKey, string>> }) {
  const states = filStates(current, alert);
  return (
    <div className="fil" aria-label="Le fil du parcours">
      {FIL_STEPS.map((s, i) => {
        const st = states[i]?.state ?? "todo";
        return (
          <div key={s.key} className={cn("fil-step", st)} aria-current={st === "now" ? "step" : undefined}>
            <span className="fil-node">{st === "done" ? <Check className="i" /> : null}</span>
            <span className="fil-label">{compact ? s.short : s.label}</span>
            {dates?.[s.key] ? <span className="fil-sub">{dates[s.key]}</span> : null}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Boost (IA) ---------- */
export function BoostMark() {
  return <span className="boost-mark"><Zap className="i" /></span>;
}
export function BoostCard({ title = "Boost", children, actions, style }: { title?: ReactNode; children: ReactNode; actions?: ReactNode; style?: CSSProperties }) {
  return (
    <div className="boost" style={style}>
      <div className="boost-h"><BoostMark />{title}</div>
      <div className="small" style={{ color: "var(--text-2)" }}>{children}</div>
      {actions ? <div className="row g8 wrap">{actions}</div> : null}
    </div>
  );
}

/* ---------- États vides ---------- */
export function Empty({ icon: Icon, title, children, action }: { icon?: LucideIcon; title: ReactNode; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      {Icon ? <span className="ic-box ic-soft"><Icon className="i" /></span> : null}
      <span className="h3" style={{ color: "var(--text)" }}>{title}</span>
      {children ? <span className="small">{children}</span> : null}
      {action}
    </div>
  );
}

/* ---------- Champ de formulaire ---------- */
export function Field({ label, hint, error, children, htmlFor }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="field">
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {error ? <span className="hint c-rouge">{error}</span> : hint ? <span className="hint">{hint}</span> : null}
    </div>
  );
}

/* ---------- Statuts métier → ton de badge ---------- */
export const STATUS_TONE: Record<string, Tone> = {
  // candidatures
  nouvelle: "roi", a_completer: "rouge", test: "mauve", entretien: "mauve", admise: "emeraude", refusee: "outline", liste_attente: "neutral", desistement: "outline",
  // contrats
  brouillon: "outline", a_signer: "roi", signe: "roi", depose: "mauve", accepte: "emeraude", refuse: "rouge", rompu: "rouge", termine: "neutral",
  // factures
  emise: "roi", payee: "emeraude", en_retard: "rouge", annulee: "outline",
  // espaces
  actif: "emeraude", essai: "roi", suspendu: "rouge", archive: "outline", impaye: "rouge",
  // licences
  active: "emeraude", disponible: "roi", revoquee: "rouge", expiree: "outline",
  // présences
  lecture_seule: "mauve", non_activee: "roi", suspendue: "rouge", en_attente: "roi", impayee: "rouge", avoir: "outline",
  ouvert: "roi", ouverte: "roi", en_cours: "mauve", resolu: "emeraude", traitee: "emeraude", ok: "emeraude", a_revoir: "mauve", manquant: "rouge",
  prevue: "roi", terminee: "neutral", planifiee: "outline", acceptee: "emeraude", refusee_j: "rouge", genere: "outline", envoyee: "emeraude", programmee: "roi", pourvue: "emeraude", fermee: "outline",
  present: "emeraude", absent: "rouge", retard: "mauve", excuse: "neutral",
  // examens
  preparation: "outline", deliberation: "mauve", pv_signe: "roi", publie: "emeraude", admis: "emeraude", ajourne: "rouge",
};
export function StatusBadge({ status, label }: { status: string; label?: string }) {
  return <Badge tone={STATUS_TONE[status] ?? "neutral"} dot>{label ?? status.replace(/_/g, " ")}</Badge>;
}
