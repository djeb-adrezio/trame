import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import Animated, { Extrapolation, interpolate, useAnimatedScrollHandler, useAnimatedStyle, useSharedValue, type SharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { StaggerRoot, useReducedMotion } from "@/lib/motion";
import { colors, material } from "@/theme";
import { IconButton } from "./IconButton";
import { Material } from "./Material";
import { T } from "./Text";

/* ------------------------------------------------------------------ */
/* Contexte d'écran : défilement partagé et barres translucides        */
/* ------------------------------------------------------------------ */

type BarKind = "top" | "bottom";
type Bar = { kind: BarKind; top: number; bottom: number };

type ScreenContextValue = {
  soft: boolean;
  /** Décalage vertical du corps défilant relié aux barres (0 au repos). */
  scrollY: SharedValue<number>;
  /** Hauteur de la zone sûre haute (déjà appliquée par l'écran). */
  topInset: number;
  bars: Record<string, Bar>;
  setBar: (id: string, bar: Bar | null) => void;
};

const ScreenContext = createContext<ScreenContextValue | null>(null);

/** Accès au contexte de l'écran courant (null hors de `<Screen>`). */
export function useScreen() {
  return useContext(ScreenContext);
}

/** Enregistre une barre (en-tête, onglets, pied) pour que le corps défile dessous. */
function useBar(kind: BarKind) {
  const ctx = useScreen();
  const id = useId();
  const setBar = ctx?.setBar;
  useEffect(() => () => setBar?.(id, null), [id, setBar]);
  const [y, setY] = useState(0);
  const onLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const { y: top, height } = e.nativeEvent.layout;
      setY(top);
      setBar?.(id, { kind, top, bottom: top + height });
    },
    [id, kind, setBar],
  );
  return { ctx, onLayout, y };
}

const same = (a: Bar | undefined, b: Bar | null) => (!a && !b) || (!!a && !!b && a.kind === b.kind && Math.abs(a.top - b.top) < 0.5 && Math.abs(a.bottom - b.bottom) < 0.5);

/**
 * Écran (m-screen) : fond blanc ou « soft » (#FAFAFA), marge haute de la zone sûre.
 * Fournit le défilement partagé : grand titre qui se réduit, barres translucides
 * sous lesquelles le contenu glisse.
 */
export function Screen({ children, soft, keyboard }: { children: ReactNode; soft?: boolean; keyboard?: boolean }) {
  const insets = useSafeAreaInsets();
  const scrollY = useSharedValue(0);
  const [bars, setBars] = useState<Record<string, Bar>>({});
  const setBar = useCallback((id: string, bar: Bar | null) => {
    setBars((prev) => {
      if (same(prev[id], bar)) return prev;
      const next = { ...prev };
      if (bar) next[id] = bar;
      else delete next[id];
      return next;
    });
  }, []);
  const value = useMemo<ScreenContextValue>(() => ({ soft: !!soft, scrollY, topInset: insets.top, bars, setBar }), [soft, scrollY, insets.top, bars, setBar]);
  const bg = soft ? colors.bg2 : colors.bg;
  const content = <View style={[styles.screen, { paddingTop: insets.top, backgroundColor: bg }]}>{children}</View>;
  return (
    <ScreenContext.Provider value={value}>
      {keyboard ? (
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: bg }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </ScreenContext.Provider>
  );
}

/* ------------------------------------------------------------------ */
/* En-têtes                                                            */
/* ------------------------------------------------------------------ */

/**
 * En-tête à grand titre (large title iOS) : barre de navigation de 44 pt (actions
 * à droite, titre compact qui apparaît au défilement), puis surtitre et grand titre
 * qui glissent sous la barre. Au repos la barre est transparente ; dès que le
 * contenu passe dessous, elle devient translucide floutée avec un filet.
 * `accessory` (contrôle segmenté, recherche…) reste épinglé sous la barre.
 */
export function Header({
  title,
  overline,
  right,
  children,
  accessory,
  nav = true,
}: {
  title?: string;
  overline?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  accessory?: ReactNode;
  /** Barre de navigation de 44 pt au-dessus du grand titre (à masquer sous une `HeaderBar`). */
  nav?: boolean;
}) {
  const { ctx, onLayout, y } = useBar("top");
  const fallback = useSharedValue(0);
  const scrollY = ctx?.scrollY ?? fallback;
  const reduce = useReducedMotion();
  const [large, setLarge] = useState(0);
  const [rightW, setRightW] = useState(0);
  const coversStatusBar = !!ctx && y <= ctx.topInset + 1;
  const statusH = coversStatusBar ? (ctx?.topInset ?? 0) : 0;

  const bgStyle = useAnimatedStyle(() => {
    const h = Math.max(large, 1);
    const c = Math.min(Math.max(scrollY.value, 0), large);
    return { opacity: interpolate(scrollY.value, [h * 0.55, h], [0, 1], Extrapolation.CLAMP), transform: [{ translateY: -c }] };
  }, [large]);
  const largeStyle = useAnimatedStyle(() => {
    const v = scrollY.value;
    const c = Math.min(Math.max(v, 0), large);
    const scale = reduce ? 1 : interpolate(v, [-160, 0], [1.08, 1], Extrapolation.CLAMP);
    return { opacity: interpolate(v, [0, Math.max(large, 1) * 0.7], [1, 0], Extrapolation.CLAMP), transform: [{ translateY: -c }, { scale }] };
  }, [large, reduce]);
  const pinStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -Math.min(Math.max(scrollY.value, 0), large) }] }), [large]);
  const compactStyle = useAnimatedStyle(() => {
    const h = Math.max(large, 1);
    return { opacity: interpolate(scrollY.value, [h * 0.6, h], [0, 1], Extrapolation.CLAMP) };
  }, [large]);

  const side = Math.max(rightW, 16) + 8;

  return (
    <View style={styles.header} onLayout={onLayout} pointerEvents="box-none">
      <Animated.View pointerEvents="none" style={[styles.fill, { top: -statusH }, bgStyle]}>
        <Material soft={ctx?.soft} edge="bottom" />
      </Animated.View>
      <View style={nav ? styles.nav : styles.navHidden} pointerEvents="box-none">
        {title && nav ? (
          <Animated.View pointerEvents="none" style={[styles.navTitle, { left: side, right: side }, compactStyle]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <T v="navTitle" numberOfLines={1} center>
              {title}
            </T>
          </Animated.View>
        ) : null}
        <View style={styles.navRight} onLayout={(e) => setRightW(e.nativeEvent.layout.width)}>
          {right}
        </View>
      </View>
      <Animated.View style={[styles.large, largeStyle]} onLayout={(e) => setLarge(e.nativeEvent.layout.height)}>
        {typeof overline === "string" ? (
          <T v="sub" numberOfLines={1}>
            {overline}
          </T>
        ) : (
          overline
        )}
        {title ? (
          <T v="largeTitle" accessibilityRole="header" maxFontSizeMultiplier={1.35}>
            {title}
          </T>
        ) : null}
        {children}
      </Animated.View>
      {accessory ? <Animated.View style={[styles.accessory, pinStyle]}>{accessory}</Animated.View> : null}
    </View>
  );
}

