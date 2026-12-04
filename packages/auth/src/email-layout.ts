/**
 * Gabarit des e-mails de trame.
 *
 * Conçu pour les clients mail réels : tables et styles en ligne, 600 px au plus,
 * adapté au mobile, bouton « bulletproof » (VML pour Outlook), texte d'aperçu,
 * mode sombre en complément (`color-scheme` + `prefers-color-scheme`, ignoré sans
 * dommage par Gmail), images PNG avec texte alternatif, et version texte brut
 * produite à partir du même contenu.
 *
 * L'espace émetteur (`brand`) remplace la marque trame : logo, nom et couleur
 * (bandeau, bouton, pastilles), avec mention « envoyé avec trame » en pied de page.
 */
import { env } from "@trame/env";

/**
 * Espace au nom duquel l'e-mail est envoyé (Paramètres › Identité et personnalisation) :
 * son logo (adresse absolue), son nom et sa couleur remplacent la marque trame.
 */
export type MailBrand = { name: string; logoUrl?: string | null; color?: string | null };

/* ------------------------------------------------------------------ */
/* Couleurs (packages/ui/src/trame.css)                                */
/* ------------------------------------------------------------------ */

const C = {
  ink: "#0A0A0B",
  text2: "#3F3F46",
  muted: "#6B6B73",
  faint: "#A1A1AA",
  line: "#E4E4E7",
  line2: "#EFEFF1",
  bg: "#F4F4F5",
  box: "#FAFAFA",
  white: "#FFFFFF",
};

export type Tone = "neutral" | "brand" | "info" | "success" | "alert";

const TONES: Record<Tone, { bg: string; line: string; text: string; accent: string; dark: { bg: string; line: string; text: string } }> = {
  neutral: { bg: "#FAFAFA", line: "#E4E4E7", text: "#3F3F46", accent: "#52525B", dark: { bg: "#1E1E23", line: "#2A2A30", text: "#D4D4D8" } },
  brand: { bg: "#F5F0FF", line: "#DDD0FB", text: "#5B21B6", accent: "#6D28D9", dark: { bg: "#1E1631", line: "#3B2A66", text: "#C4B5FD" } },
  info: { bg: "#EFF4FF", line: "#C7D6FB", text: "#1E40AF", accent: "#1D4ED8", dark: { bg: "#121B33", line: "#24366A", text: "#B3C7FF" } },
  success: { bg: "#ECFDF5", line: "#A7F3D0", text: "#047857", accent: "#059669", dark: { bg: "#0F2A21", line: "#1F5A45", text: "#6EE7B7" } },
  alert: { bg: "#FEF2F2", line: "#F9CFCF", text: "#B91C1C", accent: "#DC2626", dark: { bg: "#2A1214", line: "#5A2226", text: "#FCA5A5" } },
};

/* ------------------------------------------------------------------ */
/* Illustrations (apps/web/public/email, générées par                  */
/* apps/web/scripts/email-images.ts à partir des icônes Lucide, ISC)   */
/* ------------------------------------------------------------------ */

export const ILLUSTRATIONS = {
  connexion: { alt: "Illustration : un cadenas, pour une connexion sécurisée", tone: "info" },
  securite: { alt: "Illustration : un bouclier coché, pour la sécurité du compte", tone: "info" },
  verification: { alt: "Illustration : une enveloppe cochée, pour la vérification de l'adresse", tone: "info" },
  invitation: { alt: "Illustration : une personne ajoutée à l'équipe", tone: "brand" },
  bienvenue: { alt: "Illustration : une fusée, pour le lancement de votre espace", tone: "brand" },
  bureau: { alt: "Illustration : un écran d'ordinateur coché, pour l'application de bureau", tone: "neutral" },
  inscription: { alt: "Illustration : un chapeau de diplômé, pour votre inscription", tone: "brand" },
  dossier: { alt: "Illustration : un dossier ouvert et des pièces jointes", tone: "info" },
  planning: { alt: "Illustration : un calendrier coché, une horloge et un lieu", tone: "info" },
  facture: { alt: "Illustration : une facture en euros et une carte de paiement", tone: "neutral" },
  signature: { alt: "Illustration : un document et un stylo, pour la signature", tone: "brand" },
  document: { alt: "Illustration : un document prêt à consulter", tone: "info" },
  message: { alt: "Illustration : une bulle de message", tone: "info" },
  alerte: { alt: "Illustration : un triangle d'avertissement", tone: "alert" },
  absence: { alt: "Illustration : un calendrier barré, pour une absence", tone: "alert" },
  succes: { alt: "Illustration : un badge de réussite et des confettis", tone: "success" },
  resultats: { alt: "Illustration : une médaille, pour vos résultats", tone: "brand" },
  echeance: { alt: "Illustration : un sablier, pour une échéance proche", tone: "brand" },
  support: { alt: "Illustration : une bouée, pour l'équipe support", tone: "info" },
} as const satisfies Record<string, { alt: string; tone: Tone }>;

