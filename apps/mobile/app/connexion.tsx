import AsyncStorage from "@react-native-async-storage/async-storage";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowRight, Mail } from "lucide-react-native";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { Avatar } from "@/components/Avatar";
import { Logo } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Alert } from "@/components/Feedback";
import { Field, Input } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { Link } from "@/components/List";
import { PressableScale } from "@/components/Pressable";
import { Body, Screen } from "@/components/Screen";
import { T } from "@/components/Text";
import { authClient } from "@/lib/auth";
import { authMessage, EMAIL_RE } from "@/lib/authErrors";
import { haptic } from "@/lib/haptics";
import { LAST_ACCOUNT_KEY, useMe, type LastAccount } from "@/lib/session";
import { colors, fonts } from "@/theme";

function GoogleMark() {
  return (
    <Svg width={20} height={20} viewBox="0 0 48 48">
      <Path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z" />
      <Path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z" />
      <Path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6.1z" />
      <Path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z" />
    </Svg>
  );
}

function MicrosoftMark() {
  return (
    <Svg width={18} height={18} viewBox="0 0 22 22">
      <Rect width={10} height={10} fill="#F25022" />
      <Rect x={12} width={10} height={10} fill="#7FBA00" />
      <Rect y={12} width={10} height={10} fill="#00A4EF" />
      <Rect x={12} y={12} width={10} height={10} fill="#FFB900" />
    </Svg>
  );
}