/** Alias explicite : en-tête à grand titre iOS. */
export const LargeTitle = Header;

/**
 * En-tête centré (m-head-c) : retour, titre, action. Barre translucide floutée
 * avec filet dès que le contenu défile dessous. `accessory` (contrôle segmenté…)
 * s'affiche sous la barre, dans la même matière.
 */
export function HeaderBar({
  title,
  subtle,
  onBack,
  right,
  backLabel = "Retour",
  hideBack,
  accessory,
}: {
  title?: string;
  subtle?: boolean;
  onBack?: () => void;
  right?: ReactNode;
  backLabel?: string;
  hideBack?: boolean;
  accessory?: ReactNode;
}) {
  const router = useRouter();
  const { ctx, onLayout, y } = useBar("top");
  const fallback = useSharedValue(0);
  const scrollY = ctx?.scrollY ?? fallback;
  const statusH = ctx && y <= ctx.topInset + 1 ? ctx.topInset : 0;
  const bgStyle = useAnimatedStyle(() => ({ opacity: interpolate(scrollY.value, [0, 12], [0, 1], Extrapolation.CLAMP) }));
  return (
    <View style={styles.header} onLayout={onLayout} pointerEvents="box-none">
      <Animated.View pointerEvents="none" style={[styles.fill, { top: -statusH }, bgStyle]}>
        <Material soft={ctx?.soft} edge="bottom" />
      </Animated.View>
      <View style={styles.headC} pointerEvents="box-none">
        <HeaderBarRow title={title} subtle={subtle} right={right} hideBack={hideBack} backLabel={backLabel} onBack={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace("/")))} />
      </View>
      {accessory ? <View style={styles.accessory}>{accessory}</View> : null}
    </View>
  );
}

function HeaderBarRow({ title, subtle, onBack, right, backLabel, hideBack }: { title?: string; subtle?: boolean; onBack: () => void; right?: ReactNode; backLabel: string; hideBack?: boolean }) {
  return (
    <>
      <View style={styles.headSide}>
        {hideBack ? null : (
          <IconButton icon={ChevronLeft} iconSize={24} tone="ghost" label={backLabel} onPress={onBack} />
        )}
      </View>
      <T v={subtle ? "sub" : "navTitle"} center numberOfLines={1} style={{ flex: 1 }} accessibilityRole="header">
        {title}
      </T>
      <View style={[styles.headSide, { alignItems: "flex-end" }]}>{right}</View>
    </>
  );
}

/** Alias explicite : barre de navigation compacte. */
export const NavBar = HeaderBar;

/* ------------------------------------------------------------------ */
/* Corps défilant                                                      */
/* ------------------------------------------------------------------ */

type Link = { top: number; bottom: number };

const num = (v: unknown) => (typeof v === "number" ? v : undefined);

/**
 * Corps défilant (m-body) : marges 20 px, espacement 16 px, tirer pour actualiser.
 * Quand il suit directement un en-tête (ou précède la barre d'onglets / le pied),
 * il se prolonge dessous pour que le contenu glisse sous les barres translucides,
 * et pilote la réduction du grand titre. Les blocs (cartes, listes, alertes)
 * apparaissent en cascade.
 */
