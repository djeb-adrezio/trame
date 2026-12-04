/**
 * Animations partagées (Reanimated) : cascade d'apparition, transitions de mise en page,
 * ressorts. Tout est désactivé quand « Réduire les animations » est actif.
 */
import { createContext, createElement, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { FadeIn, FadeInDown, FadeOut, LinearTransition, ReduceMotion, useReducedMotion, ZoomOut } from "react-native-reanimated";
import { motion } from "@/theme";

export { useReducedMotion };

type StaggerApi = { next: () => number };

const StaggerContext = createContext<StaggerApi | null>(null);

/**
 * Racine d'une cascade : les cartes, listes et alertes montées dans un court laps
 * de temps apparaissent l'une après l'autre (à l'ouverture d'un écran, ou quand
 * les données arrivent après le squelette).
 */
export function StaggerRoot({ children }: { children: ReactNode }) {
  const state = useRef({ last: 0, count: 0 });
  const api = useMemo<StaggerApi>(
    () => ({
      next() {
        const now = Date.now();
        if (now - state.current.last > 350) state.current.count = 0;
        state.current.last = now;
        return state.current.count++;
      },
    }),
    [],
  );
  return createElement(StaggerContext.Provider, { value: api }, children);
}

/** Animation d'entrée d'un bloc (fondu + montée à ressort), décalée selon son rang. */
export function useEntering() {
  const ctx = useContext(StaggerContext);
  const reduce = useReducedMotion();
  const [anim] = useState(() => {
    if (!ctx || reduce) return undefined;
    const i = ctx.next();
    if (i > motion.staggerMax * 3) return FadeIn.duration(160).reduceMotion(ReduceMotion.System);
    return FadeInDown.delay(Math.min(i, motion.staggerMax) * motion.stagger)
      .springify()
      .damping(motion.spring.damping)
      .stiffness(motion.spring.stiffness)
      .mass(motion.spring.mass)
      .withInitialValues({ opacity: 0, transform: [{ translateY: 14 }] })
      .reduceMotion(ReduceMotion.System);
  });
  return anim;
}

const exit = FadeOut.duration(180).withInitialValues({ opacity: 1 }).reduceMotion(ReduceMotion.System);
const exitZoom = ZoomOut.duration(200).reduceMotion(ReduceMotion.System);

/** Animation de sortie d'un bloc retiré d'une liste (fondu et léger recul), si demandée. */
export function useExiting(enabled: boolean) {
  const reduce = useReducedMotion();
  if (!enabled) return undefined;
  return reduce ? exit : exitZoom;
}

const layout = LinearTransition.springify().damping(22).stiffness(240).reduceMotion(ReduceMotion.System);

/** Transition de mise en page à ressort (blocs qui se déplacent quand la liste change). */
export function useLayoutTransition() {
  const ctx = useContext(StaggerContext);
  const reduce = useReducedMotion();
  return ctx && !reduce ? layout : undefined;
}
