import { BookOpen, ExternalLink, FileSignature, FileText, Folder, Signature } from "lucide-react-native";
import { useState } from "react";
import { Linking, View } from "react-native";
import type { DocumentItem, DocumentsResponse } from "@api/types";
import { Badge } from "@/components/Badge";
import { Button } from "@/components/Button";
import { Card } from "@/components/Card";
import { Progress } from "@/components/Controls";
import { Alert, Empty, Loader, OfflineBanner } from "@/components/Feedback";
import { Icon } from "@/components/Icon";
import { IconBox, List, Row, Section } from "@/components/List";
import { Body, HeaderBar, Screen } from "@/components/Screen";
import { Sheet } from "@/components/Sheet";
import { T } from "@/components/Text";
import { api, ApiError, invalidate, useApi } from "@/lib/api";
import { API_URL } from "@/lib/config";
import { dateCourte, dateLongue, pluriel } from "@/lib/format";
import { useMe } from "@/lib/session";
import { useToast } from "@/lib/toast";
import { colors } from "@/theme";

const FOLDER_KINDS: Record<string, string[]> = {
  contrat: ["cerfa", "convention"],
  convocations: ["convocation"],
  releves: ["releve", "attestation", "certificat_realisation", "pv"],
  justificatifs: ["justificatif"],
};

type Opened = { id: string; title: string; kindLabel: string; url: string | null; content: string | null; status: string };

/** Rend lisible le contenu stocké d'un document (texte brut ou JSON). */
function readable(content: string | null): string | null {
  if (!content) return null;
  try {
    const j = JSON.parse(content) as Record<string, unknown>;
    return Object.entries(j)
      .filter(([k, v]) => k !== "signature" && v != null && typeof v !== "object")
      .map(([k, v]) => `${k} : ${String(v)}`)
      .join("\n");
  } catch {
    return content.replace(/<[^>]+>/g, " ").replace(/\s+\n/g, "\n").trim();
  }
}

