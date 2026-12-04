"use client";
import { useEffect } from "react";

const SELECTOR = ".reveal, .reveal-stagger > *";

/**
 * Apparition au défilement des blocs `.reveal` et des enfants de `.reveal-stagger`, pour les
 * navigateurs qui ne savent pas animer au fil du défilement en CSS (`animation-timeline: view()`).
 * Ne masque que ce qu'il observe lui-même, et seulement sous la ligne de flottaison : sans script,
 * tout reste visible. Rien ne bouge si le système demande de réduire les animations.
 */
export function RevealObserver() {
  useEffect(() => {
    if (typeof window === "undefined" || !("IntersectionObserver" in window)) return;
    if (window.CSS?.supports?.("animation-timeline: view()")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const seen = new WeakSet<Element>();
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const el = e.target as HTMLElement;
        io.unobserve(el);
        el.classList.add("rv-in");
        el.classList.remove("rv-hide");
      }
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });

    const scan = () => {
      const h = window.innerHeight;
      document.querySelectorAll<HTMLElement>(SELECTOR).forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        // Déjà à l'écran : on le laisse tel quel, sans clignotement.
        if (el.getBoundingClientRect().top < h * 0.92) return;
        const parent = el.parentElement;
        if (parent?.classList.contains("reveal-stagger")) {
          const i = Array.prototype.indexOf.call(parent.children, el) as number;
          el.style.setProperty("--rv-delay", `${Math.min(i % 6, 5) * 60}ms`);
        }
        el.classList.add("rv-hide");
        io.observe(el);
      });
    };

    scan();
    let raf = 0;
    const mo = new MutationObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(scan); });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => { mo.disconnect(); io.disconnect(); cancelAnimationFrame(raf); };
  }, []);
  return null;
}

/**
 * Mesure la barre collante marquée `data-sticky-bar` et publie sa hauteur dans `--bar-h`,
 * pour que les éléments collants placés dessous (onglets, encadrés) se calent juste en dessous.
 * Quand la barre n'est pas collante (sur téléphone), la hauteur publiée vaut 0.
 */
export function StickyBarHeight() {
  useEffect(() => {
    const el = document.querySelector<HTMLElement>("[data-sticky-bar]");
    if (!el) return;
    const root = document.documentElement;
    const update = () => {
      const sticky = getComputedStyle(el).position === "sticky";
      root.style.setProperty("--bar-h", `${sticky ? Math.round(el.getBoundingClientRect().height) : 0}px`);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    window.addEventListener("resize", update);
    return () => { ro.disconnect(); window.removeEventListener("resize", update); root.style.removeProperty("--bar-h"); };
  }, []);
  return null;
}
