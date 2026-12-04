import { isStaff } from "@trame/core";
import { Redirect, useRouter, type Href } from "expo-router";
import { BookOpen, Briefcase, Check, GraduationCap, LayoutGrid } from "lucide-react-native";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { Membership, MobileArea } from "@api/types";
import { Avatar } from "@/components/Avatar";
import { Button } from "@/components/Button";
import { Alert } from "@/components/Feedback";
import { Icon } from "@/components/Icon";
import { IconBox, List, Row, Section } from "@/components/List";
import { PressableScale } from "@/components/Pressable";
import { Body, Foot, Header, HeaderBar, Screen } from "@/components/Screen";
import { T } from "@/components/Text";
import { ApiError } from "@/lib/api";
import { homeFor, useMe } from "@/lib/session";
import { colors } from "@/theme";

const TYPE_LABEL: Record<string, string> = { cfa: "CFA", of: "Organisme de formation", cfa_of: "CFA et organisme de formation" };

function areaOf(role: string): MobileArea {
  if (role === "formateur") return "formateur";
  if (role === "tuteur") return "tuteur";
  if (role === "apprenant") return "apprenant";
  if (role === "candidat") return "candidat";
  return isStaff(role) ? "direction" : "apprenant";
}

const AREA: Record<MobileArea, { icon: typeof BookOpen; sub: string }> = {
  apprenant: { icon: GraduationCap, sub: "Planning, émargement, notes, documents" },
  candidat: { icon: GraduationCap, sub: "Suivi de votre candidature" },
  formateur: { icon: BookOpen, sub: "Séances, appel, saisie des notes" },
  tuteur: { icon: Briefcase, sub: "Suivi de l'apprenti, livret, absences" },
  direction: { icon: LayoutGrid, sub: "Pilotage, validations, alertes" },
};

function initialsOf(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
}

/** Choix de l'espace de travail (maquette Espace) : centre puis rôle dans ce centre. */
export default function Espace() {
  const router = useRouter();
  const { me, signedIn, ready, switchSpace } = useMe();
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (me && !selected) setSelected(me.org.id);
  }, [me, selected]);

  if (ready && !signedIn) return <Redirect href="/connexion" />;
  if (!me) return <Screen soft>{null}</Screen>;

  const spaces: Membership[] = me.memberships;
  const current = spaces.find((s) => s.organizationId === selected) ?? spaces.find((s) => s.active);
  const area = current ? areaOf(current.role) : me.area;
  const canGoBack = router.canGoBack();

  async function next() {
    if (!current) return;
    setError(null);
    if (current.organizationId === me?.org.id) {
      router.replace(homeFor(me.area) as Href);
      return;
    }
    setBusy(true);
    try {
      const res = await switchSpace(current.organizationId);
      router.dismissAll();
      router.replace(homeFor(res?.area) as Href);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Impossible de changer d'espace.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen soft>
      {canGoBack ? <HeaderBar title="Changer d'espace" subtle /> : null}
      <Header
        nav={!canGoBack}
        overline={
          <T v="eyebrow" numberOfLines={1}>
            Connecté·e · {me.user.email}
          </T>
        }
        title="Où travaillez-vous aujourd'hui ?"
      />
      <Body gap={18}>
        <View style={{ gap: 8 }}>
          <Section title="Espace" />
          {spaces.map((s) => {
            const on = s.organizationId === current?.organizationId;
            return (
              <PressableScale
                key={s.organizationId}
                accessibilityRole="radio"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${s.name}, ${s.roleLabel}`}
                haptic={on ? false : "selection"}
                onPress={() => setSelected(s.organizationId)}
                style={[styles.space, { borderColor: on ? colors.ink : colors.line }]}
              >
                <Avatar initials={initialsOf(s.name)} size={42} square />
                <View style={{ flex: 1, gap: 2 }}>
                  <T v="h3">{s.name}</T>
                  <T v="small" c="text3">
                    {[TYPE_LABEL[s.type] ?? s.type, s.city].filter(Boolean).join(" · ")}
                  </T>
                </View>
                {on ? (
                  <View style={styles.check}>
                    <Icon as={Check} size={14} color={colors.onInk} strokeWidth={3} />
                  </View>
                ) : null}
              </PressableScale>
            );
          })}
        </View>

        {current ? (
          <View style={{ gap: 8 }}>
            <Section title="Votre rôle dans cet espace" />
            <List>
              <Row title={current.roleLabel} subtitle={AREA[area].sub} left={<IconBox icon={AREA[area].icon} tone="ink" />} />
            </List>
            <T v="xs" c="text4">
              Un même compte peut cumuler plusieurs rôles et plusieurs centres. Vous changez d'espace à tout moment depuis votre profil.
            </T>
          </View>
        ) : null}
        {error ? <Alert tone="rouge">{error}</Alert> : null}
      </Body>
      <Foot>
        <Button label="Continuer" variant="primary" loading={busy} disabled={!current} onPress={() => void next()} haptic />
      </Foot>
    </Screen>
  );
}

const styles = StyleSheet.create({
  space: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 72, padding: 14, borderRadius: 18, borderCurve: "continuous", borderWidth: 1.5, backgroundColor: colors.bg },
  check: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
});
