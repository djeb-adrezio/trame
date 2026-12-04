import "server-only";
import { dateLongue } from "@trame/core";
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from "pdf-lib";
import { embedOrgLogo, hexRgb } from "@/lib/pedago/pdf";

/**
 * Génération de PDF sobres (programme de formation, convocation, attestation…).
 * Polices standard (WinAnsi) : on normalise les caractères non encodables.
 */
export type PdfBlock = { heading?: string; text?: string; bullets?: string[]; rows?: Array<[string, string]> };

export function pdfSafe(s: string): string {
  return s
    .replace(/[   ]/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[–—]/g, "-")
    .replace(/[^\x20-\x7E -ÿŒœ€\n]/g, "");
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of pdfSafe(text).split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    let line = "";
    for (const w of words) {
      const t = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = w; } else line = t;
    }
    out.push(line);
  }
  return out;
}

export async function buildPdf(opts: {
  orgName: string; title: string; subtitle?: string; blocks: PdfBlock[]; footer?: string;
  /** Espace émetteur : son logo et sa couleur de marque remplacent la marque trame en en-tête. */
  orgId?: string | null; contact?: string | null; brandColor?: string | null;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(pdfSafe(opts.title));
  doc.setAuthor(pdfSafe(opts.orgName));
  doc.setProducer("trame");
  doc.setCreator("trame");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const logo = await embedOrgLogo(doc, opts.orgId);
  const ink = rgb(0.04, 0.04, 0.045);
  const muted = rgb(0.32, 0.32, 0.36);
  const mauve = hexRgb(opts.brandColor, rgb(0.43, 0.16, 0.85));
  const W = 595.28, H = 841.89, M = 56, CW = W - 2 * M;

  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;
  const newPage = () => { page = doc.addPage([W, H]); y = H - M; };
  const need = (h: number) => { if (y - h < M + 30) newPage(); };
  const draw = (t: string, x: number, size: number, font: PDFFont, color = ink) => page.drawText(pdfSafe(t), { x, y, size, font, color });

  // En-tête : logo de l'espace (ou marque trame), nom et coordonnées
  let textX = M + 32;
  if (logo) {
    const scale = Math.min(110 / logo.width, 30 / logo.height);
    const w = logo.width * scale, h = logo.height * scale;
    page.drawImage(logo, { x: M, y: y - 26 + (30 - h) / 2, width: w, height: h });
    textX = M + w + 10;
  } else {
    page.drawRectangle({ x: M, y: y - 22, width: 22, height: 22, color: ink });
    page.drawCircle({ x: M + 16.5, y: y - 16.5, size: 1.8, color: mauve });
  }
  y -= 13;
  draw(opts.orgName, textX, 12, bold);
  if (opts.contact) { y -= 12; draw(opts.contact.slice(0, 110), textX, 8, regular, muted); y -= 20; } else y -= 32;
  for (const l of wrap(opts.title, bold, 20, CW)) { need(26); draw(l, M, 20, bold); y -= 26; }
  if (opts.subtitle) for (const l of wrap(opts.subtitle, regular, 11, CW)) { need(16); draw(l, M, 11, regular, muted); y -= 16; }
  y -= 8;
  page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: rgb(0.89, 0.89, 0.9) });
  y -= 22;

  for (const b of opts.blocks) {
    if (b.heading) { need(30); draw(b.heading, M, 12.5, bold); y -= 19; }
    if (b.text) { for (const l of wrap(b.text, regular, 10.5, CW)) { need(15); draw(l, M, 10.5, regular); y -= 15; } y -= 4; }
    if (b.bullets) for (const item of b.bullets) {
      const lines = wrap(item, regular, 10.5, CW - 14);
      lines.forEach((l, i) => { need(15); if (i === 0) draw("•", M + 2, 10.5, bold); draw(l, M + 14, 10.5, regular); y -= 15; });
    }
    if (b.rows) for (const [k, v] of b.rows) {
      const lines = wrap(v, regular, 10.5, CW - 170);
      need(15 * lines.length);
      draw(k, M, 10.5, bold, muted);
      lines.forEach((l) => { draw(l, M + 170, 10.5, regular); y -= 15; });
    }
    y -= 12;
  }

  const foot = opts.footer ?? `Document généré par trame le ${dateLongue(new Date())}.`;
  for (const p of doc.getPages()) {
    p.drawText(pdfSafe(foot), { x: M, y: 32, size: 8.5, font: regular, color: muted });
  }
  return doc.save();
}

/** Ligne de coordonnées d'un espace pour l'en-tête des PDF (adresse, téléphone, e-mail, site). */
export function pdfContactLine(t: { address: string | null; city: string | null; phone: string | null; email: string | null; website: string | null }): string {
  const city = t.city && !(t.address ?? "").toLowerCase().includes(t.city.toLowerCase()) ? t.city : null;
  return [t.address, city, t.phone, t.email, t.website?.replace(/^https?:\/\//, "").replace(/\/$/, "")].filter(Boolean).join(" · ");
}

export function pdfResponse(bytes: Uint8Array, filename: string, inline = true): Response {
  const safe = pdfSafe(filename).replace(/[^\w.\- ]+/g, "").trim() || "document";
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${safe}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
