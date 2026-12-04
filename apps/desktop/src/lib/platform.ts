/**
 * Différences Windows / macOS côté coquille : touche de commande, libellés des raccourcis,
 * boutons de fenêtre (natifs sur Mac, dessinés par la barre de titre sur Windows).
 */
export const isMac = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform || navigator.userAgent);

/** Touche de commande de la plateforme : ⌘ sur Mac, Ctrl ailleurs. */
export function cmdKey(e: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return isMac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

/** « Ctrl Maj E » → « ⌘ ⇧ E » sur Mac. */
export function kbd(label: string): string {
  if (!isMac) return label;
  return label.replace(/\bCtrl\b/g, "⌘").replace(/\bMaj\b/g, "⇧").replace(/\bAlt\b/g, "⌥");
}

/** Nom de l'endroit où l'application reste active une fois la fenêtre fermée. */
export const trayPlace = isMac ? "la barre des menus" : "la zone de notification";
