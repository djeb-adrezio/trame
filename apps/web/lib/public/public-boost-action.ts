"use server";
import { boostText } from "@trame/ai";
import { dateCourte } from "@trame/core";
import { headers } from "next/headers";
import { fundingLabel, getCentre, kindModes, levelLabel, listCatalogue } from "./catalog";

export type PublicBoostState = {
  ok: boolean; error?: string; question?: string; answer?: string; fallback?: boolean;
  suggestions?: Array<{ title: string; href: string; meta: string }>;
};

const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 12) return true;
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return false;
}

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/**
 * Boost sur le catalogue public : oriente un visiteur vers les formations du centre.
 * Aucune donnée personnelle n'est demandée ni conservée.
 */
export async function askCatalogueBoost(_prev: PublicBoostState, form: FormData): Promise<PublicBoostState> {
  const slug = String(form.get("slug") ?? "");
  const formationSlug = String(form.get("formation") ?? "") || null;
  const question = String(form.get("question") ?? "").trim().slice(0, 500);
  if (question.length < 4) return { ok: false, error: "Décrivez votre situation ou votre question en quelques mots." };
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
  if (limited(ip)) return { ok: false, error: "Trop de questions en peu de temps. Réessayez dans quelques minutes." };

  const centre = await getCentre(slug);
  if (!centre || centre.tenant.status === "suspendu") return { ok: false, error: "Catalogue indisponible." };
  const items = await listCatalogue(centre.org.id);
  const focus = formationSlug ? items.find((f) => f.slug === formationSlug) ?? null : null;

  const lines = items.map((f) => `- « ${f.title} » (${[levelLabel(f.level), kindModes(f.kind).join(" ou "), f.durationLabel, f.fundings.map(fundingLabel).join("/"), f.next ? `prochaine rentrée ${dateCourte(f.next.startDate)}` : null, f.cities.join(", ")].filter(Boolean).join(" ; ")})`);
  const focusText = focus
    ? `\nLe visiteur consulte la fiche « ${focus.title} » : prérequis ${focus.prerequisites ?? "non précisés"} ; public ${focus.audience ?? "tout public"} ; délais d'accès ${focus.accessDelay ?? "nous consulter"} ; rythme ${focus.rhythm ?? "—"} ; tarif ${focus.priceLabel ?? (focus.priceCents ? `${Math.round(focus.priceCents / 100)} € TTC` : "nous consulter")} ; accessibilité : ${focus.accessibility ?? "—"}.`
    : "";
  const prompt = `Centre : ${centre.org.name} (${centre.tenant.city ?? "La Réunion"}). Référent handicap : ${centre.tenant.referents?.handicap ?? "à contacter"}.
Catalogue :
${lines.join("\n")}${focusText}

Question du visiteur : « ${question} »

Réponds en 4 à 7 phrases, au vouvoiement, en français simple. Appuie-toi UNIQUEMENT sur le catalogue ci-dessus : cite au plus 3 formations par leur titre exact entre guillemets « », explique pourquoi elles conviennent et quel financement est possible (apprentissage gratuit et rémunéré pour l'alternant, CPF, France Travail, Région…). N'invente ni tarif ni date. Termine en invitant à se pré-inscrire ou à contacter le centre.`;

  // Repli : correspondance par mots-clés
  const words = norm(question).split(/[^a-z0-9+]+/).filter((w) => w.length > 2);
  const score = (f: (typeof items)[number]) => {
    const hay = norm([f.title, f.domain, f.subtitle, f.kind, kindModes(f.kind).join(" "), f.fundings.map(fundingLabel).join(" "), f.cities.join(" "), f.programme.map((b) => b.title).join(" ")].join(" "));
    let s = 0;
    for (const w of words) if (hay.includes(w)) s += 2;
    if (/altern|apprenti/.test(norm(question)) && f.kind !== "continue") s += 3;
    if (/emploi|chomage|france travail|reconversion|cpf/.test(norm(question)) && (f.fundings.includes("cpf") || f.fundings.includes("france_travail") || f.kind !== "apprentissage")) s += 3;
    if (focus && f.id === focus.id) s += 4;
    return s;
  };
  const ranked = [...items].sort((a, b) => score(b) - score(a)).filter((f) => score(f) > 0).slice(0, 3);
  const fallbackText = ranked.length
    ? `Voici les formations de ${centre.org.name} qui semblent correspondre à votre demande. Ouvrez leur fiche pour vérifier les prérequis, les dates et les financements, puis pré-inscrivez-vous gratuitement : l'équipe vous recontacte pour en parler.`
    : `Je n'ai pas trouvé de formation qui corresponde clairement à votre demande dans ce catalogue. Le plus simple est de contacter l'équipe de ${centre.org.name}${centre.tenant.phone ? ` au ${centre.tenant.phone}` : ""} : elle vous orientera.`;

  const res = await boostText({ organizationId: centre.org.id, feature: "catalogue.orientation" }, prompt, { fast: true, maxTokens: 450, fallback: fallbackText });
  const answer = res.fallback || !res.data ? fallbackText : res.data;

  const cited = res.fallback ? ranked : items.filter((f) => norm(answer).includes(norm(f.title))).slice(0, 3);
  const list = (cited.length ? cited : ranked).map((f) => ({
    title: f.title,
    href: `/c/${centre.org.slug}/${f.slug}`,
    meta: [levelLabel(f.level), kindModes(f.kind).join(" · "), f.next ? `rentrée le ${dateCourte(f.next.startDate)}` : null].filter(Boolean).join(" · "),
  }));
  return { ok: true, question, answer, fallback: res.fallback, suggestions: list };
}
