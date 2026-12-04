"use client";
/**
 * Petites briques de mouvement des applications de travail (back-office, console).
 * Sans dépendance : les réglages de ressort sont des objets simples, lus par motion/react côté app.
 * Voir motion-app.css pour les classes associées.
 */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const noopSubscribe = () => () => {};

/* ---------- Feuilles modales et toasts ---------- */

/** Ressort des feuilles iOS : monte vite, se pose sans rebond visible. */
export const SHEET_SPRING = { type: "spring", stiffness: 420, damping: 36, mass: 0.9 } as const;

/** Propriétés d'animation d'une feuille modale (initial / animate / exit / transition) pour motion/react. */
export function sheetMotion(reduce: boolean | null) {
  return reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.12 } }
    : {
        initial: { opacity: 0, y: 36, scale: 0.985 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 18, scale: 0.985, transition: { duration: 0.16, ease: [0.32, 0.72, 0, 1] as const } },
        transition: SHEET_SPRING,
      };
}

/** Propriétés d'animation d'un toast (arrive du bas avec un ressort, part vers la droite). */
export function toastMotion(reduce: boolean | null) {
  return reduce
    ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 }, transition: { duration: 0.12 } }
    : {
        initial: { opacity: 0, y: 18, scale: 0.96 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, x: 28, transition: { duration: 0.18, ease: [0.32, 0.72, 0, 1] as const } },
        transition: { type: "spring", stiffness: 480, damping: 34 } as const,
      };
}

/* ---------- Compteur d'indicateur ---------- */

const NUM = /\d[\d\s  ]*(?:[.,]\d+)?/;
const SPACES = /[\s  ]/g;

type Parsed = { before: string; after: string; target: number; decimals: number; decimalSep: string; groupSep: string | null };

function parse(text: string): Parsed | null {
  const m = NUM.exec(text);
  if (!m) return null;
  const raw = m[0].replace(/[\s  ]+$/, "");
  const dec = /[.,](\d+)$/.exec(raw);
  const intPart = dec ? raw.slice(0, -dec[0].length) : raw;
  const target = Number(`${intPart.replace(SPACES, "")}${dec ? `.${dec[1]}` : ""}`);
  if (!Number.isFinite(target) || target < 2) return null;
  return {
    before: text.slice(0, m.index),
    after: text.slice(m.index + raw.length),
    target,
    decimals: dec ? dec[1]!.length : 0,
    decimalSep: dec ? dec[0][0]! : ",",
    groupSep: /[\s  ]/.exec(intPart)?.[0] ?? null,
  };
}

function format(p: Parsed, v: number): string {
  const [i, d] = v.toFixed(p.decimals).split(".");
  const int = p.groupSep ? i!.replace(/\B(?=(\d{3})+(?!\d))/g, p.groupSep) : i!;
  return `${p.before}${int}${d ? `${p.decimalSep}${d}` : ""}${p.after}`;
}

/**
 * Valeur d'indicateur qui compte jusqu'à sa valeur à l'apparition (« 1 284 », « 87 % », « 12 450 € »).
 * - Au premier chargement (HTML serveur), la valeur finale reste affichée : pas de saut.
 * - Après une navigation côté client, le compteur part de zéro quand l'indicateur entre à l'écran.
 * - Réduction des mouvements : valeur finale immédiate. Les lecteurs d'écran lisent toujours la valeur finale.
 */
export function CountUp({ text, duration = 900 }: { text: string; duration?: number }) {
  const clientMount = useSyncExternalStore(noopSubscribe, () => true, () => false);
  const [plan] = useState(() => (clientMount && !reducedMotion() ? parse(text) : null));
  const [shown, setShown] = useState(() => (plan ? format(plan, 0) : text));
  const ref = useRef<HTMLSpanElement>(null);
  const done = useRef(!plan);

  useEffect(() => {
    if (done.current || !plan) { setShown(text); return; }
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const run = () => {
      let start = 0;
      const tick = (t: number) => {
        if (!start) start = t;
        const k = Math.min(1, (t - start) / duration);
        const eased = 1 - Math.pow(1 - k, 3);
        if (k < 1) { setShown(format(plan, plan.target * eased)); raf = requestAnimationFrame(tick); }
        else { done.current = true; setShown(text); }
      };
      raf = requestAnimationFrame(tick);
    };
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { io.disconnect(); run(); }
    });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [text, plan, duration]);

  if (!plan) return <>{text}</>;
  return (
    <span ref={ref}>
      <span aria-hidden="true">{shown}</span>
      <span className="sr-only">{text}</span>
    </span>
  );
}

/** Enveloppe une valeur d'indicateur : anime les textes, laisse passer le reste tel quel. */
export function KpiValue({ value }: { value: ReactNode }) {
  return typeof value === "string" || typeof value === "number" ? <CountUp text={String(value)} /> : <>{value}</>;
}

/* ---------- Barre d'en-tête collante ---------- */

/**
 * Barre titre + actions qui se colle sous la barre du haut (.topbar) et devient du verre
 * dès qu'elle est collée (classe .is-stuck, voir motion-app.css).
 */
export function StickyBar({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const topbar = document.querySelector<HTMLElement>(".topbar");
    let top = 0;
    let raf = 0;
    const check = () => {
      raf = 0;
      setStuck(window.scrollY > 0 && el.getBoundingClientRect().top <= top + 1);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(check); };
    const measure = () => {
      top = topbar ? Math.round(topbar.getBoundingClientRect().height) : 0;
      el.style.setProperty("--stick-top", `${top}px`);
      onScroll();
    };
    measure();
    const ro = topbar ? new ResizeObserver(measure) : null;
    if (topbar) ro!.observe(topbar);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => { window.removeEventListener("scroll", onScroll); ro?.disconnect(); if (raf) cancelAnimationFrame(raf); };
  }, []);
  return <div ref={ref} className={["page-bar", stuck ? "is-stuck" : "", className ?? ""].filter(Boolean).join(" ")}>{children}</div>;
}
