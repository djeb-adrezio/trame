/**
 * Envoi d'e-mails : Resend si RESEND_API_KEY est renseignée, sinon
 * mode local (affichage console + journal .data/mails.jsonl consultable
 * sur /dev/mails dans l'app web).
 */
import { slugify } from "@trame/core";
import { env } from "@trame/env";
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { Resend } from "resend";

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

/** Gabarit HTML sobre aux couleurs de trame. */
export function layout(opts: { title: string; intro: string; code?: string; cta?: { label: string; url: string }; outro?: string }): string {
  const code = opts.code
    ? `<div style="font-family:'JetBrains Mono',Consolas,monospace;font-size:32px;letter-spacing:10px;font-weight:600;background:#F4F4F5;border-radius:12px;padding:18px 0;text-align:center;margin:24px 0;color:#0A0A0B">${opts.code}</div>`
    : "";
  const cta = opts.cta
    ? `<a href="${opts.cta.url}" style="display:inline-block;background:#0A0A0B;color:#FFFFFF;text-decoration:none;font-weight:600;padding:12px 20px;border-radius:10px;margin:20px 0">${opts.cta.label}</a>`
    : "";
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#FAFAFA;font-family:Inter,Segoe UI,Arial,sans-serif;color:#0A0A0B">
<div style="max-width:520px;margin:0 auto;padding:40px 24px">
  <div style="display:flex;align-items:center;gap:10px;margin-bottom:28px">
    <span style="display:inline-block;width:28px;height:28px;background:#0A0A0B;border-radius:8px;color:#fff;text-align:center;line-height:28px;font-weight:700">T</span>
    <span style="font-weight:600;font-size:18px;letter-spacing:-0.03em">trame</span>
  </div>
  <div style="background:#FFFFFF;border:1px solid #E4E4E7;border-radius:16px;padding:28px">
    <h1 style="font-size:20px;margin:0 0 12px">${opts.title}</h1>
    <p style="font-size:15px;line-height:1.55;color:#3F3F46;margin:0">${opts.intro}</p>
    ${code}${cta}
    ${opts.outro ? `<p style="font-size:13px;line-height:1.55;color:#6B6B73;margin:16px 0 0">${opts.outro}</p>` : ""}
  </div>
  <p style="font-size:12px;color:#6B6B73;margin-top:20px">trame — le fil conducteur de votre centre de formation.</p>
</div></body></html>`;
}

export const emails = {
  otp(to: string, otp: string, type: string) {
    const subject = type === "forget-password" ? `Réinitialisation : ${otp}` : `Votre code de connexion : ${otp}`;
    const intro = type === "forget-password"
      ? "Voici le code pour choisir un nouveau mot de passe."
      : "Voici votre code de connexion à trame. Il est valable 10 minutes.";
    return sendEmail({
      to, subject, tag: "otp",
      html: layout({ title: "Votre code", intro, code: otp, outro: "Si vous n'êtes pas à l'origine de cette demande, ignorez cet e-mail." }),
      text: `${intro}\n\nCode : ${otp}\n\nValable 10 minutes.`,
    });
  },
  magicLink(to: string, url: string) {
    return sendEmail({
      to, subject: "Votre lien de connexion à trame", tag: "magic-link",
      html: layout({ title: "Connexion en un clic", intro: "Cliquez sur le bouton ci-dessous pour vous connecter. Le lien expire dans 10 minutes.", cta: { label: "Me connecter", url } }),
      text: `Connectez-vous avec ce lien (valable 10 minutes) :\n${url}`,
    });
  },
  invitation(to: string, orgName: string, inviter: string, url: string, role: string) {
    return sendEmail({
      to, subject: `${inviter} vous invite sur l'espace ${orgName}`, tag: "invitation",
      html: layout({ title: `Rejoignez ${orgName}`, intro: `${inviter} vous invite à rejoindre l'espace <b>${orgName}</b> sur trame en tant que <b>${role}</b>.`, cta: { label: "Accepter l'invitation", url } }),
      text: `${inviter} vous invite à rejoindre ${orgName} (${role}).\n${url}`,
    });
  },
  verify(to: string, url: string) {
    return sendEmail({
      to, subject: "Confirmez votre adresse e-mail", tag: "verify",
      html: layout({ title: "Confirmez votre adresse", intro: "Merci de confirmer votre adresse e-mail pour sécuriser votre compte.", cta: { label: "Confirmer", url } }),
      text: `Confirmez votre adresse : ${url}`,
    });
  },
  resetPassword(to: string, url: string) {
    return sendEmail({
      to, subject: "Choisissez un nouveau mot de passe", tag: "reset",
      html: layout({ title: "Nouveau mot de passe", intro: "Cliquez ci-dessous pour choisir un nouveau mot de passe.", cta: { label: "Choisir un mot de passe", url } }),
      text: `Choisissez un nouveau mot de passe : ${url}`,
    });
  },
};
