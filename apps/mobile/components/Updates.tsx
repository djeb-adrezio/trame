import { DownloadCloud, RefreshCw, Smartphone } from "lucide-react-native";
import { useEffect, useRef } from "react";
import { Linking, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown, ReduceMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { dateHeure } from "@/lib/format";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { useToast } from "@/lib/toast";
import { useAppUpdates } from "@/lib/updates";
import { colors, fonts, motion, radius, shadow } from "@/theme";
import { Button } from "./Button";
import { Icon } from "./Icon";
import { Row } from "./List";
import { Material } from "./Material";
import { T } from "./Text";

/**
 * Bandeau en verre « Mise à jour prête », posé au-dessus de la barre d'onglets.
 * « Redémarrer » applique la mise à jour tout de suite ; « Plus tard » la laisse
 * s'appliquer d'elle-même au prochain lancement à froid.
 */
export function UpdateBanner() {
  const u = useAppUpdates();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const visible = u.enabled && u.ready && !u.dismissed && !u.required;
  const announced = useRef(false);

  useEffect(() => {
    if (visible && !announced.current) {
      announced.current = true;
      haptic.success();
    }
    if (!visible) announced.current = false;
  }, [visible]);

  if (!visible) return null;

  const entering = reduce
    ? FadeIn.duration(160)
    : FadeInDown.springify().damping(motion.spring.damping).stiffness(motion.spring.stiffness).mass(motion.spring.mass).withInitialValues({ opacity: 0, transform: [{ translateY: 24 }] }).reduceMotion(ReduceMotion.System);
  const exiting = reduce ? FadeOut.duration(140) : FadeOutDown.duration(200).reduceMotion(ReduceMotion.System);

  return (
    <Animated.View entering={entering} exiting={exiting} pointerEvents="box-none" style={[styles.wrap, { bottom: Math.max(insets.bottom, 10) + 78 }]}>
      <View style={[styles.shadowBox, shadow.toast]}>
        <View style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
          <Material soft />
          <View style={styles.ic}>
            <Icon as={DownloadCloud} size={17} color={colors.roi} strokeWidth={2} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <T style={{ fontFamily: fonts.semibold, fontSize: 14, color: colors.text }}>Mise à jour prête</T>
            <T style={{ fontSize: 12.5, lineHeight: 17, color: colors.text3 }}>Redémarrez trame pour l'appliquer.</T>
          </View>
          <Button label="Plus tard" variant="ghost" size="xs" haptic="selection" onPress={u.dismiss} />
          <Button label="Redémarrer" variant="primary" size="xs" haptic="medium" onPress={() => void u.restart()} />
        </View>
      </View>
    </Animated.View>
  );
}

/**
 * Écran bloquant affiché quand le binaire installé est plus ancien que la version minimale
 * annoncée par le serveur (changement de code natif : une mise à jour OTA ne suffit pas).
 */
export function UpdateRequired() {
  const u = useAppUpdates();
  const insets = useSafeAreaInsets();
  const reduce = useReducedMotion();
  const required = u.required;

  useEffect(() => {
    if (required) haptic.warning();
  }, [required]);

  if (!required) return null;

  return (
    <Animated.View entering={reduce ? undefined : FadeIn.duration(220).reduceMotion(ReduceMotion.System)} style={[StyleSheet.absoluteFill, styles.required, { paddingTop: insets.top + 24, paddingBottom: Math.max(insets.bottom, 16) + 8 }]} accessibilityViewIsModal>
      <View style={{ flex: 1, justifyContent: "center", gap: 14 }}>
        <View style={[styles.ic, { width: 52, height: 52, borderRadius: 16 }]}>
          <Icon as={Smartphone} size={26} color={colors.roi} strokeWidth={1.8} />
        </View>
        <T v="h2" accessibilityRole="header">
          Une nouvelle version de l'application est nécessaire
        </T>
        <T style={{ fontSize: 15, lineHeight: 22, color: colors.text3 }}>
          Cette version de trame ({u.appVersion}) n'est plus prise en charge. Installez la version {required.versionMinimale} ou plus récente pour continuer : vos données restent sur votre compte.
        </T>
      </View>
      <View style={{ gap: 10 }}>
        <Button label="Télécharger la nouvelle version" variant="primary" size="lg" block haptic onPress={() => void Linking.openURL(required.telechargement)} />
        <Button label="Réessayer" variant="ghost" size="md" block icon={RefreshCw} onPress={() => void u.recheckRequired()} />
      </View>
    </Animated.View>
  );
}

/** Ligne « Mises à jour » du profil : version, mise à jour en cours, recherche manuelle. */
export function UpdatesRow() {
  const u = useAppUpdates();
  const toast = useToast();

  const label = <T style={{ fontSize: 14, fontFamily: fonts.medium }}>Mises à jour</T>;
  const icon = <Icon as={DownloadCloud} size={18} c="text3" />;

  if (!u.enabled) {
    return <Row minHeight={54} left={icon} title={label} subtitle={`Version ${u.appVersion} · ${u.disabledReason ?? "Indisponibles"}`} />;
  }

  const running = u.current.embedded || !u.current.id ? "code intégré à l'application" : `mise à jour du ${dateHeure(u.current.createdAt)} · ${u.current.id.slice(0, 8)}`;
  const subtitle = u.ready ? "Mise à jour prête : redémarrez pour l'appliquer" : `Version ${u.appVersion} · ${running}`;

  async function search() {
    const result = await u.check({ manual: true });
    if (result === "a-jour") toast({ title: "trame est à jour", text: `Version ${u.appVersion}`, tone: "emeraude" });
    else if (result === "telechargee") toast({ title: "Mise à jour téléchargée", text: "Elle s'appliquera au prochain démarrage.", tone: "roi", action: { label: "Redémarrer", onPress: () => void u.restart() } });
    else if (result === "erreur") toast({ title: "Recherche impossible", text: "Vérifiez votre connexion puis réessayez.", tone: "rouge" });
  }

  return (
    <Row
      minHeight={54}
      left={icon}
      title={label}
      subtitle={subtitle}
      right={
        u.ready ? (
          <Button label="Redémarrer" variant="primary" size="xs" haptic="medium" onPress={() => void u.restart()} />
        ) : (
          <Button label="Rechercher" variant="secondary" size="xs" loading={u.busy} haptic="light" onPress={() => void search()} />
        )
      }
      accessibilityLabel={`Mises à jour. ${subtitle}`}
    />
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 12, right: 12 },
  /** L'ombre vit hors du conteneur arrondi : `overflow: hidden` la couperait sur iOS. */
  shadowBox: { borderRadius: radius.card },
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingVertical: 10,
    paddingLeft: 12,
    paddingRight: 8,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(10,10,11,0.12)",
    overflow: "hidden",
    backgroundColor: "transparent",
  },
  ic: { width: 34, height: 34, borderRadius: 11, backgroundColor: colors.roiTint, alignItems: "center", justifyContent: "center" },
  required: { backgroundColor: colors.bg, paddingHorizontal: 24, zIndex: 50 },
});