export type Illustration = keyof typeof ILLUSTRATIONS;

/** Dimensions affichées des illustrations (fichiers en 2x : 1040 × 300). */
export const ILLUSTRATION_SIZE = { width: 520, height: 150 } as const;

/** Site public de trame en production (repli si l'URL configurée n'est pas publique). */
export const PUBLIC_WEB_FALLBACK = "https://trame-web.vercel.app";

const isPublicUrl = (u: string) => /^https:\/\//i.test(u) && !/\/\/(localhost|127\.0\.0\.1|\[::1\]|0\.0\.0\.0)(:|\/|$)/i.test(u);

/**
 * Adresse publique du site web : lien « trame » du pied des e-mails (images : `emailAssetsUrl`).
 * En production : `NEXT_PUBLIC_WEB_URL` (https://trame-web.vercel.app sur Vercel), avec
 * repli explicite sur cette adresse si la variable manque ou n'est pas publique (console
 * admin sans `NEXT_PUBLIC_WEB_URL`, par exemple). En développement : le serveur local,
 * pour que la galerie /dev/mails/modeles affiche les images sans déploiement.
 */
export function publicWebUrl(): string {
  const u = env.WEB_URL.replace(/\/+$/, "");
  if (isPublicUrl(u)) return u;
  return env.isProduction ? PUBLIC_WEB_FALLBACK : u;
}

/**
 * Base des images des e-mails (illustrations, marque). Les fichiers sont identiques partout :
 * ils sont donc servis par le site en ligne, que l'e-mail parte du développement, de la console
 * ou du web. `EMAIL_ASSETS_URL` permet de changer d'hôte (domaine définitif, CDN) ; sans elle,
 * https://trame-web.vercel.app. Évite les images cassées quand `NEXT_PUBLIC_WEB_URL` désigne
 * un domaine pas encore en service (app.trame.re dans `.env.local`).
 */
export function emailAssetsUrl(): string {
  const u = process.env.EMAIL_ASSETS_URL?.trim().replace(/\/+$/, "");
  return u && isPublicUrl(u) ? u : PUBLIC_WEB_FALLBACK;
}

export function illustrationUrl(key: Illustration): string {
  return `${emailAssetsUrl()}/email/${key}.png`;
}

/* ------------------------------------------------------------------ */
/* Contenu                                                             */
/* ------------------------------------------------------------------ */

export type Detail = { label: string; value: string };
export type Notice = { tone?: Tone; title?: string; html: string };
export type Cta = { label: string; url: string };

/** Blocs de contenu, rendus dans l'ordre. `html` est inséré tel quel ; les autres champs sont du texte, échappé. */
export type EmailBlock =
  | { type: "html"; html: string }
  | { type: "paragraphs"; text: string }
  | { type: "code"; code: string; caption?: string }
  | { type: "button"; label: string; url: string; fallback?: boolean }
  | { type: "details"; title?: string; rows: Detail[] }
  | { type: "notice"; tone?: Tone; title?: string; html: string }
  | { type: "steps"; title?: string; items: { title: string; text?: string }[] }
  | { type: "list"; title?: string; items: string[] }
  | { type: "quote"; text: string; author?: string }
  | { type: "divider" };

