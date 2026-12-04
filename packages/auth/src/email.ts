/**
 * Envoi d'e-mails : Resend si RESEND_API_KEY est renseignée, sinon
 * mode local (affichage console + journal .data/mails.jsonl consultable
 * sur /dev/mails dans l'app web).
 *
 * Gabarit : ./email-layout.ts. Modèles (objet, HTML, texte) : ./email-templates.ts,
 * visibles avec des données d'exemple sur /dev/mails/modeles.
 */
import { slugify } from "@trame/core";
import { env } from "@trame/env";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Resend } from "resend";
import type { MailBrand } from "./email-layout";
import { invitationEmail, magicLinkEmail, otpEmail, resetPasswordEmail, verifyEmail, type EmailTemplate } from "./email-templates";

export type Mail = { to: string; subject: string; html: string; text: string; tag?: string };

function rootDir(): string {
  let dir = resolve(process.cwd());
  for (let i = 0; i < 8; i++) {
    if (existsSync(join(dir, "pnpm-workspace.yaml"))) return dir;
    const p = dirname(dir);
    if (p === dir) break;
    dir = p;
  }
  return process.cwd();
}

export const LOCAL_MAILBOX = () => join(rootDir(), ".data", "mails.jsonl");

let resend: Resend | null = null;

/** Adresses fictives du jeu de démo : jamais envoyées à Resend (évite les rebonds). */
const DEMO_DOMAINS = /@(trame|lekol|kour|batisud|oisante|tipas|fanal|demo\.trame)\.re$/i;
/** Entreprises fictives du jeu de démo (packages/db/scripts/seed.ts) : rh@<slug>.re, tuteurs, etc. */
const DEMO_COMPANY_SLUGS = new Set([
  "Run Market", "Ti Bazar Distribution", "Lagon Hôtel & Spa", "Cases Créoles Immobilier", "Batimax Océan Indien", "Clinique des Flamboyants",
  "Kaz Numérik", "Transports Sud Express", "Boulangerie Ti Pain", "Pharmacie du Barachois", "Volcan Logistique", "Austral Bureautique",
  "Saveurs Péi", "Garage Piton Auto", "Hôtel Le Récif", "Pépinières du Tampon", "Océan Assurances", "Domicile Services Réunion",
  "Cimenterie de l'Est", "Agence Web Zarlor", "Supermarché Les Badamiers", "Café Bourbon", "Électricité Leu", "Imprimerie Dionysienne",
].map((n) => slugify(n)));
export function isDemoAddress(to: string): boolean {
  const email = to.trim().toLowerCase();
  if (DEMO_DOMAINS.test(email)) return true;
  const m = email.match(/@([a-z0-9-]+)\.re$/);
  return !!m && DEMO_COMPANY_SLUGS.has(m[1]!);
}

function writeLocal(mail: Mail) {
  try {
    const file = LOCAL_MAILBOX();
    mkdirSync(dirname(file), { recursive: true });
    appendFileSync(file, JSON.stringify({ ...mail, at: new Date().toISOString() }) + "\n", "utf8");
  } catch {
    /* lecture seule (serverless) : on se contente de la console */
  }
}

export async function sendEmail(mail: Mail): Promise<{ ok: boolean; id?: string; local?: boolean }> {
  // En développement, chaque e-mail est aussi copié dans la boîte locale (/dev/mails).
  if (!env.isProduction) writeLocal(mail);
  if (env.RESEND_API_KEY && !isDemoAddress(mail.to)) {
    resend ??= new Resend(env.RESEND_API_KEY);
    const { data, error } = await resend.emails.send({
      from: env.EMAIL_FROM,
      to: mail.to,
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      tags: mail.tag ? [{ name: "type", value: mail.tag }] : undefined,
    });
    if (error) {
      console.error("[trame:email] échec Resend", error.message);
      return { ok: false };
    }
    return { ok: true, id: data?.id };
  }
  // Mode local (déjà copié dans la boîte locale en développement)
  if (env.isProduction) writeLocal(mail);
  console.log(`\n┌─ [trame:email local] → ${mail.to}\n│ ${mail.subject}\n│ ${mail.text.split("\n").join("\n│ ")}\n└─────────────────────────────\n`);
  return { ok: true, local: true };
}

/* ------------------------------------------------------------------ */
/* Gabarit et modèles                                                  */
/* ------------------------------------------------------------------ */

export {
  ILLUSTRATIONS, ILLUSTRATION_SIZE, PUBLIC_WEB_FALLBACK, escapeHtml, htmlToText, illustrationUrl, layout, publicWebUrl, renderEmail, textToHtml,
  type Cta, type Detail, type EmailBlock, type Illustration, type LayoutOptions, type MailBrand, type Notice, type RenderedEmail, type Tone,
} from "./email-layout";
export * as templates from "./email-templates";
export type { EmailTemplate } from "./email-templates";

/** Envoie un modèle (`templates.*`) à un destinataire. */
export function sendTemplate(to: string, t: EmailTemplate) {
  return sendEmail({ to, subject: t.subject, html: t.html, text: t.text, tag: t.tag });
}

/** E-mails d'authentification envoyés par better-auth et la console. */
export const emails = {
  otp(to: string, otp: string, type: string) {
    return sendTemplate(to, otpEmail({ otp, type }));
  },
  magicLink(to: string, url: string) {
    return sendTemplate(to, magicLinkEmail({ url }));
  },
  invitation(to: string, orgName: string, inviter: string, url: string, role: string, brand?: MailBrand | null) {
    return sendTemplate(to, invitationEmail({ orgName, inviter, url, role, brand }));
  },
  verify(to: string, url: string) {
    return sendTemplate(to, verifyEmail({ url }));
  },
  resetPassword(to: string, url: string) {
    return sendTemplate(to, resetPasswordEmail({ url }));
  },
};
