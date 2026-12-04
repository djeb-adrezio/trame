"use client";
import { cn, LogoMark } from "@trame/ui";
import { initiales, roleLabel } from "@trame/core";
import {
  Award, BookOpen, Briefcase, Building2, CalendarDays, Check, ChevronsUpDown, ClipboardCheck, DoorOpen, Euro, FileText,
  GraduationCap, KanbanSquare, LayoutGrid, Mail, Megaphone, PenLine, Presentation, Settings2, ShieldCheck, UserCheck, UserPlus,
  UsersRound, School, Zap, type LucideIcon,
} from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { authClient } from "@/lib/auth-client";
import { activeNav, type NavIcon, type NavSection } from "@/lib/app/nav";
import { Popover } from "./popover";
import { useToast } from "./toaster";

const ICONS: Record<NavIcon, LucideIcon> = {
  dashboard: LayoutGrid, fil: KanbanSquare, boost: Zap, messagerie: Mail,
  catalogue: BookOpen, recrutement: UserPlus, offres: Megaphone,
  entreprises: Building2, tuteurs: UserCheck, contrats: Briefcase,
  apprenants: GraduationCap, promotions: School, planning: CalendarDays, emargement: ClipboardCheck, evaluations: PenLine,
  examens: Award,
  qualiopi: ShieldCheck, documents: FileText, facturation: Euro,
  equipe: UsersRound, formateurs: Presentation, salles: DoorOpen, parametres: Settings2,
};

const NAV_SPRING = { type: "spring", stiffness: 520, damping: 40, mass: 0.8 } as const;

export type SpaceOption ={ id: string; name: string; role: string; current: boolean; logo: string | null };

/** Logo de l'organisation s'il existe, sinon ses initiales. */
function SpaceMark({ name, logo, size, ink }: { name: string; logo: string | null; size: number; ink?: boolean }) {
  if (logo) {
    return (
      <img src={logo} alt="" width={size} height={size} className="space-mark" style={{ "--mark": `${size}px` } as CSSProperties} />
    );
  }
  return <span className={cn("avatar avatar-sq", ink && "avatar-ink")} style={{ width: size, height: size, fontSize: size < 26 ? 10 : undefined }}>{initiales(name)}</span>;
}

export function Sidebar({ nav, counts, spaces, orgName, orgLogo, tenantType }: {
  nav: NavSection[];
  counts: Partial<Record<NavIcon, { n: number; alert?: boolean }>>;
  spaces: SpaceOption[];
  orgName: string;
  orgLogo: string | null;
  tenantType: string;
}) {
  const pathname = usePathname();
  const active = activeNav(nav, pathname)?.item.key;
  const navRef = useRef<HTMLElement>(null);
  // Garde l'entrée active visible quand le menu défile (petits écrans, menu complet).
  useEffect(() => {
    navRef.current?.querySelector<HTMLElement>("[aria-current=page]")?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <aside className="side" aria-label="Barre latérale">
      <div className="row between side-brand">
        <Link className="logo" href="/app" aria-label="trame — tableau de bord">
          <LogoMark size={26} />
          <span className="logo-word text-[18px]">trame</span>
        </Link>
        <span className="badge badge-outline">Équipe</span>
      </div>
      <SpaceSwitcher spaces={spaces} orgName={orgName} orgLogo={orgLogo} tenantType={tenantType} />
      {/* La pastille de l'entrée active glisse d'une entrée à l'autre (ressort ; immédiate si les mouvements sont réduits). */}
      <MotionConfig reducedMotion="user">
        <nav ref={navRef} className="col g2" aria-label="Menu principal">
          {nav.map((sec) => (
            <div key={sec.key} className="col g2" role="group" aria-label={sec.title}>
              <span className="nav-sec">{sec.title}</span>
              {sec.items.map((it) => {
                const Icon = ICONS[it.key];
                const c = counts[it.key];
                const on = active === it.key;
                return (
                  <Link key={it.key} href={it.href} className={cn("nav-item", on && "on")} aria-current={on ? "page" : undefined}>
                    {on ? <motion.span layoutId="app-nav-pill" className="nav-pill" aria-hidden="true" transition={NAV_SPRING} /> : null}
                    <Icon className={cn("i", it.key === "boost" && "c-mauve")} />
                    <span>{it.label}</span>
                    {c && c.n > 0 ? <span className={cn(c.alert ? "badge badge-rouge" : "count", "ml-auto")}>{c.n}</span> : null}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </MotionConfig>
      <div className="grow min-h-4" />
      <Link className="boost side-boost" href="/app/boost">
        <span className="boost-mark"><Zap className="i" /></span>
        <span className="col leading-tight"><span className="strong small">Boost</span><span className="xs">Votre assistant IA</span></span>
      </Link>
    </aside>
  );
}

const TYPE_LABEL: Record<string, string> = { cfa: "CFA", of: "Organisme de formation", cfa_of: "CFA & OF" };

function SpaceSwitcher({ spaces, orgName, orgLogo, tenantType }: { spaces: SpaceOption[]; orgName: string; orgLogo: string | null; tenantType: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const inner = (
    <>
      <SpaceMark name={orgName} logo={orgLogo} size={28} ink />
      <span className="col grow leading-[1.2] text-left">
        <span className="strong small truncate">{orgName}</span>
        <span className="xs faint truncate">{spaces.length > 1 ? "Changer d'espace" : TYPE_LABEL[tenantType] ?? "Espace"}</span>
      </span>
      {spaces.length > 1 ? <ChevronsUpDown className="i i-sm faint" /> : null}
    </>
  );
  if (spaces.length <= 1) return <div className="card card-tight side-space">{inner}</div>;
  return (
    <Popover button={inner} buttonClassName="card card-tight side-space" buttonLabel={`Espace : ${orgName}. Changer d'espace`} align="left" width={224}>
      {(close) => (
        <div className="col p-1.5" role="menu" aria-label="Vos espaces">
          <span className="eyebrow px-2 py-1.5">Vos espaces</span>
          {spaces.map((s) => (
            <button
              key={s.id}
              type="button"
              role="menuitem"
              className="nav-item w-full border-0 bg-transparent text-left cursor-pointer"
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
              <SpaceMark name={s.name} logo={s.logo} size={24} />
              <span className="col grow leading-[1.2]">
                <span className="small strong truncate text-text">{s.name}</span>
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
