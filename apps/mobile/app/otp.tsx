import { useLocalSearchParams, useRouter } from "expo-router";
import { Mail } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from "react-native-reanimated";
import { Button } from "@/components/Button";
import { Alert } from "@/components/Feedback";
import { IconBox } from "@/components/List";
import { Body, Foot, HeaderBar, Screen } from "@/components/Screen";
import { T } from "@/components/Text";
import { authClient } from "@/lib/auth";
import { authMessage } from "@/lib/authErrors";
import { haptic } from "@/lib/haptics";
import { useReducedMotion } from "@/lib/motion";
import { useMe } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { colors, fonts, motion } from "@/theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Case d'un chiffre : petit rebond à ressort à la saisie. */
function OtpBox({ char, active, error }: { char: string; active: boolean; error: boolean }) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  useEffect(() => {
    if (char && !reduce) scale.value = withSequence(withSpring(1.08, motion.snappy), withSpring(1, motion.spring));
  }, [char, reduce, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <Animated.View style={[styles.box, active && styles.boxOn, error && styles.boxErr, style]}>
      <T style={styles.digit} num>
        {char}
      </T>
    </Animated.View>
  );
}

const LEN = 6;
const RESEND_AFTER = 42;

/** Saisie du code à 6 chiffres reçu par e-mail (maquette Otp). */
export default function Otp() {
  const router = useRouter();
  const toast = useToast();
  const { refreshMe } = useMe();
  const { email = "" } = useLocalSearchParams<{ email?: string }>();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState(RESEND_AFTER);
  const [focused, setFocused] = useState(true);
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
  const reduce = useReducedMotion();
  const shake = useSharedValue(0);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));

  // Code refusé : secousse horizontale (façon iOS) et retour haptique d'erreur.
  useEffect(() => {
    if (!error) return;
    haptic.error();
    if (!reduce) shake.value = withSequence(withTiming(-10, { duration: 50 }), withTiming(10, { duration: 70 }), withTiming(-6, { duration: 70 }), withTiming(6, { duration: 70 }), withSpring(0, motion.snappy));
  }, [error, reduce, shake]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function verify(value = code) {
    if (value.length !== LEN || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await authClient.signIn.emailOtp({ email, otp: value });
      if (res.error) {
        setError(authMessage(res.error, "Ce code n'est pas valide."));
        setCode("");
        input.current?.focus();
        return;
      }
      const me = await refreshMe();
      router.dismissAll();
      router.replace(me && me.memberships.length > 1 ? "/espace" : "/");
    } catch {
      setError(authMessage({ status: 0 }));
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError(null);
    try {
      const res = await authClient.emailOtp.sendVerificationOtp({ email, type: "sign-in" });
      if (res.error) setError(authMessage(res.error, "L'envoi du code a échoué."));
      else {
        setWait(RESEND_AFTER);
        setCode("");
        toast({ title: "Nouveau code envoyé", text: email });
      }
    } catch {
      setError(authMessage({ status: 0 }));
    }
  }

  const m = Math.floor(wait / 60);
  const s = String(wait % 60).padStart(2, "0");

  return (
    <Screen keyboard>
      <HeaderBar />
      <Body gap={24} contentStyle={{ paddingTop: 8 }}>
        <IconBox icon={Mail} size={52} />
        <View style={{ gap: 8 }}>
          <T v="largeTitle" accessibilityRole="header" maxFontSizeMultiplier={1.35}>
            Vérifiez vos e-mails
          </T>
          <T v="sub">
            Nous avons envoyé un code à 6 chiffres à <T style={{ fontFamily: fonts.semibold, color: colors.text }}>{email}</T>
          </T>
        </View>

        <AnimatedPressable onPress={() => input.current?.focus()} style={[styles.otp, shakeStyle]} accessible={false}>
          {Array.from({ length: LEN }, (_, i) => {
            const active = focused && (i === code.length || (i === LEN - 1 && code.length === LEN));
            return <OtpBox key={i} char={code[i] ?? ""} active={active} error={!!error} />;
          })}
          <TextInput
            ref={input}
            value={code}
            onChangeText={(v) => {
              const digits = v.replace(/\D/g, "").slice(0, LEN);
              setCode(digits);
              if (error) setError(null);
              if (digits.length === LEN) void verify(digits);
            }}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            autoFocus
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={LEN}
            style={styles.hidden}
            accessibilityLabel="Code à 6 chiffres"
            caretHidden
          />
        </AnimatedPressable>

        <View style={styles.resend}>
          {wait > 0 ? (
            <T v="small" c="text3">
              Renvoyer le code dans{" "}
              <T style={{ fontFamily: fonts.semibold, color: colors.text }} num>
                {m}:{s}
              </T>
            </T>
          ) : (
            <T v="small" c="text3">
              Vous n'avez rien reçu ?
            </T>
          )}
          <Button label="Renvoyer" variant="ghost" size="sm" disabled={wait > 0} onPress={() => void resend()} />
        </View>

        {error ? <Alert tone="rouge">{error}</Alert> : null}

        <Alert tone="roi">Le code expire dans 10 minutes. Pas reçu ? Pensez à vérifier vos courriers indésirables.</Alert>
      </Body>
      <Foot>
        <Button label="Valider le code" variant="primary" loading={busy} disabled={code.length !== LEN} onPress={() => void verify()} haptic />
        <Button label="Changer d'adresse e-mail" variant="ghost" size="sm" onPress={() => router.back()} />
      </Foot>
    </Screen>
  );
}

const styles = StyleSheet.create({
  otp: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  box: { flex: 1, maxWidth: 52, height: 60, borderRadius: 12, borderCurve: "continuous", borderWidth: 1, borderColor: colors.line, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg },
  boxOn: { borderColor: colors.ink, borderWidth: 2 },
  boxErr: { borderColor: colors.rouge },
  digit: { fontFamily: fonts.display, fontSize: 26, color: colors.text },
  hidden: { position: "absolute", width: 1, height: 1, opacity: 0 },
  resend: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