/** Connexion (maquette Main) : code par e-mail ou mot de passe, Google / Microsoft. */
export default function Connexion() {
  const router = useRouter();
  const { refreshMe } = useMe();
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(params.email ?? "");
  const [password, setPassword] = useState("");
  const [withPassword, setWithPassword] = useState(false);
  const [busy, setBusy] = useState<null | "code" | "password" | "google" | "microsoft">(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<LastAccount | null>(null);

  // Retour haptique d'erreur quand une tentative échoue.
  useEffect(() => {
    if (error) haptic.error();
  }, [error]);

  useEffect(() => {
    void AsyncStorage.getItem(LAST_ACCOUNT_KEY)
      .then((raw) => {
        if (!raw) return;
        const acc = JSON.parse(raw) as LastAccount;
        setLast(acc);
        setEmail((e) => e || acc.email);
      })
      .catch(() => undefined);
  }, []);

  const emailOk = EMAIL_RE.test(email.trim());

  async function afterSignIn() {
    const me = await refreshMe();
    if (me && me.memberships.length > 1) router.replace("/espace");
    else router.replace("/");
  }

  async function submit() {
    setError(null);
    const mail = email.trim().toLowerCase();
    if (!EMAIL_RE.test(mail)) {
      setError("Saisissez une adresse e-mail valide.");
      return;
    }
    if (withPassword) {
      if (!password) {
        setError("Saisissez votre mot de passe.");
        return;
      }
      setBusy("password");
      try {
        const res = await authClient.signIn.email({ email: mail, password });
        if (res.error) setError(authMessage(res.error));
        else await afterSignIn();
      } catch {
        setError(authMessage({ status: 0 }));
      } finally {
        setBusy(null);
      }
      return;
    }
    setBusy("code");
    try {
      const res = await authClient.emailOtp.sendVerificationOtp({ email: mail, type: "sign-in" });
      if (res.error) setError(authMessage(res.error, "L'envoi du code a échoué. Réessayez."));
      else router.push({ pathname: "/otp", params: { email: mail } });
    } catch {
      setError(authMessage({ status: 0 }));
    } finally {
      setBusy(null);
    }
  }

  async function sso(provider: "google" | "microsoft") {
    setError(null);
    setBusy(provider);
    try {
      const res = await authClient.signIn.social({ provider, callbackURL: "/" });
      if (res.error) setError(authMessage(res.error, `La connexion ${provider === "google" ? "Google" : "Microsoft"} n'est pas disponible pour le moment.`));
      else await afterSignIn();
    } catch {
      setError(`La connexion ${provider === "google" ? "Google" : "Microsoft"} n'est pas encore disponible dans l'app. Utilisez le code par e-mail.`);
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen keyboard>
      <Body gap={22} contentStyle={{ paddingTop: 18, flexGrow: 1 }} bottomInset>
        <View style={styles.top}>
          <Logo />
          <Link label="Formations" onPress={() => router.push("/catalogue")} />
        </View>

        <View style={{ gap: 6, marginTop: 6 }}>
          <T v="largeTitle" accessibilityRole="header" maxFontSizeMultiplier={1.35}>
            {"Bon retour\nparmi nous."}
          </T>
          <T v="sub">Connectez-vous à votre espace de formation.</T>
        </View>

        {last ? (
          <Card row gap={12} onPress={() => setEmail(last.email)} accessibilityLabel={`Continuer en tant que ${last.name}`}>
            <Avatar initials={last.initials} size={44} />
            <View style={{ flex: 1, gap: 2 }}>
              <T v="h3" numberOfLines={1}>
                {last.name}
              </T>
              <T v="small" c="text3" numberOfLines={1}>
                {last.org} · {last.role.toLowerCase()}
              </T>
            </View>
            <View style={styles.goBtn}>
              <Icon as={ArrowRight} size={18} color={colors.onInk} />
            </View>
          </Card>
        ) : null}

        <View style={{ gap: 12 }}>
          <Field label="Adresse e-mail">
            <View>
              <View style={styles.inputIcon} pointerEvents="none">
                <Icon as={Mail} size={18} c="text4" />
              </View>
              <Input
                value={email}
                onChangeText={setEmail}
                placeholder="prenom.nom@exemple.re"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                autoComplete="email"
                textContentType="emailAddress"
                returnKeyType={withPassword ? "next" : "send"}
                onSubmitEditing={() => !withPassword && void submit()}
                height={52}
                style={{ paddingLeft: 42 }}
                accessibilityLabel="Adresse e-mail"
              />
            </View>
          </Field>
          {withPassword ? (
            <Field label="Mot de passe">
              <Input
                value={password}
                onChangeText={setPassword}
                secureTextEntry
                autoComplete="password"
                textContentType="password"
                returnKeyType="go"
                onSubmitEditing={() => void submit()}
                height={52}
                accessibilityLabel="Mot de passe"
              />
            </Field>
          ) : null}
          {error ? <Alert tone="rouge">{error}</Alert> : null}
          <Button
            label={withPassword ? "Se connecter" : "Recevoir un code par e-mail"}
            variant="primary"
            loading={busy === "code" || busy === "password"}
            disabled={!emailOk || !!busy}
            onPress={() => void submit()}
            haptic
          />
          <Button
            label={withPassword ? "Plutôt recevoir un code" : "Utiliser un mot de passe"}
            variant="ghost"
            size="sm"
            onPress={() => {
              setWithPassword((v) => !v);
              setError(null);
            }}
          />
        </View>

        <View style={styles.or}>
          <View style={styles.hr} />
          <T v="small" c="text4">
            ou continuer avec
          </T>
          <View style={styles.hr} />
        </View>

        <View style={{ gap: 10 }}>
          <PressableScale style={({ pressed }) => [styles.sso, pressed && { backgroundColor: colors.bg3 }]} haptic="light" onPress={() => void sso("google")} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Continuer avec Google">
            <GoogleMark />
            <T style={styles.ssoText}>Google</T>
          </PressableScale>
          <PressableScale style={({ pressed }) => [styles.sso, pressed && { backgroundColor: colors.bg3 }]} haptic="light" onPress={() => void sso("microsoft")} disabled={!!busy} accessibilityRole="button" accessibilityLabel="Continuer avec Microsoft">
            <MicrosoftMark />
            <T style={styles.ssoText}>Microsoft</T>
          </PressableScale>
        </View>

        <View style={{ marginTop: "auto", flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 4 }}>
          <T v="small" c="text4">
            Pas encore inscrit·e ?
          </T>
          <PressableScale onPress={() => router.push("/catalogue")} accessibilityRole="link" hitSlop={12} scaleTo={0.95} style={({ pressed }) => pressed && { opacity: 0.6 }}>
            <T v="small" style={{ fontFamily: fonts.semibold, textDecorationLine: "underline" }}>
              Découvrir les formations
            </T>
          </PressableScale>
        </View>
      </Body>
    </Screen>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  goBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
  inputIcon: { position: "absolute", left: 14, top: 0, bottom: 0, justifyContent: "center", zIndex: 1 },
  or: { flexDirection: "row", alignItems: "center", gap: 12 },
  hr: { flex: 1, height: 1, backgroundColor: colors.line },
  sso: { height: 52, borderRadius: 14, borderCurve: "continuous", borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  ssoText: { fontFamily: fonts.medium, fontSize: 15, color: colors.text },
});
