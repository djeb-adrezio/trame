import {
  Activity, Building2, Euro, HeartPulse, KeyRound, LayoutGrid, Layers, Megaphone, MessageCircle, Shield, Workflow, Zap, type LucideIcon,
} from "lucide-react";

export type NavCounts = { espaces?: number; licences?: number; support?: number };
type NavItem = { href: string; label: string; icon: LucideIcon; count?: keyof NavCounts; boost?: boolean };

export const NAV: { section: string; items: NavItem[] }[] = [
  { section: "Pilotage", items: [
    { href: "/", label: "Vue d’ensemble", icon: LayoutGrid },
    { href: "/revenus", label: "Revenus & facturation", icon: Euro },
    { href: "/trafic", label: "Trafic & activité", icon: Activity },
  ] },
  { section: "Clients", items: [
    { href: "/espaces", label: "Espaces", icon: Building2, count: "espaces" },
    { href: "/licences", label: "Licences", icon: KeyRound, count: "licences" },
    { href: "/automatisations", label: "Automatisations", icon: Workflow },
  ] },
  { section: "Plateforme", items: [
    { href: "/ia", label: "Boost IA", icon: Zap, boost: true },
    { href: "/sante", label: "Santé & infrastructure", icon: HeartPulse },
    { href: "/support", label: "Support", icon: MessageCircle, count: "support" },
    { href: "/securite", label: "Sécurité & RGPD", icon: Shield },
  ] },
  { section: "Produit", items: [
    { href: "/offres", label: "Offres & modules", icon: Layers },
    { href: "/communication", label: "Communication", icon: Megaphone },
  ] },
];