export type LayoutOptions = {
  /** Titre principal (HTML : échapper les données saisies). */
  title: string;
  /** Introduction (HTML). */
  intro?: string;
  /** Code à usage unique, affiché en grand. */
  code?: string;
  codeCaption?: string;
  /** Bouton principal, suivi du lien en clair (désactivable avec `linkFallback: false`). */
  cta?: Cta;
  linkFallback?: boolean;
  /** Mot de la fin, en petit sous un filet (HTML). */
  outro?: string;
  brand?: MailBrand | null;
  /** Texte d'aperçu affiché par la boîte de réception (par défaut : début de l'introduction). */
  preheader?: string;
  illustration?: Illustration | null;
  /** Petite étiquette au-dessus du titre (texte). */
  eyebrow?: string;
  details?: Detail[];
  detailsTitle?: string;
  notice?: Notice;
  blocks?: EmailBlock[];
  /** Signature (texte) : nom puis fonction ou espace. */
  signature?: { name: string; role?: string };
  /** Raison de l'envoi, en pied de page (texte). */
  reason?: string;
};

export type RenderedEmail = { html: string; text: string };

/* ------------------------------------------------------------------ */
/* Outils                                                              */
/* ------------------------------------------------------------------ */

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const escAttr = escapeHtml;

/** Texte saisi → paragraphes HTML (lignes vides = nouveau paragraphe, retour à la ligne = <br>). */
export function textToHtml(text: string): string {
  return text.trim().split(/\n{2,}/).map((p) => escapeHtml(p.trim()).replace(/\n/g, "<br>")).join("<br><br>");
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", laquo: "«", raquo: "»", hellip: "…", mdash: "—", ndash: "–", euro: "€" };

/** HTML simple → texte brut lisible (liens conservés entre parenthèses). */
export function htmlToText(html: string): string {
  return html
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href: string, label: string) => {
      const l = label.replace(/<[^>]+>/g, "").trim();
      const u = href.replace(/&amp;/g, "&");
      return l && l !== u ? `${l} (${u})` : u;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|tr|table)>/gi, "\n\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n)))
    .replace(/&([a-z]+);/gi, (m, n: string) => ENTITIES[n.toLowerCase()] ?? m)
    .split("\n").map((l) => l.replace(/[ \t]+/g, " ").trim()).join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const HEX = /^#[0-9a-fA-F]{6}$/;

/** Texte blanc ou encre selon la clarté de la couleur de fond. */
function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lin = (c: number) => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.053 ? "#FFFFFF" : "#0A0A0B";
}

/** Mélange une couleur avec du blanc (teinte douce pour les pastilles de l'espace). */
function tint(hex: string, amount: number): string {
  const n = parseInt(hex.slice(1), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount).toString(16).padStart(2, "0");
  return `#${mix((n >> 16) & 255)}${mix((n >> 8) & 255)}${mix(n & 255)}`;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1]![0] : "")).toUpperCase() || "?";
}

const FONT = "Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "'JetBrains Mono','SFMono-Regular',Menlo,Consolas,'Liberation Mono',monospace";

/* ------------------------------------------------------------------ */
/* Rendu des blocs                                                     */
/* ------------------------------------------------------------------ */

/** `ink` : classe « t-ink » quand l'accent est l'encre de trame (inversée en mode sombre). */
type Ctx = { accent: string; onAccent: string; brandTint: string; brandText: string; ink: string };

const P = `margin:0 0 16px;font-family:${FONT};font-size:16px;line-height:26px;color:${C.text2}`;

function blockTitle(t: string | undefined): string {
  return t ? `<p class="t-muted" style="margin:0 0 10px;font-family:${FONT};font-size:13px;line-height:18px;font-weight:600;color:${C.muted}">${escapeHtml(t)}</p>` : "";
}

