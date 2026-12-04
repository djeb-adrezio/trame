"use client";
import { cn, LogoMark } from "@trame/ui";
import { initiales, roleLabel } from "@trame/core";
import {
  Award, BookOpen, Briefcase, Building2, CalendarDays, Check, ChevronsUpDown, ClipboardCheck, Euro, FileText,
  GraduationCap, KanbanSquare, LayoutGrid, Mail, PenLine, Settings2, ShieldCheck, UserPlus, Zap, type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import type { NavIcon, NavSection } from "@/lib/app/nav";
import { Popover } from "./popover";
import { useToast } from "./toaster";

const ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutGrid, fil: KanbanSquare, boost: Zap, recrutement: UserPlus, apprenants: GraduationCap,
  entreprises: Building2, contrats: Briefcase, planning: CalendarDays, emargement: ClipboardCheck, evaluations: PenLine,
  examens: Award, qualiopi: ShieldCheck, documents: FileText, facturation: Euro, catalogue: BookOpen, messagerie: Mail,
  parametres: Settings2,
};

export type SpaceOption = { id: string; name: string; role: string; current: boolean };

export function Sidebar({ nav, counts, spaces, orgName, tenantType }: {
  nav: NavSection[];
  counts: Partial<Record<NavIcon, { n: number; alert?: boolean }>>;
  spaces: SpaceOption[];
  orgName: string;
  tenantType: string;
}) {
  const pathname = usePathname();
  const isOn = (href: string) => (href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(`${href}/`));
  return (
    <aside className="side" aria-label="Barre latérale" style={{ position: "sticky", top: 0, alignSelf: "flex-start", height: "100vh", overflowY: "auto" }}>
      <div className="row between" style={{ padding: "0 6px 10px" }}>
        <Link className="logo" href="/app" aria-label="trame — tableau de bord" style={{ color: "var(--text)" }}>
          <LogoMark size={26} />
          <span className="logo-word" style={{ fontSize: 18 }}>trame</span>
        </Link>
        <span className="badge badge-outline">Équipe</span>
      </div>
      <SpaceSwitcher spaces={spaces} orgName={orgName} tenantType={tenantType} />
      <nav className="col g2" aria-label="Menu principal">
        {nav.map((sec) => (
          <div key={sec.title} className="col g2">
            <span className="nav-sec">{sec.title}</span>
            {sec.items.map((it) => {
              const Icon = ICONS[it.key];
              const c = counts[it.key];
              const on = isOn(it.href);
              return (
                <Link key={it.key} href={it.href} className={cn("nav-item", on && "on")} aria-current={on ? "page" : undefined}>
                  <Icon className={cn("i", it.key === "boost" && "c-mauve")} />
                  <span>{it.label}</span>
                  {c && c.n > 0 ? <span className={c.alert ? "badge badge-rouge" : "count"} style={{ marginLeft: "auto" }}>{c.n}</span> : null}
                </Link>
              );
            })}
          </div>
        ))}
      </nav>
      <div style={{ flex: 1, minHeight: 16 }} />
      <Link className="boost" href="/app/boost" style={{ padding: 12, flexDirection: "row", alignItems: "center", gap: 10, color: "var(--mauve-2)" }}>
        <span className="boost-mark"><Zap className="i" /></span>
        <span className="col" style={{ lineHeight: 1.25 }}><span className="strong small">Boost</span><span className="xs">Votre assistant IA</span></span>
      </Link>
    </aside>
  );
}

const TYPE_LABEL: Record<string, string> = { cfa: "CFA", of: "Organisme de formation", cfa_of: "CFA & OF" };

function SpaceSwitcher({ spaces, orgName, tenantType }: { spaces: SpaceOption[]; orgName: string; tenantType: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const inner = (
    <>
      <span className="avatar avatar-ink avatar-sq" style={{ width: 28, height: 28 }}>{initiales(orgName)}</span>
      <span className="col grow" style={{ lineHeight: 1.2, minWidth: 0, textAlign: "left" }}>
        <span className="strong small truncate">{orgName}</span>
        <span className="xs faint truncate">{spaces.length > 1 ? "Changer d'espace" : TYPE_LABEL[tenantType] ?? "Espace"}</span>
      </span>
      {spaces.length > 1 ? <ChevronsUpDown className="i i-sm faint" /> : null}
    </>
  );
  const boxStyle = { padding: 10, color: "var(--text)", flexDirection: "row" as const, alignItems: "center", gap: 10, marginBottom: 6, width: "100%", display: "flex" };
  if (spaces.length <= 1) return <div className="card card-tight" style={boxStyle}>{inner}</div>;
  return (
    <Popover button={inner} buttonClassName="card card-tight" buttonStyle={{ ...boxStyle, cursor: "pointer", font: "inherit" }} buttonLabel={`Espace : ${orgName}. Changer d'espace`} align="left" width={224}>
      {(close) => (
        <div className="col" role="menu" aria-label="Vos espaces" style={{ padding: 6 }}>
          <span className="eyebrow" style={{ padding: "6px 8px" }}>Vos espaces</span>
          {spaces.map((s) => (
            <button
              key={s.id}
              type="button"
              role="menuitem"
              className="nav-item"
              style={{ border: 0, background: "none", width: "100%", cursor: "pointer", textAlign: "left" }}
              disabled={busy !== null}
              onClick={async () => {
                if (s.current) return close();
                setBusy(s.id);
                const r = await authClient.organization.setActive({ organizationId: s.id });
                setBusy(null);
                if (r.error) { toast({ tone: "erreur", title: "Changement d'espace impossible", body: r.error.message }); return; }
                close();
                router.push("/app");
                router.refresh();
              }}
            >
              <span className="avatar avatar-sq" style={{ width: 24, height: 24, fontSize: 10 }}>{initiales(s.name)}</span>
              <span className="col grow" style={{ lineHeight: 1.2, minWidth: 0 }}>
                <span className="small strong truncate" style={{ color: "var(--text)" }}>{s.name}</span>
                <span className="xs faint">{roleLabel(s.role)}</span>
              </span>
              {s.current ? <Check className="i i-sm c-emeraude" /> : null}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
