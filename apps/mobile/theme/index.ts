/**
 * Thème mobile trame — reprise fidèle de `packages/ui/src/trame.css`
 * et `maquettes/mobile/trame-mobile.css` (390 × 844).
 * Noir et blanc ; accents : mauve (Boost, étape en cours), bleu roi (information),
 * rouge (alertes), émeraude (succès : présent, validé, payé).
 */
import { Platform, StyleSheet, type TextStyle } from "react-native";

export const colors = {
  ink: "#0A0A0B",
  onInk: "#FFFFFF",
  text: "#0A0A0B",
  text2: "#3F3F46",
  text3: "#52525B",
  text4: "#6B6B73",
  line: "#E4E4E7",
  line2: "#EFEFF1",
  bg: "#FFFFFF",
  bg2: "#FAFAFA",
  bg3: "#F4F4F5",
  bg4: "#EBEBED",
  mauve: "#6D28D9",
  mauve2: "#5B21B6",
  mauveSoft: "#8B5CF6",
  mauveLight: "#A78BFA",
  mauveTint: "#F5F0FF",
  mauveLine: "#DDD0FB",
  roi: "#1D4ED8",
  roi2: "#1E40AF",
  roiTint: "#EFF4FF",
  roiLine: "#C7D6FB",
  rouge: "#DC2626",
  rougeInk: "#B91C1C",
  rougeTint: "#FEF2F2",
  rougeLine: "#F9CFCF",
  emeraude: "#059669",
  emeraudeInk: "#047857",
  emeraudeTint: "#ECFDF5",
  emeraudeLine: "#A7F3D0",
  /* Carte « encre » (prochain cours) */
  inkMuted: "#B4B4BC",
  inkSoft: "#D4D4D8",
  inkLine: "#2A2A30",
  inkBorder: "#3F3F46",
  inkMauveBg: "#1E1631",
  inkMauveText: "#C4B5FD",
  scrim: "rgba(10,10,11,0.45)",
  /* Repli opaque des barres translucides (Android) */
  glass: "rgba(255,255,255,0.97)",
  glassSoft: "rgba(250,250,250,0.97)",
  /* Surbrillance d'une cellule touchée (listes groupées) */
  highlight: "#F1F1F3",
} as const;

export type ColorName = keyof typeof colors;

export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  display: "SpaceGrotesk_600SemiBold",
  displayMedium: "SpaceGrotesk_500Medium",
  displayBold: "SpaceGrotesk_700Bold",
  mono: Platform.select({ ios: "Menlo", android: "monospace", default: "monospace" }) as string,
} as const;

export const radius = { sm: 6, md: 10, lg: 14, xl: 20, card: 18, sheet: 26, pill: 999 } as const;

export const space = { safeTop: 8, pad: 20, gap: 16 } as const;

/** Échelle typographique (tailles des maquettes). */
export const type = {
  /** Grand titre iOS (large title) : se réduit au défilement en titre de barre. */
  largeTitle: { fontFamily: fonts.display, fontSize: 32, lineHeight: 38, letterSpacing: -0.9, color: colors.text },
  /** Titre de barre de navigation (compact, centré). */
  navTitle: { fontFamily: fonts.semibold, fontSize: 16, lineHeight: 21, color: colors.text },
  mTitle: { fontFamily: fonts.display, fontSize: 27, lineHeight: 30, letterSpacing: -0.67, color: colors.text },
  big: { fontFamily: fonts.display, fontSize: 40, lineHeight: 42, letterSpacing: -1.2, color: colors.text },
  h1: { fontFamily: fonts.display, fontSize: 28, lineHeight: 32, letterSpacing: -0.56, color: colors.text },
  h2: { fontFamily: fonts.display, fontSize: 21, lineHeight: 25, letterSpacing: -0.3, color: colors.text },
  h3: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 20, color: colors.text },
  body: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 21, color: colors.text },
  sub: { fontFamily: fonts.regular, fontSize: 13.5, lineHeight: 20, color: colors.text3 },
  small: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 18, color: colors.text },
  xs: { fontFamily: fonts.regular, fontSize: 11.5, lineHeight: 16, color: colors.text },
  label: { fontFamily: fonts.medium, fontSize: 12.5, lineHeight: 17, color: colors.text2 },
  secTitle: { fontFamily: fonts.semibold, fontSize: 12, lineHeight: 16, letterSpacing: 0.84, textTransform: "uppercase", color: colors.text4 },
  eyebrow: { fontFamily: fonts.semibold, fontSize: 11, lineHeight: 15, letterSpacing: 0.88, textTransform: "uppercase", color: colors.text4 },
  rowTitle: { fontFamily: fonts.semibold, fontSize: 14.5, lineHeight: 20, color: colors.text },
  rowSub: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17, color: colors.text3 },
} satisfies Record<string, TextStyle>;

export type TypeName = keyof typeof type;

export const shadow = {
  sheet: Platform.select({
    ios: { shadowColor: "#0A0A0B", shadowOpacity: 0.18, shadowRadius: 24, shadowOffset: { width: 0, height: -6 } },
    default: { elevation: 16 },
  }),
  toast: Platform.select({
    ios: { shadowColor: "#0A0A0B", shadowOpacity: 0.2, shadowRadius: 20, shadowOffset: { width: 0, height: 10 } },
    default: { elevation: 10 },
  }),
};

export const hairline = StyleSheet.hairlineWidth;

/**
 * Mouvement « vibe iOS » : ressorts (Reanimated `withSpring`), réduction à l'appui,
 * cascade d'apparition. Les composants animés respectent « Réduire les animations ».
 */
export const motion = {
  /** Ressort par défaut (apparitions, contrôles). */
  spring: { damping: 18, stiffness: 220, mass: 0.9 },
  /** Ressort vif (appui, curseur du contrôle segmenté, interrupteur). */
  snappy: { damping: 22, stiffness: 380, mass: 0.7 },
  /** Ressort des feuilles (bottom sheets). */
  sheet: { damping: 26, stiffness: 260, mass: 1 },
  /** Échelle d'un élément appuyé. */
  pressScale: 0.97,
  /** Décalage entre deux éléments d'une cascade (ms). */
  stagger: 40,
  /** Nombre maximal d'éléments décalés dans une cascade. */
  staggerMax: 8,
} as const;

/** Barres translucides : flou natif sur iOS (et web), fond presque opaque sur Android. */
export const material = {
  tint: "systemChromeMaterialLight",
  intensity: 90,
  /** Hauteur d'une barre de navigation iOS. */
  navBar: 44,
} as const;

/** Taille minimale d'une cible tactile (maquette « Boutons ≥ 44 px »). */
export const TOUCH = 44;