/** Bouton « bulletproof » : VML pour Outlook (Windows), lien stylé ailleurs. */
function button(label: string, url: string, ctx: Ctx, fallback: boolean): string {
  const href = escAttr(url);
  const w = Math.min(520, Math.max(200, Math.round(label.length * 9 + 64)));
  const vml = `<!--[if mso]><v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:48px;v-text-anchor:middle;width:${w}px;" arcsize="21%" stroke="f" fillcolor="${ctx.accent}"><w:anchorlock/><center style="color:${ctx.onAccent};font-family:Arial,sans-serif;font-size:15px;font-weight:bold;">${escapeHtml(label)}</center></v:roundrect><![endif]-->`;
  const link = `<!--[if !mso]><!--><a href="${href}" target="_blank" class="t-btn-a${ctx.ink}" style="display:inline-block;background:${ctx.accent};color:${ctx.onAccent};font-family:${FONT};font-size:15px;line-height:20px;font-weight:600;text-decoration:none;padding:14px 26px;border-radius:10px;mso-hide:all">${escapeHtml(label)}</a><!--<![endif]-->`;
  const fb = fallback
    ? `<p class="t-muted" style="margin:14px 0 0;font-family:${FONT};font-size:13px;line-height:20px;color:${C.muted}">Le bouton ne fonctionne pas ? Copiez ce lien dans votre navigateur :<br><a href="${href}" target="_blank" class="t-link" style="color:${C.ink};text-decoration:underline;word-break:break-all">${escapeHtml(url)}</a></p>`
    : "";
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" class="t-btn" style="margin:8px 0 24px"><tr><td>${vml}${link}${fb}</td></tr></table>`;
}

function code(value: string, caption: string | undefined): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px"><tr><td align="center" class="t-box" bgcolor="${C.box}" style="background:${C.box};border:1px solid ${C.line};border-radius:14px;padding:24px 16px">
<div class="t-text t-code" style="font-family:${MONO};font-size:38px;line-height:44px;font-weight:700;letter-spacing:12px;color:${C.ink};padding-left:12px" aria-label="${escAttr(value.split("").join(" "))}">${escapeHtml(value)}</div>
${caption ? `<div class="t-muted" style="margin-top:10px;font-family:${FONT};font-size:13px;line-height:18px;color:${C.muted}">${escapeHtml(caption)}</div>` : ""}
</td></tr></table>`;
}

function details(rows: Detail[], title: string | undefined): string {
  const list = rows.filter((r) => r.value !== "");
  if (!list.length) return "";
  const trs = list.map((r, i) => `<tr>
<td class="t-muted t-line" valign="top" style="padding:12px 12px 12px 0;${i ? `border-top:1px solid ${C.line2};` : ""}font-family:${FONT};font-size:14px;line-height:20px;color:${C.muted};width:40%">${escapeHtml(r.label)}</td>
<td class="t-text t-line" valign="top" align="right" style="padding:12px 0;${i ? `border-top:1px solid ${C.line2};` : ""}font-family:${FONT};font-size:14px;line-height:20px;font-weight:600;color:${C.ink};text-align:right">${escapeHtml(r.value)}</td>
</tr>`).join("");
  return `${blockTitle(title)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr><td class="t-box" bgcolor="${C.box}" style="background:${C.box};border:1px solid ${C.line};border-radius:12px;padding:4px 20px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${trs}</table>
</td></tr></table>`;
}

function notice(n: Notice): string {
  const tone = n.tone ?? "neutral";
  const t = TONES[tone];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr><td class="t-n-${tone}" bgcolor="${t.bg}" style="background:${t.bg};border:1px solid ${t.line};border-left:4px solid ${t.accent};border-radius:10px;padding:14px 18px">
${n.title ? `<p class="t-n-${tone}-t" style="margin:0 0 4px;font-family:${FONT};font-size:14px;line-height:20px;font-weight:700;color:${t.text}">${escapeHtml(n.title)}</p>` : ""}
<p class="t-n-${tone}-t" style="margin:0;font-family:${FONT};font-size:14px;line-height:21px;color:${t.text}">${n.html}</p>
</td></tr></table>`;
}

function steps(items: { title: string; text?: string }[], title: string | undefined, ctx: Ctx): string {
  const trs = items.map((s, i) => `<tr>
<td valign="top" width="40" style="padding:0 0 16px;width:40px"><div class="t-step" style="width:28px;height:28px;border-radius:14px;background:${ctx.brandTint};color:${ctx.brandText};font-family:${FONT};font-size:13px;line-height:28px;font-weight:700;text-align:center">${i + 1}</div></td>
<td valign="top" style="padding:3px 0 16px">
<p class="t-text" style="margin:0;font-family:${FONT};font-size:15px;line-height:22px;font-weight:600;color:${C.ink}">${escapeHtml(s.title)}</p>
${s.text ? `<p class="t-muted" style="margin:2px 0 0;font-family:${FONT};font-size:14px;line-height:21px;color:${C.muted}">${escapeHtml(s.text)}</p>` : ""}
</td></tr>`).join("");
  return `${blockTitle(title)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px">${trs}</table>`;
}

