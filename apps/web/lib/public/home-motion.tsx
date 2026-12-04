"use client";
import { useEffect } from "react";

/**
 * Animations discrètes de la page d'accueil (GSAP + ScrollTrigger).
 * Rien ne bouge si l'utilisateur a demandé de réduire les animations.
 */
export function HomeMotion() {
  useEffect(() => {
    let cleanup = () => {};
    let cancelled = false;
    (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (cancelled) return;
      gsap.registerPlugin(ScrollTrigger);
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        // Le Fil du visuel d'accueil : les étapes s'allument une à une.
        gsap.from(".hero-fil .fil-step", { opacity: 0, y: 6, duration: 0.45, stagger: 0.09, ease: "power2.out", delay: 0.35 });
        gsap.from(".hero-event", { opacity: 0, x: -10, duration: 0.5, stagger: 0.18, ease: "power2.out", delay: 1.1 });
        gsap.from(".hero-boost", { opacity: 0, y: 12, duration: 0.6, ease: "power3.out", delay: 1.8 });

        // Apparition au défilement
        gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
          const kids = el.querySelectorAll<HTMLElement>("[data-reveal-item]");
          const targets = kids.length ? kids : [el];
          gsap.from(targets, {
            opacity: 0, y: 18, duration: 0.7, ease: "power3.out", stagger: 0.07,
            scrollTrigger: { trigger: el, start: "top 85%", once: true },
          });
        });

        // Compteurs
        gsap.utils.toArray<HTMLElement>("[data-count]").forEach((el) => {
          const end = Number(el.dataset.count ?? "0");
          const obj = { v: 0 };
          gsap.to(obj, {
            v: end, duration: 1.4, ease: "power2.out",
            onUpdate: () => { el.textContent = Math.round(obj.v).toLocaleString("fr-FR"); },
            scrollTrigger: { trigger: el, start: "top 90%", once: true },
          });
        });

        // Barres de progression
        gsap.utils.toArray<HTMLElement>("[data-bar]").forEach((el) => {
          gsap.from(el, { width: 0, duration: 1.1, ease: "power2.out", scrollTrigger: { trigger: el, start: "top 92%", once: true } });
        });
      });
      cleanup = () => { mm.revert(); ScrollTrigger.getAll().forEach((t) => t.kill()); };
    })();
    return () => { cancelled = true; cleanup(); };
  }, []);
  return null;
}
