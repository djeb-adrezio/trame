import { useRouter } from "expo-router";
import { ChevronRight, Clock, GraduationCap, MapPin, Search } from "lucide-react-native";
import { useMemo, useState } from "react";
import { View } from "react-native";
import type { PublicCatalogueResponse, PublicFormation } from "@api/types";
import { Avatar } from "@/components/Avatar";
import { Badge } from "@/components/Badge";
import { BoostCard, BoostMark } from "@/components/Brand";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { HScroll, Pill } from "@/components/Controls";
import { Empty, Loader, OfflineBanner } from "@/components/Feedback";
import { Input } from "@/components/Field";
import { Icon } from "@/components/Icon";
import { Section } from "@/components/List";
import { Body, Header, Screen } from "@/components/Screen";
import { T } from "@/components/Text";
import { useApi } from "@/lib/api";
import { CATALOGUE_SLUG } from "@/lib/config";
import { moisAnnee, pluriel } from "@/lib/format";
import { fundingBadge, MODE_LABEL } from "@/lib/catalogue";
import { useMe } from "@/lib/session";
import { colors, fonts } from "@/theme";

function normalize(s: string) {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Catalogue public (maquette Catalogue) : consultable sans compte. */
export default function Catalogue() {
  const router = useRouter();
  const { signedIn } = useMe();
  const state = useApi<PublicCatalogueResponse>(`/public/catalogue/${CATALOGUE_SLUG}`);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<string>("all");

  const cities = useMemo(() => [...new Set((state.data?.formations ?? []).flatMap((f) => f.cities))].sort().slice(0, 4), [state.data]);
  const filters = [
    { key: "all", label: "Toutes" },
    { key: "alt", label: "Alternance" },
    { key: "fc", label: "Formation continue" },
    { key: "cpf", label: "Éligible CPF" },
    ...cities.map((c) => ({ key: `city:${c}`, label: c })),
  ];

  const items = useMemo(() => {
    const needle = normalize(q.trim());
    return (state.data?.formations ?? [])
      .filter((f) => {
        if (filter === "alt" && f.kind === "continue") return false;
        if (filter === "fc" && f.kind === "apprentissage") return false;
        if (filter === "cpf" && !f.cpf) return false;
        if (filter.startsWith("city:") && !f.cities.includes(filter.slice(5))) return false;
        if (!needle) return true;
        return normalize([f.title, f.subtitle, f.domain, f.levelLabel, f.cities.join(" "), f.rncpCode].filter(Boolean).join(" ")).includes(needle);
      })
      .sort((a, b) => (a.nextSession?.startDate ?? "9999").localeCompare(b.nextSession?.startDate ?? "9999"));
  }, [state.data, q, filter]);

  const org = state.data?.org;
  const initials = (org?.name ?? "··")
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");

  return (
    <Screen soft keyboard>
      <Header
        overline={
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Avatar initials={initials} size={36} ink square />
            <View>
              <T v="h3">{org?.name ?? "Catalogue"}</T>
              <T v="xs" c="text4">
                Formations · La Réunion
              </T>
            </View>
          </View>
        }
        right={signedIn ? <Button label="Mon espace" size="sm" onPress={() => router.replace("/")} /> : <Button label="Se connecter" size="sm" onPress={() => (router.canGoBack() ? router.back() : router.replace("/connexion"))} />}
      />
      <Body gap={14} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
        <OfflineBanner />
        <T v="mTitle" style={{ fontSize: 25, lineHeight: 28 }} accessibilityRole="header">
          {org?.tagline ?? "Trouvez la formation qui vous lance."}
        </T>
        <View>
          <View style={{ position: "absolute", left: 14, top: 0, bottom: 0, justifyContent: "center", zIndex: 1 }} pointerEvents="none">
            <Icon as={Search} size={18} c="text4" />
          </View>
          <Input value={q} onChangeText={setQ} placeholder="Métier, diplôme, ville…" height={52} style={{ paddingLeft: 42 }} returnKeyType="search" accessibilityLabel="Rechercher une formation" />
        </View>
        <HScroll>
          {filters.map((f) => (
            <Pill key={f.key} label={f.label} on={filter === f.key} onPress={() => setFilter(f.key)} />
          ))}
        </HScroll>
        <BoostCard row onPress={() => router.push(signedIn ? "/boost" : "/connexion")}>
          <BoostMark />
          <T v="small" style={{ flex: 1 }}>
            <T v="small" style={{ fontFamily: fonts.semibold, color: colors.mauve }}>
              Pas sûr·e de votre choix ?
            </T>{" "}
            {signedIn ? "Décrivez votre projet, Boost vous oriente." : "Créez votre accès : Boost vous oriente selon votre projet."}
          </T>
          <Icon as={ChevronRight} size={18} c="mauve" />
        </BoostCard>
        <Loader state={state} rows={3}>
          {() => (
            <>
              <Section title={pluriel(items.length, "formation", "formations")} right={<T v="xs" c="text4">Tri : prochaine rentrée</T>} />
              {items.length ? (
                items.map((f) => {
                  const fund = fundingBadge(f);
                  return (
                    <Card key={f.id} gap={10} onPress={() => router.push({ pathname: "/catalogue/[formation]", params: { formation: f.slug } })} accessibilityLabel={`${f.title}. Voir la formation`}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                        <Badge label={MODE_LABEL[f.kind] ?? f.kind} tone="outline" />
                        {fund ? <Badge label={fund.label} tone={fund.tone} /> : null}
                      </View>
                      <T v="h3" style={{ fontSize: 16 }}>
                        {f.title}
                      </T>
                      <View style={{ flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 4 }}>
                        {f.levelLabel ? <Meta icon={GraduationCap} text={f.levelLabel} /> : null}
                        {f.durationLabel ? <Meta icon={Clock} text={f.durationLabel} /> : null}
                        {f.cities.length ? <Meta icon={MapPin} text={f.cities.join(", ")} /> : null}
                      </View>
                      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                        <T v="small" c="text4">
                          {f.nextSession ? `Rentrée ${moisAnnee(f.nextSession.startDate)}` : "Entrées toute l'année"}
                        </T>
                        <T v="small" w="semibold">
                          Voir la formation
                        </T>
                      </View>
                    </Card>
                  );
                })
              ) : (
                <Empty icon={Search} title="Aucune formation trouvée" text="Essayez un autre mot-clé ou retirez un filtre." action={<Button label="Tout afficher" size="sm" onPress={() => { setQ(""); setFilter("all"); }} />} />
              )}
            </>
          )}
        </Loader>
      </Body>
    </Screen>
  );
}

function Meta({ icon, text }: { icon: typeof MapPin; text: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Icon as={icon} size={14} c="text3" />
      <T v="small" c="text3">
        {text}
      </T>
    </View>
  );
}