/** Documents (maquette Documents) : livret, documents à signer, classeurs. */
export default function Documents() {
  const { me } = useMe();
  const toast = useToast();
  const state = useApi<DocumentsResponse>("/documents");
  const [folder, setFolder] = useState<string | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const isLearner = me?.area === "apprenant" || me?.area === "candidat";

  async function open(d: DocumentItem) {
    setBusy(d.id);
    try {
      const res = await api<Opened>("/documents", { body: { action: "read", id: d.id } });
      setOpened(res);
    } catch (e) {
      toast({ title: "Ouverture impossible", text: e instanceof ApiError ? e.message : undefined, tone: "rouge" });
    } finally {
      setBusy(null);
    }
  }

  async function sign(action: "sign" | "sign-livret", id: string, title: string) {
    setBusy(id);
    try {
      await api("/documents", { body: { action, id } });
      invalidate("/documents");
      setOpened(null);
      toast({ title: "Document signé", text: title, tone: "emeraude" });
    } catch (e) {
      toast({ title: "Signature impossible", text: e instanceof ApiError ? e.message : undefined, tone: "rouge" });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Screen soft>
      <HeaderBar title="Documents" />
      <Body gap={14} onRefresh={() => void state.reload()} refreshing={state.refreshing}>
        <OfflineBanner />
        <Loader state={state} rows={4}>
          {(data) => {
            const recent = folder ? data.recent.filter((d) => FOLDER_KINDS[folder]?.includes(d.kind)) : data.recent;
            return (
              <>
                {data.livret ? (
                  <Card gap={12}>
                    <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
                      <IconBox icon={BookOpen} tone="ink" />
                      <View style={{ flex: 1 }}>
                        <T v="h3">Livret d'apprentissage</T>
                        <T v="small" c="text3">
                          {data.livret.period}
                          {!isLearner ? ` · ${data.livret.learnerName}` : ""}
                        </T>
                      </View>
                      {data.livret.learnerSignedAt ? (
                        <Badge label="Signé" tone="emeraude" />
                      ) : data.livret.tutorSignedAt ? (
                        <Badge label="À signer" tone="roi" />
                      ) : (
                        <Badge label="En cours" tone="outline" />
                      )}
                    </View>
                    <View style={{ gap: 6 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                        <T v="small" c="text3">
                          Compétences évaluées par votre tuteur
                        </T>
                        <T v="small" w="semibold" num>
                          {data.livret.evaluated} / {data.livret.total}
                        </T>
                      </View>
                      <Progress value={data.livret.total ? data.livret.evaluated / data.livret.total : 0} tone="roi" />
                    </View>
                    {data.livret.tutorComment ? (
                      <Card tone="sunk" padding={12}>
                        <T v="small">
                          « {data.livret.tutorComment} »{" "}
                          <T v="small" c="text4">
                            — {data.livret.tutorName ?? "votre tuteur"}
                          </T>
                        </T>
                      </Card>
                    ) : null}
                    {data.livret.skills.length ? (
                      <View style={{ gap: 4 }}>
                        {data.livret.skills.map((s) => (
                          <View key={s.skill} style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                            <T v="xs" c="text2" style={{ flex: 1 }}>
                              {s.skill}
                            </T>
                            <T v="xs" w="semibold" num>
                              {s.level ? `${s.level} / 4` : "—"}
                            </T>
                          </View>
                        ))}
                      </View>
                    ) : null}
                    {isLearner && data.livret.tutorSignedAt && !data.livret.learnerSignedAt ? (
                      <Button label="Signer le livret" variant="roi" size="md" icon={Signature} loading={busy === data.livret.id} onPress={() => data.livret && void sign("sign-livret", data.livret.id, "Livret d'apprentissage")} haptic />
                    ) : null}
                    {data.livret.learnerSignedAt ? (
                      <T v="xs" style={{ color: colors.emeraudeInk }}>
                        Signé le {dateLongue(data.livret.learnerSignedAt)}
                      </T>
                    ) : null}
                  </Card>
                ) : null}

                <View style={{ gap: 8 }}>
                  <Section title="À traiter" />
                  {data.toSign.length ? (
                    <List>
                      {data.toSign.map((d) => (
                        <Row
                          key={d.id}
                          title={d.title}
                          subtitle={[d.kindLabel, d.learnerName && !isLearner ? d.learnerName : null, `depuis le ${dateCourte(d.createdAt)}`].filter(Boolean).join(" · ")}
                          left={<IconBox icon={FileSignature} tone="roi" />}
                          right={<Badge label="À signer" tone="roi" />}
                          onPress={() => void open(d)}
                          disabled={busy === d.id}
                        />
                      ))}
                    </List>
                  ) : (
                    <Alert tone="emeraude" title="Rien à signer">
                      Vous êtes à jour de vos signatures.
                    </Alert>
                  )}
                </View>

                <View style={{ gap: 8 }}>
                  <Section title="Classeurs" right={folder ? <Button label="Tout afficher" variant="ghost" size="xs" onPress={() => setFolder(null)} /> : undefined} />
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    {data.folders.map((f) => (
                      <Card
                        key={f.key}
                        padding={14}
                        gap={4}
                        onPress={() => setFolder(folder === f.key ? null : f.key)}
                        style={{ flexBasis: "45%", flexGrow: 1, borderColor: folder === f.key ? colors.ink : colors.line }}
                        accessibilityLabel={`${f.label}, ${pluriel(f.count, "fichier", "fichiers")}`}
                      >
                        <Icon as={Folder} size={18} c={folder === f.key ? "text" : "text3"} />
                        <T v="small" w="semibold">
                          {f.label}
                        </T>
                        <T v="xs" c="text4">
                          {pluriel(f.count, "fichier", "fichiers")}
                        </T>
                      </Card>
                    ))}
                  </View>
                </View>

                <View style={{ gap: 8 }}>
                  <Section title={folder ? (data.folders.find((f) => f.key === folder)?.label ?? "Documents") : "Récents"} />
                  {recent.length ? (
                    <List>
                      {recent.map((d) => (
                        <Row
                          key={d.id}
                          title={d.title}
                          subtitle={[d.kindLabel, dateCourte(d.createdAt), d.signedAt ? "signé" : null].filter(Boolean).join(" · ")}
                          left={<IconBox icon={FileText} />}
                          onPress={() => void open(d)}
                          disabled={busy === d.id}
                        />
                      ))}
                    </List>
                  ) : (
                    <Empty icon={FileText} title="Aucun document" text={folder ? "Ce classeur est vide pour l'instant." : "Vos documents apparaîtront ici."} />
                  )}
                </View>
              </>
            );
          }}
        </Loader>
      </Body>

      {opened ? (
        <Sheet
          visible
          onClose={() => setOpened(null)}
          title={opened.title}
          subtitle={opened.kindLabel}
          footer={
            <>
              {opened.url ? (
                <Button
                  label="Ouvrir le fichier"
                  icon={ExternalLink}
                  onPress={() => {
                    const url = opened.url?.startsWith("/") ? `${API_URL}${opened.url}` : (opened.url ?? "");
                    void Linking.openURL(url).catch(() => toast({ title: "Impossible d'ouvrir le fichier", tone: "rouge" }));
                  }}
                />
              ) : null}
              {opened.status === "a_signer" ? <Button label="Signer le document" variant="roi" icon={Signature} loading={busy === opened.id} onPress={() => void sign("sign", opened.id, opened.title)} haptic /> : null}
            </>
          }
        >
          {readable(opened.content) ? (
            <Card tone="sunk" padding={14}>
              <T v="small">{readable(opened.content)}</T>
            </Card>
          ) : (
            <T v="small" c="text3">
              {opened.url ? "Ce document s'ouvre dans votre navigateur." : "Aperçu indisponible : ce document est consultable depuis votre espace web."}
            </T>
          )}
          {opened.status === "a_signer" ? (
            <T v="xs" c="text4">
              En signant, vous attestez avoir pris connaissance de ce document. La signature est horodatée et conservée par le centre.
            </T>
          ) : null}
        </Sheet>
      ) : null}
    </Screen>
  );
}