function list(items: string[], title: string | undefined, ctx: Ctx): string {
  const trs = items.map((it) => `<tr>
<td valign="top" width="20" style="padding:8px 0 0;width:20px"><div class="${ctx.ink.trim()}" style="width:6px;height:6px;border-radius:3px;background:${ctx.accent};font-size:0;line-height:0">&nbsp;</div></td>
<td valign="top" class="t-text2" style="padding:0 0 6px;font-family:${FONT};font-size:15px;line-height:22px;color:${C.text2}">${escapeHtml(it)}</td>
</tr>`).join("");
  return `${blockTitle(title)}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px">${trs}</table>`;
}

function quote(text: string, author: string | undefined, ctx: Ctx): string {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px"><tr><td class="t-box${ctx.ink ? " t-ink-b" : ""}" bgcolor="${C.box}" style="background:${C.box};border:1px solid ${C.line};border-left:4px solid ${ctx.accent};border-radius:10px;padding:18px 20px">
<p class="t-text2" style="margin:0;font-family:${FONT};font-size:15px;line-height:24px;color:${C.text2}">${textToHtml(text)}</p>
${author ? `<p class="t-muted" style="margin:12px 0 0;font-family:${FONT};font-size:13px;line-height:18px;color:${C.muted}">${escapeHtml(author)}</p>` : ""}
</td></tr></table>`;
}

const divider = () => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td class="t-line" style="border-top:1px solid ${C.line};font-size:0;line-height:0">&nbsp;</td></tr></table>`;

function renderBlock(b: EmailBlock, ctx: Ctx): string {
  switch (b.type) {
    case "html": return `<div class="t-text2" style="${P}">${b.html}</div>`;
    case "paragraphs": return b.text.trim().split(/\n{2,}/).map((p) => `<p class="t-text2" style="${P}">${escapeHtml(p.trim()).replace(/\n/g, "<br>")}</p>`).join("");
    case "code": return code(b.code, b.caption);
    case "button": return button(b.label, b.url, ctx, b.fallback ?? true);
    case "details": return details(b.rows, b.title);
    case "notice": return notice(b);
    case "steps": return steps(b.items, b.title, ctx);
    case "list": return list(b.items, b.title, ctx);
    case "quote": return quote(b.text, b.author, ctx);
    case "divider": return divider();
  }
}

function blockText(b: EmailBlock): string {
  switch (b.type) {
    case "html": return htmlToText(b.html);
    case "paragraphs": return b.text.trim();
    case "code": return `Code : ${b.code}${b.caption ? `\n(${b.caption})` : ""}`;
    case "button": return `${b.label} :\n${b.url}`;
    case "details": {
      const rows = b.rows.filter((r) => r.value !== "");
      return rows.length ? [b.title ? `${b.title} :` : null, ...rows.map((r) => `- ${r.label} : ${r.value}`)].filter(Boolean).join("\n") : "";
    }
    case "notice": return [b.title, htmlToText(b.html)].filter(Boolean).join(" : ");
    case "steps": return [b.title ? `${b.title} :` : null, ...b.items.map((s, i) => `${i + 1}. ${s.title}${s.text ? `. ${s.text}` : ""}`)].filter(Boolean).join("\n");
    case "list": return [b.title ? `${b.title} :` : null, ...b.items.map((it) => `- ${it}`)].filter(Boolean).join("\n");
    case "quote": return `${b.text.trim().split("\n").map((l) => (l.trim() ? `> ${l}` : ">")).join("\n")}${b.author ? `\n${b.author}` : ""}`;
    case "divider": return "";
  }
}

/** Ordre des sections : introduction, blocs, code, récapitulatif, bouton, encadré, signature, mot de la fin. */
function toBlocks(o: LayoutOptions): EmailBlock[] {
  const out: EmailBlock[] = [];
  if (o.intro) out.push({ type: "html", html: o.intro });
  if (o.blocks) out.push(...o.blocks);
  if (o.code) out.push({ type: "code", code: o.code, caption: o.codeCaption });
  if (o.details?.length) out.push({ type: "details", rows: o.details, title: o.detailsTitle });
  if (o.cta) out.push({ type: "button", label: o.cta.label, url: o.cta.url, fallback: o.linkFallback ?? true });
  if (o.notice) out.push({ type: "notice", ...o.notice });
  return out;
}

/* ------------------------------------------------------------------ */
/* Gabarit                                                             */
/* ------------------------------------------------------------------ */

const DARK_CSS = `
@media (prefers-color-scheme: dark) {
  .t-bg { background:#0B0B0D !important; }
  .t-card { background:#16161A !important; border-color:#2A2A30 !important; }
  .t-text, .t-text a { color:#F4F4F5 !important; }
  .t-text2 { color:#D4D4D8 !important; }
  .t-muted { color:#A1A1AA !important; }
  .t-box { background:#1E1E23 !important; border-color:#2A2A30 !important; }
  .t-line { border-color:#2A2A30 !important; }
  .t-link { color:#C4B5FD !important; }
  .t-pre { color:#0B0B0D !important; }
  .t-pill, .t-step { background:#26262B !important; color:#E4E4E7 !important; }
  .t-mark { box-shadow:0 0 0 1px #3F3F46 !important; }
  .t-ink { background:#FAFAFA !important; color:#0A0A0B !important; }
  .t-ink-b { border-left-color:#A1A1AA !important; }
  ${(Object.keys(TONES) as Tone[]).map((k) => `.t-n-${k} { background:${TONES[k].dark.bg} !important; border-color:${TONES[k].dark.line} !important; border-left-color:${TONES[k].accent} !important; } .t-n-${k}-t { color:${TONES[k].dark.text} !important; }`).join("\n  ")}
}
[data-ogsc] .t-text { color:#F4F4F5 !important; }
[data-ogsc] .t-text2 { color:#D4D4D8 !important; }
[data-ogsc] .t-muted { color:#A1A1AA !important; }
[data-ogsc] .t-link { color:#C4B5FD !important; }`;

const BASE_CSS = `
:root { color-scheme: light dark; supported-color-schemes: light dark; }
body { margin:0 !important; padding:0 !important; width:100% !important; -webkit-text-size-adjust:100%; -ms-text-size-adjust:100%; }
table, td { border-collapse:collapse; mso-table-lspace:0pt; mso-table-rspace:0pt; }
img { border:0; outline:none; text-decoration:none; -ms-interpolation-mode:bicubic; }
a[x-apple-data-detectors], #MessageViewBody a { color:inherit !important; text-decoration:none !important; }
@media only screen and (max-width: 620px) {
  .t-outer { padding:16px 10px 24px !important; }
  .t-px { padding-left:24px !important; padding-right:24px !important; }
  .t-h1 { font-size:22px !important; line-height:30px !important; }
  .t-code { font-size:30px !important; letter-spacing:8px !important; padding-left:8px !important; }
  .t-btn { width:100% !important; }
  .t-btn-a { display:block !important; text-align:center !important; }
  .t-hide-sm { display:none !important; }
}`;

function header(brand: MailBrand | null, ctx: Ctx): string {
  if (brand) {
    const logoUrl = brand.logoUrl && /^https?:\/\//i.test(brand.logoUrl) ? brand.logoUrl : null;
    if (logoUrl) {
      return `<img src="${escAttr(logoUrl)}" alt="${escAttr(brand.name)}" height="44" style="display:block;height:44px;width:auto;max-width:220px;border:0;outline:none">`;
    }
    return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle" class="${ctx.ink.trim()}" style="width:40px;height:40px;background:${ctx.accent};border-radius:10px;text-align:center;font-family:${FONT};font-size:15px;line-height:40px;font-weight:700;color:${ctx.onAccent}">${escapeHtml(initials(brand.name))}</td>
<td valign="middle" class="t-text" style="padding-left:12px;font-family:${FONT};font-size:18px;line-height:24px;font-weight:700;letter-spacing:-0.02em;color:${C.ink}">${escapeHtml(brand.name)}</td>
</tr></table>`;
  }
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="middle" style="width:32px"><img src="${emailAssetsUrl()}/email/trame-mark.png" width="32" height="32" alt="" class="t-mark" style="display:block;width:32px;height:32px;border:0;border-radius:9px"></td>
<td valign="middle" class="t-text" style="padding-left:10px;font-family:${FONT};font-size:20px;line-height:24px;font-weight:700;letter-spacing:-0.04em;color:${C.ink}">trame</td>
</tr></table>`;
}

function footer(brand: MailBrand | null, reason: string): string {
  const site = publicWebUrl();
  const host = site.replace(/^https?:\/\//, "");
  const link = (label: string) => `<a href="${escAttr(site)}" target="_blank" class="t-link" style="color:${C.muted};text-decoration:underline">${label}</a>`;
  const lines = brand
    ? [
      `<p class="t-text2" style="margin:0 0 6px;font-family:${FONT};font-size:13px;line-height:20px;font-weight:600;color:${C.text2}">${escapeHtml(brand.name)}</p>`,
      `<p class="t-muted" style="margin:0 0 12px;font-family:${FONT};font-size:12px;line-height:18px;color:${C.muted}">${escapeHtml(reason)}</p>`,
      `<p class="t-muted" style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.faint}">Envoyé avec ${link("trame")}, le fil conducteur des centres de formation.</p>`,
    ]
    : [
      `<p class="t-text2" style="margin:0 0 6px;font-family:${FONT};font-size:13px;line-height:20px;font-weight:600;color:${C.text2}">trame · le fil conducteur des centres de formation</p>`,
      `<p class="t-muted" style="margin:0 0 12px;font-family:${FONT};font-size:12px;line-height:18px;color:${C.muted}">${escapeHtml(reason)}</p>`,
      `<p class="t-muted" style="margin:0;font-family:${FONT};font-size:12px;line-height:18px;color:${C.faint}">Conçu à La Réunion · ${link(escapeHtml(host))}</p>`,
    ];
  return lines.join("");
}

const DEFAULT_REASON = (brand: MailBrand | null) => brand
  ? `Vous recevez cet e-mail car vous êtes en relation avec ${brand.name}.`
  : "Vous recevez cet e-mail car une action a été effectuée avec votre adresse sur trame.";

/** Rend un e-mail complet : HTML et texte brut issus du même contenu. */
export function renderEmail(o: LayoutOptions): RenderedEmail {
  const brand = o.brand ?? null;
  const brandColor = brand?.color && HEX.test(brand.color) ? brand.color : null;
  const accent = brandColor ?? C.ink;
  const ctx: Ctx = {
    accent,
    onAccent: textOn(accent),
    brandTint: brandColor ? tint(brandColor, 0.88) : TONES.brand.bg,
    // Couleur trop claire pour du texte sur sa propre teinte : on écrit à l'encre.
    brandText: brandColor ? (textOn(brandColor) === "#FFFFFF" ? brandColor : C.ink) : TONES.brand.text,
    ink: brandColor ? "" : " t-ink",
  };
  const blocks = toBlocks(o);
  const titleText = htmlToText(o.title);
  const reason = o.reason ?? DEFAULT_REASON(brand);
  const preheader = (o.preheader ?? htmlToText(o.intro ?? "").replace(/\s+/g, " ")).slice(0, 140);
  const ill = o.illustration ? ILLUSTRATIONS[o.illustration] : null;
  const eyebrowTone = TONES[ill?.tone ?? "brand"];
  const eyebrow = o.eyebrow
    ? `<p style="margin:0 0 12px"><span class="t-pill" style="display:inline-block;padding:4px 12px;border-radius:999px;background:${brandColor ? ctx.brandTint : eyebrowTone.bg};color:${brandColor ? ctx.brandText : eyebrowTone.text};font-family:${FONT};font-size:12px;line-height:18px;font-weight:600">${escapeHtml(o.eyebrow)}</span></p>`
    : "";
  const illustration = o.illustration
    ? `<tr><td class="t-px" align="center" style="padding:32px 40px 0"><img src="${illustrationUrl(o.illustration)}" width="${ILLUSTRATION_SIZE.width}" height="${ILLUSTRATION_SIZE.height}" alt="${escAttr(ill!.alt)}" style="display:block;width:100%;max-width:${ILLUSTRATION_SIZE.width}px;height:auto;border:0;outline:none;font-family:${FONT};font-size:13px;color:${C.muted}"></td></tr>`
    : "";
  const signature = o.signature
    ? `<p class="t-text2" style="margin:8px 0 0;font-family:${FONT};font-size:15px;line-height:23px;color:${C.text2}">Bien cordialement,<br><span class="t-text" style="font-weight:600;color:${C.ink}">${escapeHtml(o.signature.name)}</span>${o.signature.role ? `<br><span class="t-muted" style="color:${C.muted}">${escapeHtml(o.signature.role)}</span>` : ""}</p>`
    : "";
  const outro = o.outro
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:${signature ? "24px" : "8px"} 0 0"><tr><td class="t-line t-muted" style="border-top:1px solid ${C.line};padding-top:20px;font-family:${FONT};font-size:14px;line-height:22px;color:${C.muted}">${o.outro}</td></tr></table>`
    : "";
  const accentBar = brandColor
    ? `<tr><td style="height:4px;line-height:4px;font-size:0;background:${brandColor};border-radius:16px 16px 0 0">&nbsp;</td></tr>`
    : "";
  // Caractères invisibles après le texte d'aperçu : la boîte de réception n'y ajoute pas le début du corps.
  const filler = "&#847;&zwnj;&nbsp;".repeat(60);

  const html = `<!doctype html>
<html lang="fr" dir="ltr" xmlns="http://www.w3.org/1999/xhtml" xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no, date=no, address=no, email=no, url=no">
<meta name="color-scheme" content="light dark">
<meta name="supported-color-schemes" content="light dark">
<title>${escapeHtml(titleText)}</title>
<!--[if mso]><noscript><xml><o:OfficeDocumentSettings><o:AllowPNG/><o:PixelsPerInch>96</o:PixelsPerInch></o:OfficeDocumentSettings></xml></noscript><style>td,th,div,p,a,h1,span{font-family:'Segoe UI',Arial,sans-serif !important;}</style><![endif]-->
<style>${BASE_CSS}${DARK_CSS}
</style>
</head>
<body class="t-bg" style="margin:0;padding:0;background:${C.bg};word-spacing:normal">
<div class="t-pre" style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;color:${C.bg}">${escapeHtml(preheader)}${filler}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="t-bg" bgcolor="${C.bg}" style="background:${C.bg}">
<tr><td align="center" class="t-outer" style="padding:40px 16px 48px">
<!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:0 auto">
<tr><td style="padding:0 4px 24px">${header(brand, ctx)}</td></tr>
<tr><td class="t-card" bgcolor="${C.white}" style="background:${C.white};border:1px solid ${C.line};border-radius:16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
${accentBar}${illustration}
<tr><td class="t-px" style="padding:${o.illustration ? "28px" : "40px"} 40px 36px">
${eyebrow}
<h1 class="t-text t-h1" style="margin:0 0 16px;font-family:${FONT};font-size:26px;line-height:34px;font-weight:700;letter-spacing:-0.02em;color:${C.ink}">${o.title}</h1>
${blocks.map((b) => renderBlock(b, ctx)).join("\n")}
${signature}${outro}
</td></tr>
</table>
</td></tr>
<tr><td class="t-px" style="padding:28px 24px 0">${footer(brand, reason)}</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr>
</table>
</body>
</html>`;

  const sep = "—".repeat(24);
  const text = [
    brand ? brand.name : "trame",
    "",
    titleText,
    "",
    blocks.map(blockText).filter(Boolean).join("\n\n"),
    o.signature ? `\nBien cordialement,\n${o.signature.name}${o.signature.role ? `\n${o.signature.role}` : ""}` : "",
    o.outro ? `\n${htmlToText(o.outro)}` : "",
    "",
    sep,
    reason,
    brand ? `Envoyé avec trame : ${publicWebUrl()}` : `trame, le fil conducteur des centres de formation : ${publicWebUrl()}`,
  ].join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";

  return { html, text };
}

/** Gabarit HTML aux couleurs de trame, ou de l'espace émetteur si `brand` est fourni. */
export function layout(opts: LayoutOptions): string {
  return renderEmail(opts).html;
}
