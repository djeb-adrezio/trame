import "server-only";
import { LineCapStyle, PageSizes, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import { loadPdfLogo } from "@/lib/brand/assets";

/** Couleur pdf-lib depuis un code #RRGGBB (couleur de marque), sinon `fallback`. */
export function hexRgb(hex: string | null | undefined, fallback: RGB): RGB {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) return fallback;
  const n = parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

/** Intègre le logo de l'espace (PNG ou JPEG stocké en base) ; null si absent ou illisible. */
export async function embedOrgLogo(doc: PDFDocument, orgId: string | null | undefined): Promise<PDFImage | null> {
  const img = await loadPdfLogo(orgId);
  if (!img) return null;
  try {
    return img.mime === "image/png" ? await doc.embedPng(img.bytes) : await doc.embedJpg(img.bytes);
  } catch {
    return null;
  }
}

/**
 * Utilitaires PDF partagés (pédagogie et qualité) : en-tête aux couleurs de trame,
 * logo, pied de page numéroté, paragraphes, tableaux, blocs de signature.
 * Polices standard (Helvetica, encodage WinAnsi) : les caractères non représentables
 * sont remplacés par un équivalent lisible (voir `sanitize`).
 */

export const C = {
  ink: rgb(0.039, 0.039, 0.043),
  text2: rgb(0.247, 0.247, 0.275),
  text3: rgb(0.322, 0.322, 0.357),
  text4: rgb(0.42, 0.42, 0.451),
  line: rgb(0.894, 0.894, 0.906),
  bg2: rgb(0.98, 0.98, 0.98),
  bg3: rgb(0.957, 0.957, 0.961),
  mauve: rgb(0.427, 0.157, 0.851),
  mauveSoft: rgb(0.545, 0.361, 0.965),
  mauveTint: rgb(0.961, 0.941, 1),
  roi: rgb(0.114, 0.306, 0.847),
  rouge: rgb(0.725, 0.11, 0.11),
  emeraude: rgb(0.016, 0.471, 0.341),
  white: rgb(1, 1, 1),
};

/* ---------- Assainissement WinAnsi ---------- */

/** Caractères de la plage 0x80–0x9F de WinAnsi (en plus de l'ASCII et du Latin-1). */
const WIN_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");
const REPLACE: Record<string, string> = {
  " ": " ", " ": " ", " ": " ", " ": " ", " ": " ", "​": "",
  "‐": "-", "‑": "-", "‒": "-", "−": "-",
  "′": "'", "″": "\"", "­": "",
  "ᵉ": "e", "ʳ": "r", "ᵈ": "d", "ˢ": "s", "→": "->", "←": "<-", "✓": "v", "✔": "v",
  "≤": "<=", "≥": ">=", "≠": "!=", " ": " ",
  "\t": "  ",
};

export function sanitize(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return "";
  const s = String(input).normalize("NFC");
  let out = "";
  for (const ch of s) {
    if (ch in REPLACE) { out += REPLACE[ch]; continue; }
    const cp = ch.codePointAt(0) ?? 0;
    if ((cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || WIN_EXTRA.has(ch)) { out += ch; continue; }
    if (ch === "\n") { out += "\n"; continue; }
    // Lettres accentuées hors Latin-1 : on retire le diacritique.
    const base = ch.normalize("NFD").replace(/[̀-ͯ]/g, "");
    out += base && [...base].every((c) => (c.codePointAt(0) ?? 0) < 0x100) ? base : "?";
  }
  return out;
}

/* ---------- Types ---------- */

export type OrgInfo = {
  /** Identifiant de l'espace : sert à charger son logo (Paramètres › Identité et personnalisation). */
  id?: string | null;
  name: string;
  legalName?: string | null;
  city?: string | null;
  address?: string | null;
  siret?: string | null;
  nda?: string | null;
  uai?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  brandColor?: string | null;
};

export type Column = { label: string; width: number; align?: "left" | "right" | "center" };

const A4 = PageSizes.A4 as [number, number];
const MARGIN = 48;
const HEADER_H = 88;
const FOOTER_H = 42;

/* ---------- Constructeur ---------- */

export class PdfBuilder {
  readonly doc: PDFDocument;
  readonly font: PDFFont;
  readonly bold: PDFFont;
  readonly oblique: PDFFont;
  page!: PDFPage;
  y = 0;
  readonly width = A4[0];
  readonly height = A4[1];
  readonly left = MARGIN;
  readonly right = A4[0] - MARGIN;
  readonly contentWidth = A4[0] - MARGIN * 2;
  private readonly org: OrgInfo;
  private readonly docTitle: string;
  private readonly reference?: string;
  private readonly logo: PDFImage | null;

  private constructor(doc: PDFDocument, fonts: { font: PDFFont; bold: PDFFont; oblique: PDFFont }, org: OrgInfo, title: string, reference: string | undefined, logo: PDFImage | null) {
    this.doc = doc;
    this.font = fonts.font;
    this.bold = fonts.bold;
    this.oblique = fonts.oblique;
    this.org = org;
    this.docTitle = title;
    this.reference = reference;
    this.logo = logo;
  }

  static async create(opts: { title: string; org: OrgInfo; subject?: string; reference?: string; keywords?: string[] }) {
    const doc = await PDFDocument.create();
    const [font, bold, oblique] = await Promise.all([
      doc.embedFont(StandardFonts.Helvetica),
      doc.embedFont(StandardFonts.HelveticaBold),
      doc.embedFont(StandardFonts.HelveticaOblique),
    ]);
    doc.setTitle(sanitize(opts.title));
    doc.setAuthor(sanitize(opts.org.name));
    doc.setCreator("trame");
    doc.setProducer("trame — le fil conducteur de votre centre de formation");
    if (opts.subject) doc.setSubject(sanitize(opts.subject));
    if (opts.keywords?.length) doc.setKeywords(opts.keywords.map(sanitize));
    doc.setLanguage("fr-FR");
    const now = new Date();
    doc.setCreationDate(now);
    doc.setModificationDate(now);
    const logo = await embedOrgLogo(doc, opts.org.id);
    const b = new PdfBuilder(doc, { font, bold, oblique }, opts.org, opts.title, opts.reference, logo);
    b.newPage();
    return b;
  }

  /* --- Pages --- */

  newPage() {
    this.page = this.doc.addPage(A4);
    this.drawHeader();
    this.y = this.height - HEADER_H - 26;
  }

  /** Garantit `h` points de place avant le pied de page, sinon nouvelle page. */
  ensure(h: number) {
    if (this.y - h < FOOTER_H + 20) this.newPage();
  }

  space(h = 10) {
    this.y -= h;
  }

  private drawLogo(x: number, yTop: number, size: number) {
    const s = size / 32;
    this.page.drawSvgPath("M9 0H23A9 9 0 0 1 32 9V23A9 9 0 0 1 23 32H9A9 9 0 0 1 0 23V9A9 9 0 0 1 9 0Z", { x, y: yTop, scale: s, color: C.ink });
    this.page.drawSvgPath("M9 10.5H23M16 10.5V18.6C16 21.4 17.6 23 20.4 23", {
      x, y: yTop, scale: s, borderColor: C.white, borderWidth: 3 * s, borderLineCap: LineCapStyle.Round,
    });
    this.page.drawCircle({ x: x + 23.7 * s, y: yTop - 23 * s, size: 2.1 * s, color: C.mauveSoft });
  }

  /** Coupe un texte pour qu'il tienne dans `width` (points). */
  private fit(text: string, width: number, size: number, font: PDFFont): string {
    let t = sanitize(text);
    if (font.widthOfTextAtSize(t, size) <= width) return t;
    while (t.length > 1 && font.widthOfTextAtSize(`${t}...`, size) > width) t = t.slice(0, -1);
    return `${t.trimEnd()}...`;
  }

  private drawHeader() {
    const top = this.height - 30;
    // Logo de l'espace s'il a été envoyé dans les paramètres, sinon la marque trame.
    let textX = this.left + 36;
    if (this.logo) {
      const box = { w: 120, h: 34 };
      const scale = Math.min(box.w / this.logo.width, box.h / this.logo.height);
      const w = this.logo.width * scale;
      const h = this.logo.height * scale;
      this.page.drawImage(this.logo, { x: this.left, y: top + 4 - box.h + (box.h - h) / 2, width: w, height: h });
      textX = this.left + w + 10;
    } else {
      this.drawLogo(this.left, top, 26);
    }
    const t = sanitize(this.docTitle);
    const size = 9.5;
    const tw = Math.min(this.bold.widthOfTextAtSize(t, size), 260);
    const avail = Math.max(80, this.right - tw - 14 - textX);
    this.page.drawText(this.fit(this.org.name, avail, 12.5, this.bold), { x: textX, y: top - 11, size: 12.5, font: this.bold, color: C.ink });
    const city = this.org.city && !(this.org.address ?? "").toLowerCase().includes(this.org.city.toLowerCase()) ? this.org.city : null;
    const sub = [this.org.address, city].filter(Boolean).join(" · ") || "Centre de formation";
    this.page.drawText(this.fit(sub, avail, 8.5, this.font), { x: textX, y: top - 23, size: 8.5, font: this.font, color: C.text4 });
    const website = this.org.website?.replace(/^https?:\/\//, "").replace(/\/$/, "");
    const contact = [this.org.phone, this.org.email, website].filter(Boolean).join(" · ");
    if (contact) this.page.drawText(this.fit(contact, avail, 7.5, this.font), { x: textX, y: top - 33, size: 7.5, font: this.font, color: C.text4 });
    this.page.drawText(t, { x: this.right - tw, y: top - 11, size, font: this.bold, color: C.text2, maxWidth: 260 });
    if (this.reference) {
      const r = sanitize(this.reference);
      const rw = this.font.widthOfTextAtSize(r, 8.5);
      this.page.drawText(r, { x: this.right - rw, y: top - 23, size: 8.5, font: this.font, color: C.text4 });
    }
    // Filet noir + accent (couleur de marque de l'espace, sinon mauve trame).
    this.page.drawLine({ start: { x: this.left, y: this.height - HEADER_H + 14 }, end: { x: this.right, y: this.height - HEADER_H + 14 }, thickness: 0.8, color: C.ink });
    this.page.drawRectangle({ x: this.left, y: this.height - HEADER_H + 12.6, width: 36, height: 2.8, color: hexRgb(this.org.brandColor, C.mauve) });
  }

  /** Pieds de page numérotés : à appeler juste avant `save()` (via `finish`). */
  private drawFooters() {
    const pages = this.doc.getPages();
    const legal = [
      this.org.legalName || this.org.name, this.org.siret ? `SIRET ${this.org.siret}` : null, this.org.nda ? `NDA ${this.org.nda}` : null, this.org.uai ? `UAI ${this.org.uai}` : null,
    ].filter(Boolean).join(" · ");
    const gen = `Document généré par trame le ${new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", dateStyle: "short", timeStyle: "short" }).format(new Date())}`;
    pages.forEach((p, i) => {
      p.drawLine({ start: { x: this.left, y: FOOTER_H }, end: { x: this.right, y: FOOTER_H }, thickness: 0.5, color: C.line });
      p.drawText(sanitize(legal).slice(0, 110), { x: this.left, y: FOOTER_H - 13, size: 7.5, font: this.font, color: C.text4 });
      p.drawText(sanitize(gen), { x: this.left, y: FOOTER_H - 23, size: 7, font: this.font, color: C.text4 });
      const label = `Page ${i + 1} / ${pages.length}`;
      const w = this.bold.widthOfTextAtSize(label, 8);
      p.drawText(label, { x: this.right - w, y: FOOTER_H - 13, size: 8, font: this.bold, color: C.text3 });
    });
  }

  async finish(): Promise<Uint8Array> {
    this.drawFooters();
    return this.doc.save();
  }

  /* --- Texte --- */

  /** Découpe un texte en lignes tenant dans `width`. */
  wrap(text: string, width: number, size: number, font: PDFFont = this.font): string[] {
    const lines: string[] = [];
    for (const para of sanitize(text).split("\n")) {
      if (!para.trim()) { lines.push(""); continue; }
      let line = "";
      for (const word of para.split(/\s+/)) {
        const candidate = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(candidate, size) <= width) { line = candidate; continue; }
        if (line) lines.push(line);
        // Mot plus long que la ligne : coupe dure.
        let w = word;
        while (font.widthOfTextAtSize(w, size) > width && w.length > 1) {
          let cut = w.length - 1;
          while (cut > 1 && font.widthOfTextAtSize(w.slice(0, cut), size) > width) cut--;
          lines.push(w.slice(0, cut));
          w = w.slice(cut);
        }
        line = w;
      }
      lines.push(line);
    }
    return lines;
  }

  eyebrow(text: string) {
    this.ensure(16);
    this.page.drawText(sanitize(text).toUpperCase(), { x: this.left, y: this.y, size: 7.5, font: this.bold, color: C.text4 });
    this.y -= 14;
  }

  title(text: string, size = 20) {
    const lines = this.wrap(text, this.contentWidth, size, this.bold);
    this.ensure(lines.length * size * 1.2 + 6);
    for (const l of lines) {
      this.page.drawText(l, { x: this.left, y: this.y - size * 0.8, size, font: this.bold, color: C.ink });
      this.y -= size * 1.2;
    }
    this.y -= 4;
  }

  heading(text: string, size = 12) {
    this.ensure(size * 2 + 20);
    this.y -= 6;
    this.page.drawText(sanitize(text), { x: this.left, y: this.y - size * 0.8, size, font: this.bold, color: C.ink });
    this.y -= size * 1.2 + 6;
  }

  paragraph(text: string, opts: { size?: number; color?: RGB; bold?: boolean; italic?: boolean; x?: number; width?: number; gap?: number } = {}) {
    const size = opts.size ?? 10;
    const font = opts.bold ? this.bold : opts.italic ? this.oblique : this.font;
    const x = opts.x ?? this.left;
    const width = opts.width ?? this.right - x;
    const lh = size * 1.42;
    for (const l of this.wrap(text, width, size, font)) {
      this.ensure(lh);
      if (l) this.page.drawText(l, { x, y: this.y - size * 0.8, size, font, color: opts.color ?? C.text2 });
      this.y -= lh;
    }
    this.y -= opts.gap ?? 4;
  }

  /** Lignes « libellé : valeur » sur deux colonnes. */
  keyValues(rows: Array<[string, string | null | undefined]>, opts: { labelWidth?: number; size?: number } = {}) {
    const size = opts.size ?? 9.5;
    const lw = opts.labelWidth ?? 150;
    for (const [k, v] of rows) {
      const lines = this.wrap(v || "—", this.contentWidth - lw, size, this.bold);
      this.ensure(lines.length * size * 1.45 + 2);
      this.page.drawText(sanitize(k), { x: this.left, y: this.y - size * 0.8, size, font: this.font, color: C.text4 });
      for (const l of lines) {
        this.page.drawText(l, { x: this.left + lw, y: this.y - size * 0.8, size, font: this.bold, color: C.ink });
        this.y -= size * 1.45;
      }
      this.y -= 2;
    }
    this.y -= 4;
  }

  /** Encadré gris (résumé, mention, décision). */
  callout(lines: Array<{ text: string; size?: number; bold?: boolean; color?: RGB }>, opts: { fill?: RGB; border?: RGB; accent?: RGB } = {}) {
    const pad = 12;
    const prepared = lines.map((l) => ({ ...l, size: l.size ?? 10, rows: this.wrap(l.text, this.contentWidth - pad * 2 - 6, l.size ?? 10, l.bold ? this.bold : this.font) }));
    const h = prepared.reduce((s, l) => s + l.rows.length * l.size * 1.4, 0) + pad * 2 - 4;
    this.ensure(h + 8);
    const top = this.y;
    this.page.drawRectangle({ x: this.left, y: top - h, width: this.contentWidth, height: h, color: opts.fill ?? C.bg2, borderColor: opts.border ?? C.line, borderWidth: 0.6 });
    if (opts.accent) this.page.drawRectangle({ x: this.left, y: top - h, width: 3, height: h, color: opts.accent });
    let y = top - pad;
    for (const l of prepared) {
      for (const r of l.rows) {
        this.page.drawText(r, { x: this.left + pad + 4, y: y - l.size * 0.8, size: l.size, font: l.bold ? this.bold : this.font, color: l.color ?? C.text2 });
        y -= l.size * 1.4;
      }
    }
    this.y = top - h - 10;
  }

  /** Tableau simple ; les largeurs de colonnes sont des fractions (somme ≈ 1). */
  table(columns: Column[], rows: Array<Array<string | number | null | undefined>>, opts: { size?: number; zebra?: boolean; boldLast?: boolean; rowColors?: Array<RGB | undefined> } = {}) {
    const size = opts.size ?? 9;
    const pad = 6;
    const widths = columns.map((c) => c.width * this.contentWidth);
    const drawHead = () => {
      const h = size + pad * 2;
      this.ensure(h + size * 2);
      this.page.drawRectangle({ x: this.left, y: this.y - h, width: this.contentWidth, height: h, color: C.bg3 });
      let x = this.left;
      columns.forEach((c, i) => {
        const label = sanitize(c.label).toUpperCase();
        const w = this.bold.widthOfTextAtSize(label, size - 1.5);
        const tx = c.align === "right" ? x + widths[i]! - pad - w : c.align === "center" ? x + (widths[i]! - w) / 2 : x + pad;
        this.page.drawText(label, { x: tx, y: this.y - pad - size * 0.75, size: size - 1.5, font: this.bold, color: C.text4 });
        x += widths[i]!;
      });
      this.y -= h;
    };
    drawHead();
    rows.forEach((row, ri) => {
      const isLast = ri === rows.length - 1;
      const font = opts.boldLast && isLast ? this.bold : this.font;
      const cells = row.map((v, i) => this.wrap(v === null || v === undefined || v === "" ? "—" : String(v), widths[i]! - pad * 2, size, font));
      const lines = Math.max(1, ...cells.map((c) => c.length));
      const h = lines * size * 1.3 + pad * 2 - 2;
      if (this.y - h < FOOTER_H + 20) { this.newPage(); drawHead(); }
      if (opts.zebra && ri % 2 === 1) this.page.drawRectangle({ x: this.left, y: this.y - h, width: this.contentWidth, height: h, color: C.bg2 });
      let x = this.left;
      cells.forEach((cl, i) => {
        const col = columns[i]!;
        cl.forEach((t, li) => {
          const w = font.widthOfTextAtSize(t, size);
          const tx = col.align === "right" ? x + widths[i]! - pad - w : col.align === "center" ? x + (widths[i]! - w) / 2 : x + pad;
          this.page.drawText(t, { x: tx, y: this.y - pad - size * 0.8 - li * size * 1.3, size, font, color: opts.rowColors?.[ri] && i === cells.length - 1 ? opts.rowColors[ri] : C.ink });
        });
        x += widths[i]!;
      });
      this.y -= h;
      this.page.drawLine({ start: { x: this.left, y: this.y }, end: { x: this.right, y: this.y }, thickness: 0.4, color: C.line });
    });
    this.y -= 10;
  }

  /** Bloc de signatures (jury, direction…) ; une signature électronique horodatée est tracée si `signedAt`. */
  signatures(signers: Array<{ name: string; role?: string; signedAt?: Date | null }>, opts: { title?: string } = {}) {
    const perRow = Math.min(3, Math.max(1, signers.length));
    const gap = 12;
    const w = (this.contentWidth - gap * (perRow - 1)) / perRow;
    const h = 92;
    if (opts.title) this.heading(opts.title, 11);
    for (let i = 0; i < signers.length; i += perRow) {
      this.ensure(h + 10);
      signers.slice(i, i + perRow).forEach((s, k) => {
        const x = this.left + k * (w + gap);
        const top = this.y;
        this.page.drawRectangle({ x, y: top - h, width: w, height: h, borderColor: C.line, borderWidth: 0.7, color: C.white });
        this.page.drawText(sanitize(s.name).slice(0, 40), { x: x + 10, y: top - 18, size: 9.5, font: this.bold, color: C.ink });
        if (s.role) this.page.drawText(sanitize(s.role).slice(0, 48), { x: x + 10, y: top - 30, size: 8, font: this.font, color: C.text4 });
        if (s.signedAt) {
          // Paraphe stylisé + mention d'horodatage.
          this.page.drawSvgPath("M4 18c6-10 10-12 12-6s4 6 8-2 6-8 10 0 6 6 14-2 10-4 14 2", { x: x + 10, y: top - 38, scale: 1.1, borderColor: C.ink, borderWidth: 1.3, borderLineCap: LineCapStyle.Round });
          const stamp = `Signé électroniquement le ${new Intl.DateTimeFormat("fr-FR", { timeZone: "Indian/Reunion", dateStyle: "short", timeStyle: "short" }).format(s.signedAt)}`;
          this.page.drawText(sanitize(stamp), { x: x + 10, y: top - h + 10, size: 7, font: this.oblique, color: C.emeraude });
        } else {
          this.page.drawLine({ start: { x: x + 10, y: top - h + 22 }, end: { x: x + w - 10, y: top - h + 22 }, thickness: 0.6, color: C.text4, dashArray: [3, 3] });
          this.page.drawText("Signature", { x: x + 10, y: top - h + 10, size: 7, font: this.font, color: C.text4 });
        }
      });
      this.y -= h + 10;
    }
  }

  /** Petite ligne grise (mention légale, empreinte d'intégrité…). */
  note(text: string) {
    this.paragraph(text, { size: 7.5, color: C.text4, gap: 2 });
  }
}

/* ---------- Réponse HTTP ---------- */

export function pdfFileName(...parts: Array<string | null | undefined>): string {
  const base = parts.filter(Boolean).join("-")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 90);
  return `${base || "document"}.pdf`;
}

export function pdfResponse(bytes: Uint8Array, filename: string, opts: { download?: boolean } = {}): Response {
  return new Response(bytes as unknown as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${opts.download ? "attachment" : "inline"}; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** Empreinte SHA-256 courte (intégrité d'un PV ou d'une feuille signée). */
export async function fingerprint(data: unknown): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(data)));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32).toUpperCase().replace(/(.{8})(?!$)/g, "$1-");
}

/** Informations légales de l'espace pour les en-têtes PDF. */
export function orgInfo(ctx: {
  org: { id: string; name: string };
  tenant: {
    type: string; city: string | null; address: string | null; siret: string | null; nda: string | null; uai: string | null; email: string | null; phone: string | null;
    website: string | null; legalName: string | null; brandColor: string | null;
  };
}): OrgInfo {
  const t = ctx.tenant;
  return {
    id: ctx.org.id, name: ctx.org.name, legalName: t.legalName, city: t.city, address: t.address, siret: t.siret, nda: t.nda,
    uai: t.type !== "of" ? t.uai : null, email: t.email, phone: t.phone, website: t.website, brandColor: t.brandColor,
  };
}