export function Body({
  children,
  gap = 16,
  flush,
  onRefresh,
  refreshing = false,
  style,
  contentStyle,
  scroll = true,
  bottomInset,
}: {
  children: ReactNode;
  gap?: number;
  flush?: boolean;
  onRefresh?: () => void;
  refreshing?: boolean;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  scroll?: boolean;
  bottomInset?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const ctx = useScreen();
  const [link, setLink] = useState<Link>({ top: 0, bottom: 0 });
  const applied = useRef<Link>(link);
  useLayoutEffect(() => {
    applied.current = link;
  }, [link]);
  const natural = useRef<{ top: number; bottom: number } | null>(null);
  const linked = useSharedValue(false);
  const scrollY = ctx?.scrollY;
  const bars = ctx?.bars;

  const recompute = useCallback(() => {
    const n = natural.current;
    if (!n || !bars) return;
    let top = 0;
    let bottom = 0;
    for (const b of Object.values(bars)) {
      if (b.kind === "top" && Math.abs(b.bottom - n.top) < 1.5) top = b.bottom - b.top;
      if (b.kind === "bottom" && Math.abs(b.top - n.bottom) < 1.5) bottom = b.bottom - b.top;
    }
    setLink((prev) => (Math.abs(prev.top - top) < 0.5 && Math.abs(prev.bottom - bottom) < 0.5 ? prev : { top, bottom }));
  }, [bars]);

  useEffect(recompute, [recompute]);

  useEffect(() => {
    linked.value = link.top > 0;
    if (scrollY && link.top === 0) scrollY.value = 0;
  }, [link.top, linked, scrollY]);

  useEffect(
    () => () => {
      if (scrollY) scrollY.value = 0;
    },
    [scrollY],
  );

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      if (scrollY && linked.value) scrollY.value = e.contentOffset.y;
    },
  });

  const basePad: ViewStyle = { paddingHorizontal: flush ? 0 : 20, paddingBottom: (bottomInset ? insets.bottom : 0) + 16, gap };
  if (!scroll) return <View style={[{ flex: 1 }, basePad, style]}>{children}</View>;

  const flat = (StyleSheet.flatten(contentStyle) ?? {}) as ViewStyle;
  const padTop = num(flat.paddingTop) ?? num(flat.paddingVertical) ?? num(flat.padding) ?? 0;
  const padBottom = num(flat.paddingBottom) ?? num(flat.paddingVertical) ?? num(flat.padding) ?? (basePad.paddingBottom as number);

  return (
    <Animated.ScrollView
      onLayout={(e) => {
        const { y, height } = e.nativeEvent.layout;
        natural.current = { top: y + applied.current.top, bottom: y + height - applied.current.bottom };
        recompute();
      }}
      onScroll={onScroll}
      scrollEventThrottle={16}
      style={[{ flex: 1 }, style, { marginTop: -link.top, marginBottom: -link.bottom }]}
      contentContainerStyle={[basePad, contentStyle, { paddingTop: padTop + link.top, paddingBottom: padBottom + link.bottom }]}
      scrollIndicatorInsets={{ top: link.top, bottom: link.bottom }}
      automaticallyAdjustsScrollIndicatorInsets={false}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      refreshControl={
        onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.text4} colors={[colors.mauve]} progressViewOffset={link.top} /> : undefined
      }
    >
      <StaggerRoot>{children}</StaggerRoot>
    </Animated.ScrollView>
  );
}

/* ------------------------------------------------------------------ */
/* Pied fixe                                                           */
/* ------------------------------------------------------------------ */

/** Pied fixe (m-foot) : actions principales au-dessus de la zone sûre basse, sur fond translucide. */
export function Foot({ children, inset = true }: { children: ReactNode; inset?: boolean }) {
  const insets = useSafeAreaInsets();
  const { ctx, onLayout } = useBar("bottom");
  return (
    <View onLayout={onLayout} style={[styles.foot, { paddingBottom: inset ? Math.max(insets.bottom, 12) + 10 : 12 }]}>
      <Material soft={ctx?.soft} edge="top" />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  fill: { position: "absolute", left: 0, right: 0, bottom: 0 },
  header: { zIndex: 10 },
  nav: { height: material.navBar, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", paddingHorizontal: 16 },
  navHidden: { flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 16, paddingTop: 4 },
  navTitle: { position: "absolute", top: 0, bottom: 0, justifyContent: "center" },
  navRight: { flexDirection: "row", alignItems: "center", gap: 8 },
  large: { paddingHorizontal: 20, paddingBottom: 10, gap: 2, transformOrigin: "left center" },
  accessory: { paddingHorizontal: 20, paddingBottom: 10 },
  headC: { flexDirection: "row", alignItems: "center", paddingVertical: 4, paddingHorizontal: 8, minHeight: material.navBar + 8 },
  headSide: { width: 52 },
  foot: { zIndex: 10, paddingTop: 12, paddingHorizontal: 20, gap: 10 },
});
