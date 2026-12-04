/**
 * Modèles d'e-mails de trame : chaque fonction renvoie l'objet, le HTML, le texte
 * brut et l'étiquette d'envoi, sans rien envoyer. Les actions les passent à
 * `sendEmail`, la galerie /dev/mails/modeles les affiche avec des données d'exemple.
 *
 * Les paramètres sont du texte brut : l'échappement HTML est fait ici.
 */
import { escapeHtml as esc, renderEmail, type EmailBlock, type MailBrand } from "./email-layout";

export type EmailTemplate = { subject: string; html: string; text: string; tag: string };

const firstName = (name: string | null | undefined) => (name ?? "").trim().split(/\s+/)[0] ?? "";
const hello = (name?: string | null) => (firstName(name) ? `Bonjour ${esc(firstName(name))},` : "Bonjour,");

/** Libellés français des rôles d'un espace (packages/auth/src/permissions.ts). */
const ROLE_LABELS: Record<string, string> = {
  owner: "propriétaire", admin: "administrateur", direction: "direction", pedagogie: "pédagogie",
  relations_entreprises: "relations entreprises", scolarite: "scolarité", qualite: "qualité",
  handicap: "référent handicap", formateur: "formateur", apprenant: "apprenant", tuteur: "tuteur",
  candidat: "candidat", member: "membre",
};
export const roleLabel = (role: string) => ROLE_LABELS[role] ?? role;

/**
 * Signature ajoutée sous un texte rédigé par l'équipe, sauf s'il se termine déjà
 * par une formule de politesse ou par le nom de l'expéditeur (brouillons préremplis).
 */
function signatureFor(body: string, name: string, org: string): { name: string; role: string } | undefined {
  const tail = body.trim().slice(-200).toLowerCase();
  const signed = /cordialement|salutations|bien à vous|à bientôt|bonne (journée|soirée)/.test(tail) || (name.trim() !== "" && tail.includes(name.trim().toLowerCase()));
  return signed ? undefined : { name, role: org };
}

const IGNORE ="Vous n'êtes pas à l'origine de cette demande ? Ignorez simplement cet e-mail : rien ne sera modifié sans vous.";

/* ================================================================== */
/* Authentification (marque trame)                                     */
/* ================================================================== */

/** Code à usage unique (better-auth emailOTP). `type` : sign-in, email-verification, forget-password… */
export function otpEmail(p: { otp: string; type: string }): EmailTemplate {
  const kind = p.type === "forget-password" ? "reset" : p.type === "email-verification" ? "verify" : "signin";
  const cfg = {
    signin: {
      subject: `Votre code de connexion trame : ${p.otp}`,
      title: "Votre code de connexion",
      intro: "Saisissez ce code dans la fenêtre de connexion pour accéder à votre espace trame.",
      illustration: "connexion" as const,
      reason: "Vous recevez cet e-mail car une connexion à trame a été demandée avec cette adresse.",
    },
    verify: {
      subject: `Code de vérification trame : ${p.otp}`,
      title: "Vérifiez votre adresse e-mail",
      intro: "Saisissez ce code pour confirmer que cette adresse vous appartient.",
      illustration: "verification" as const,
      reason: "Vous recevez cet e-mail car cette adresse a été saisie sur trame.",
    },
    reset: {
      subject: `Code de réinitialisation trame : ${p.otp}`,
      title: "Réinitialisez votre mot de passe",
      intro: "Saisissez ce code pour choisir un nouveau mot de passe.",
      illustration: "securite" as const,
      reason: "Vous recevez cet e-mail car une réinitialisation de mot de passe a été demandée pour ce compte.",
    },
  }[kind];
  const r = renderEmail({
    title: cfg.title,
    illustration: cfg.illustration,
    eyebrow: "Sécurité du compte",
    preheader: `Code valable 10 minutes : ${p.otp}. Ne le communiquez à personne.`,
    intro: cfg.intro,
    code: p.otp,
    codeCaption: "Valable 10 minutes · à usage unique",
    notice: { tone: "neutral", html: `${IGNORE} Ne communiquez jamais ce code, pas même à l'équipe trame.` },
    reason: cfg.reason,
  });
  return { subject: cfg.subject, tag: "otp", ...r };
}

export function magicLinkEmail(p: { url: string }): EmailTemplate {
  const r = renderEmail({
    title: "Connectez-vous en un clic",
    illustration: "connexion",
    eyebrow: "Sécurité du compte",
    preheader: "Votre lien personnel de connexion, valable 10 minutes.",
    intro: "Cliquez sur le bouton ci-dessous pour ouvrir votre session. Ce lien est personnel et expire dans <b>10 minutes</b>.",
    cta: { label: "Me connecter", url: p.url },
    notice: { tone: "neutral", html: IGNORE },
    reason: "Vous recevez cet e-mail car une connexion à trame a été demandée avec cette adresse.",
  });
  return { subject: "Votre lien de connexion à trame", tag: "magic-link", ...r };
}

export function verifyEmail(p: { url: string }): EmailTemplate {
  const r = renderEmail({
    title: "Confirmez votre adresse e-mail",
    illustration: "verification",
    eyebrow: "Dernière étape",
    preheader: "Un clic pour confirmer votre adresse et sécuriser votre compte.",
    intro: "Une dernière étape : confirmez que cette adresse vous appartient. Vous pourrez ainsi recevoir vos codes de connexion et récupérer votre compte en cas de besoin.",
    cta: { label: "Confirmer mon adresse", url: p.url },
    notice: { tone: "neutral", html: "Vous n'avez pas créé de compte sur trame ? Ignorez cet e-mail, l'adresse ne sera pas confirmée." },
    reason: "Vous recevez cet e-mail car cette adresse a été saisie lors de la création d'un compte trame.",
  });
  return { subject: "Confirmez votre adresse e-mail", tag: "verify", ...r };
}

export function resetPasswordEmail(p: { url: string }): EmailTemplate {
  const r = renderEmail({
    title: "Choisissez un nouveau mot de passe",
    illustration: "securite",
    eyebrow: "Sécurité du compte",
    preheader: "Le lien pour choisir un nouveau mot de passe trame.",
    intro: "Nous avons reçu une demande de réinitialisation du mot de passe de votre compte trame. Cliquez sur le bouton pour en choisir un nouveau.",
    cta: { label: "Choisir un nouveau mot de passe", url: p.url },
    notice: { tone: "neutral", html: "Vous n'êtes pas à l'origine de cette demande ? Ignorez cet e-mail : votre mot de passe actuel reste inchangé." },
    reason: "Vous recevez cet e-mail car une réinitialisation de mot de passe a été demandée pour ce compte.",
  });
  return { subject: "Réinitialisation de votre mot de passe trame", tag: "reset", ...r };
}

/** Invitation à rejoindre un espace (aux couleurs de l'espace si `brand`). */
export function invitationEmail(p: { orgName: string; inviter: string; url: string; role: string; brand?: MailBrand | null }): EmailTemplate {
  const role = roleLabel(p.role);
  const r = renderEmail({
    brand: p.brand,
    title: `Rejoignez l'espace ${esc(p.orgName)}`,
    illustration: "invitation",
    eyebrow: "Invitation",
    preheader: `${p.inviter} vous invite à rejoindre ${p.orgName} sur trame.`,
    intro: `Bonjour,<br><br><b>${esc(p.inviter)}</b> vous invite à rejoindre l'équipe de <b>${esc(p.orgName)}</b> sur trame, l'outil de gestion du centre.`,
    details: [
      { label: "Espace", value: p.orgName },
      { label: "Votre rôle", value: role.charAt(0).toUpperCase() + role.slice(1) },
      { label: "Invitation de", value: p.inviter },
    ],
    cta: { label: "Accepter l'invitation", url: p.url },
    notice: { tone: "neutral", html: `Cette invitation vous est personnelle. Vous ne connaissez pas ${esc(p.inviter)} ? Ignorez simplement cet e-mail.` },
    reason: `Vous recevez cet e-mail car ${p.inviter} a saisi votre adresse pour vous inviter dans l'espace ${p.orgName}.`,
  });
  return { subject: `${p.inviter} vous invite à rejoindre ${p.orgName} sur trame`, tag: "invitation", ...r };
}

/* ================================================================== */
/* Ouverture d'espace (marque trame)                                   */
/* ================================================================== */

export function trialWelcomeEmail(p: { name: string; centre: string; endDate: string; url: string }): EmailTemplate {
  const r = renderEmail({
    title: `Bienvenue ${esc(firstName(p.name))}, votre espace est prêt`,
    illustration: "bienvenue",
    eyebrow: "Essai gratuit de 14 jours",
    preheader: `L'espace ${p.centre} est ouvert jusqu'au ${p.endDate}, avec toutes les fonctionnalités de l'offre Pro.`,
    blocks: [
      { type: "html", html: `L'espace <b>${esc(p.centre)}</b> est ouvert. Pendant votre essai, toutes les fonctionnalités de l'offre Pro sont à vous : catalogue public, recrutement, contrats, planning, émargement, notes, examens, Qualiopi et facturation.` },
      { type: "details", rows: [
        { label: "Espace", value: p.centre },
        { label: "Offre", value: "Pro, en essai gratuit" },
        { label: "Fin de l'essai", value: p.endDate },
      ] },
      { type: "button", label: "Ouvrir mon espace", url: p.url, fallback: false },
      { type: "steps", title: "Pour bien démarrer", items: [
        { title: "Ajoutez vos formations", text: "Elles alimentent le catalogue, le planning et les contrats." },
        { title: "Invitez votre équipe", text: "Direction, pédagogie, scolarité : chacun son accès." },
        { title: "Publiez votre catalogue", text: "Les candidats se pré-inscrivent en ligne, directement dans votre espace." },
      ] },
    ],
    outro: "Une question ? Écrivez-nous à <a href=\"mailto:contact@trame.re\" class=\"t-link\" style=\"color:#0A0A0B;text-decoration:underline\">contact@trame.re</a>, nous vous répondons rapidement.",
    reason: "Vous recevez cet e-mail car vous venez de créer un espace d'essai sur trame.",
  });
  return { subject: `Bienvenue sur trame : l'espace ${p.centre} est prêt`, tag: "essai", ...r };
}

/** Espace créé à l'activation de l'application de bureau. */
export function desktopWelcomeEmail(p: { name: string; orgName: string; url: string }): EmailTemplate {
  const r = renderEmail({
    title: `Bienvenue sur trame, ${esc(firstName(p.name))}`,
    illustration: "bureau",
    eyebrow: "Application de bureau",
    preheader: `L'espace ${p.orgName} vient d'être créé : vous en êtes le responsable.`,
    intro: `L'espace <b>${esc(p.orgName)}</b> vient d'être créé lors de l'activation de l'application de bureau. Vous en êtes le responsable : vous pouvez inviter votre équipe et retrouver vos données depuis n'importe quel navigateur.`,
    cta: { label: "Me connecter", url: p.url },
    linkFallback: false,
    notice: { tone: "info", title: "Pas de mot de passe à retenir", html: "Pour vous connecter, saisissez simplement votre adresse e-mail : un code à usage unique vous est envoyé." },
    reason: "Vous recevez cet e-mail car votre adresse a été indiquée lors de l'activation de l'application de bureau trame.",
  });
  return { subject: `Votre espace ${p.orgName} est prêt sur trame`, tag: "desktop-espace", ...r };
}

/* ================================================================== */
/* Candidats et apprenants (aux couleurs de l'espace)                  */
/* ================================================================== */

/** Accusé de réception d'une pré-inscription (catalogue web ou application mobile). */
export function preRegistrationEmail(p: {
  brand: MailBrand; firstName: string; formation: string; orgName: string;
  dossier?: string | null; funding?: string | null; session?: string | null;
  /** Lien vers l'espace candidat (catalogue web) ; sans lien, on renvoie vers l'application. */
  url?: string | null;
}): EmailTemplate {
  const blocks: EmailBlock[] = [
    { type: "html", html: `${hello(p.firstName)}<br><br>Merci pour votre intérêt pour la formation <b>${esc(p.formation)}</b>. L'équipe de ${esc(p.orgName)} a bien reçu votre demande et revient vers vous très vite.` },
    { type: "details", title: "Votre demande", rows: [
      { label: "Formation", value: p.formation },
      { label: "Centre", value: p.orgName },
      { label: "Session", value: p.session ?? "" },
      { label: "N° de dossier", value: p.dossier ?? "" },
      { label: "Financement envisagé", value: p.funding ?? "" },
    ] },
    { type: "steps", title: "La suite de votre candidature", items: p.url
      ? [
        { title: "Déposez vos pièces justificatives", text: "Depuis votre espace candidat, en quelques minutes." },
        { title: "L'équipe étudie votre dossier", text: "Elle vous contacte si une information manque." },
        { title: "Entretien de motivation", text: "Pour faire connaissance et valider votre projet." },
      ]
      : [
        { title: "Test de positionnement", text: "Pour situer votre niveau de départ." },
        { title: "Entretien de motivation", text: "Pour faire connaissance et valider votre projet." },
      ] },
  ];
  if (p.url) blocks.push({ type: "button", label: "Accéder à mon espace candidat", url: p.url });
  blocks.push({ type: "notice", tone: "info", html: p.url
    ? "Pour vous connecter, saisissez simplement cette adresse e-mail : un code à usage unique vous sera envoyé."
    : "Suivez votre candidature dans l'application trame en vous connectant avec cette adresse e-mail." });
  const r = renderEmail({
    brand: p.brand,
    title: "Votre pré-inscription est bien reçue",
    illustration: "inscription",
    eyebrow: "Pré-inscription",
    preheader: `${p.orgName} a bien reçu votre demande pour ${p.formation}${p.dossier ? ` (dossier ${p.dossier})` : ""}.`,
    blocks,
    reason: `Vous recevez cet e-mail car une pré-inscription a été faite avec cette adresse auprès de ${p.orgName}. Si ce n'est pas vous, ignorez ce message.`,
  });
  return { subject: `Pré-inscription reçue : ${p.formation}`, tag: "preinscription", ...r };
}

/** Relance des pièces manquantes d'une candidature (texte rédigé par l'équipe). */
export function missingDocumentsEmail(p: { brand: MailBrand; subject: string; body: string; url: string; orgName: string; senderName: string; missing?: string[] }): EmailTemplate {
  const blocks: EmailBlock[] = [{ type: "paragraphs", text: p.body }];
  if (p.missing?.length) blocks.push({ type: "list", title: "Pièces attendues", items: p.missing });
  blocks.push({ type: "button", label: "Déposer mes pièces", url: p.url });
  const r = renderEmail({
    brand: p.brand,
    title: esc(p.subject),
    illustration: "dossier",
    eyebrow: "Votre candidature",
    preheader: p.missing?.length ? `${p.missing.length} pièce${p.missing.length > 1 ? "s" : ""} à déposer dans votre espace candidat.` : "Des pièces sont à déposer dans votre espace candidat.",
    blocks,
    signature: signatureFor(p.body, p.senderName, p.orgName),
    reason: `Vous recevez cet e-mail car vous avez déposé une candidature auprès de ${p.orgName}.`,
  });
  return { subject: p.subject, tag: "relance-pieces", ...r };
}

/** Message rédigé par l'équipe : fil de discussion, campagne ou message à un apprenant. */
export function teamMessageEmail(p: {
  brand: MailBrand; subject: string; body: string; senderName: string; orgName: string;
  kind: "fil" | "campagne" | "apprenant"; recipientName?: string | null;
}): EmailTemplate {
  const blocks: EmailBlock[] = [];
  if (p.recipientName) blocks.push({ type: "html", html: hello(p.recipientName) });
  blocks.push({ type: "paragraphs", text: p.body });
  const r = renderEmail({
    brand: p.brand,
    title: esc(p.subject),
    illustration: "message",
    eyebrow: p.kind === "campagne" ? "Information" : "Nouveau message",
    preheader: p.body.replace(/\s+/g, " ").slice(0, 120),
    blocks,
    signature: signatureFor(p.body, p.senderName, p.orgName),
    outro: p.kind === "campagne" ? undefined : "Pour répondre, répondez simplement à cet e-mail ou écrivez depuis votre espace trame.",
    reason: p.kind === "campagne"
      ? `Vous recevez cet e-mail car vous êtes en relation avec ${p.orgName} (formation, entreprise ou équipe).`
      : `Message envoyé par ${p.senderName} (${p.orgName}) via trame.`,
  });
  const tag = p.kind === "campagne" ? "campagne" : p.kind === "apprenant" ? "apprenant" : "messagerie";
  return { subject: p.subject, tag, ...r };
}

/** Document généré pour un apprenant (à signer ou pour information). */
export function documentEmail(p: { brand: MailBrand; kindLabel: string; kind: string; title: string; content: string; orgName: string; toSign: boolean; url: string }): EmailTemplate {
  const r = renderEmail({
    brand: p.brand,
    title: p.toSign ? `Un document vous attend pour signature` : esc(p.title),
    illustration: p.toSign ? "signature" : "document",
    eyebrow: p.kindLabel,
    preheader: p.toSign ? `${p.title} : à signer dans votre espace apprenant.` : `${p.title}, de la part de ${p.orgName}.`,
    blocks: [
      { type: "html", html: p.toSign
        ? `${esc(p.orgName)} vous a transmis le document <b>${esc(p.title)}</b>. Prenez le temps de le relire, puis signez-le depuis votre espace apprenant.`
        : `${esc(p.orgName)} vous a transmis un nouveau document. Il est aussi disponible dans votre espace apprenant.` },
      { type: "quote", text: p.content, author: `${p.title} · ${p.orgName}` },
      { type: "button", label: p.toSign ? "Signer le document" : "Voir dans mon espace", url: p.url },
    ],
    reason: `Vous recevez cet e-mail car vous suivez une formation avec ${p.orgName}.`,
  });
  return { subject: p.toSign ? `Document à signer : ${p.title}` : `Nouveau document : ${p.title}`, tag: `document-${p.kind}`, ...r };
}

/** Convocation à une épreuve d'examen. */
export function examConvocationEmail(p: { brand: MailBrand; examTitle: string; date: string; time: string; place: string; content: string; orgName: string; url: string }): EmailTemplate {
  const r = renderEmail({
    brand: p.brand,
    title: "Votre convocation à l'examen",
    illustration: "planning",
    eyebrow: "Convocation",
    preheader: `${p.date} à ${p.time}, ${p.place}.`,
    blocks: [
      { type: "details", title: "L'essentiel", rows: [
        { label: "Épreuve", value: p.examTitle },
        { label: "Date", value: p.date },
        { label: "Heure de convocation", value: p.time },
        { label: "Lieu", value: p.place },
      ] },
      { type: "quote", text: p.content, author: `Convocation · ${p.orgName}` },
      { type: "button", label: "Voir ma convocation", url: p.url, fallback: false },
      { type: "notice", tone: "info", html: "Conservez cette convocation : elle reste disponible à tout moment dans votre espace apprenant." },
    ],
    reason: `Vous recevez cet e-mail car vous êtes inscrit(e) à cette épreuve avec ${p.orgName}.`,
  });
  return { subject: `Convocation : ${p.examTitle}`, tag: "convocation-examen", ...r };
}

/** Publication des résultats d'examen. */
export function examResultsEmail(p: { brand: MailBrand; firstName: string; formation: string; juryDate: string; decision: string; admitted: boolean; mention?: string | null; orgName: string; url: string }): EmailTemplate {
  const r = renderEmail({
    brand: p.brand,
    title: p.admitted ? `Félicitations ${esc(p.firstName)} !` : "Vos résultats sont disponibles",
    illustration: p.admitted ? "succes" : "resultats",
    eyebrow: "Résultats d'examen",
    preheader: `Le jury du ${p.juryDate} a délibéré : ${p.decision.toLowerCase()}${p.mention ? `, mention ${p.mention}` : ""}.`,
    blocks: [
      { type: "html", html: `${hello(p.firstName)}<br><br>Le jury du ${esc(p.juryDate)} a délibéré pour la formation <b>${esc(p.formation)}</b>.` },
      { type: "details", rows: [
        { label: "Formation", value: p.formation },
        { label: "Décision", value: p.decision },
        { label: "Mention", value: p.mention ?? "" },
      ] },
      p.admitted
        ? { type: "notice", tone: "success", title: "Bravo pour ce beau parcours", html: `Toute l'équipe de ${esc(p.orgName)} vous adresse ses félicitations.` }
        : { type: "notice", tone: "neutral", html: "L'équipe pédagogique reste à votre disposition pour en parler et préparer la suite de votre parcours." },
      { type: "button", label: "Consulter mon relevé de notes", url: p.url, fallback: false },
    ],
    reason: `Vous recevez cet e-mail car vous étiez candidat(e) à cette session d'examen avec ${p.orgName}.`,
  });
  return { subject: `Résultats : ${p.formation}`, tag: "resultats-examen", ...r };
}

/* ================================================================== */
/* Employeurs et payeurs (aux couleurs de l'espace)                    */
/* ================================================================== */

/** Information de l'employeur sur les absences d'un apprenti (texte rédigé par l'équipe). */
export function employerAbsenceEmail(p: { brand: MailBrand; subject: string; body: string; senderName: string; orgName: string; learnerName?: string | null; absences?: number }): EmailTemplate {
  const blocks: EmailBlock[] = [];
  if (p.learnerName || p.absences) {
    blocks.push({ type: "details", rows: [
      { label: "Apprenant", value: p.learnerName ?? "" },
      { label: "Absences signalées", value: p.absences ? String(p.absences) : "" },
    ] });
  }
  blocks.push({ type: "paragraphs", text: p.body });
  const r = renderEmail({
    brand: p.brand,
    title: esc(p.subject),
    illustration: "absence",
    eyebrow: "Suivi de l'assiduité",
    preheader: p.body.replace(/\s+/g, " ").slice(0, 120),
    blocks,
    signature: signatureFor(p.body, p.senderName, p.orgName),
    outro: "Pour toute question, répondez simplement à cet e-mail.",
    reason: `Vous recevez cet e-mail en tant qu'employeur ou tuteur d'un apprenti suivi par ${p.orgName}.`,
  });
  return { subject: p.subject, tag: "absence-employeur", ...r };
}

/** Relance d'une facture du centre (apprenant ou entreprise). */
export function invoiceReminderEmail(p: { brand: MailBrand; number: string; amount: string; label: string; who?: string | null; dueDate?: string | null; overdue: boolean; senderName: string; orgName: string }): EmailTemplate {
  const r = renderEmail({
    brand: p.brand,
    title: `Facture ${esc(p.number)} en attente de règlement`,
    illustration: "facture",
    eyebrow: p.overdue ? "Échéance dépassée" : "Rappel de paiement",
    preheader: `Facture ${p.number} de ${p.amount}${p.dueDate ? `, échéance du ${p.dueDate}` : ""}.`,
    blocks: [
      { type: "html", html: "Bonjour,<br><br>Sauf erreur de notre part, la facture ci-dessous reste à régler." },
      { type: "details", title: "Récapitulatif", rows: [
        { label: "Facture", value: p.number },
        { label: "Objet", value: `${p.label}${p.who ? ` (${p.who})` : ""}` },
        { label: "Montant", value: p.amount },
        { label: p.overdue ? "Échue le" : "Échéance", value: p.dueDate ?? "" },
      ] },
      { type: "paragraphs", text: "Nous vous remercions de bien vouloir procéder à son règlement, ou de nous signaler toute difficulté en répondant à cet e-mail." },
      { type: "notice", tone: "neutral", html: "Votre règlement est déjà parti ? Merci de ne pas tenir compte de ce message." },
    ],
    signature: { name: p.senderName, role: p.orgName },
    reason: `Vous recevez cet e-mail car une facture de ${p.orgName} est adressée à votre nom ou à votre structure.`,
  });
  return { subject: `Relance : facture ${p.number} (${p.amount})`, tag: "relance_facture", ...r };
}

/* ================================================================== */
/* Console trame → espaces (marque trame)                              */
/* ================================================================== */

/** Rappel d'une facture d'abonnement trame (console › Revenus). */
export function platformInvoiceEmail(p: { ownerName?: string | null; orgName: string; number: string; label: string; amount: string; dueDate: string; lateDays: number; url: string }): EmailTemplate {
  const r = renderEmail({
    title: "Votre facture trame est à régler",
    illustration: "facture",
    eyebrow: p.lateDays ? `${p.lateDays} jour${p.lateDays > 1 ? "s" : ""} de retard` : "Rappel de paiement",
    preheader: `Facture ${p.number} de ${p.amount}, échue le ${p.dueDate}.`,
    intro: `${hello(p.ownerName)}<br><br>Sauf erreur de notre part, la facture ci-dessous de l'espace <b>${esc(p.orgName)}</b> reste à régler.`,
    details: [
      { label: "Facture", value: p.number },
      { label: "Objet", value: p.label },
      { label: "Montant", value: p.amount },
      { label: "Échue le", value: p.dueDate },
    ],
    cta: { label: "Régler ma facture", url: p.url },
    linkFallback: false,
    notice: { tone: "neutral", html: "Le paiement est déjà parti ? Merci de ne pas tenir compte de ce message. Une question : répondez simplement à cet e-mail." },
    reason: `Vous recevez cet e-mail en tant que contact de facturation de l'espace ${p.orgName} sur trame.`,
  });
  return { subject: `Rappel : facture ${p.number} (${p.amount})`, tag: "relance", ...r };
}

/** Relance automatique d'un impayé (1er ou 2e rappel). */
export function unpaidReminderEmail(p: { second: boolean; orgName: string; ref: string; subject: string; detail: string; url: string }): EmailTemplate {
  const title = p.second ? "Deuxième relance : facture impayée" : "Rappel : une facture reste à régler";
  const r = renderEmail({
    title,
    illustration: p.second ? "alerte" : "facture",
    eyebrow: p.second ? "Deuxième relance" : "Rappel de paiement",
    preheader: `${p.subject} · ${p.detail}`,
    intro: `Bonjour,<br><br>Sauf erreur de notre part, la facture <b>${esc(p.ref)}</b> de votre espace <b>${esc(p.orgName)}</b> reste impayée.`,
    details: [
      { label: "Facture", value: p.subject },
      { label: "Échéance", value: p.detail },
    ],
    cta: { label: "Régler la facture", url: p.url },
    linkFallback: false,
    notice: p.second
      ? { tone: "alert", title: "Sans règlement, l'accès pourra être suspendu", html: "Vos données restent conservées. Si le paiement est en cours, merci de ne pas tenir compte de ce message." }
      : { tone: "neutral", html: "Vous pouvez la régler en ligne depuis les paramètres de votre espace. Si le paiement est en cours, merci de ne pas tenir compte de ce message." },
    reason: `Vous recevez cet e-mail en tant que contact de facturation de l'espace ${p.orgName} sur trame.`,
  });
  return { subject: p.second ? `Deuxième relance : ${p.subject}` : `Rappel : ${p.subject}`, tag: p.second ? "relance-impaye-2" : "relance-impaye-1", ...r };
}

/** Suspension d'un espace pour impayés. */
export function suspensionEmail(p: { orgName: string; subject: string; url: string }): EmailTemplate {
  const r = renderEmail({
    title: `Votre espace ${esc(p.orgName)} est suspendu`,
    illustration: "alerte",
    eyebrow: "Accès suspendu",
    preheader: "Vos données sont conservées : l'accès sera rétabli dès réception du paiement.",
    intro: `Bonjour,<br><br>Faute de règlement (${esc(p.subject)}), l'accès à votre espace trame est suspendu.`,
    notice: { tone: "success", title: "Vos données sont conservées", html: "L'accès sera rétabli automatiquement dès réception du paiement." },
    cta: { label: "Régulariser", url: p.url },
    linkFallback: false,
    outro: "Une difficulté de paiement ? Répondez à cet e-mail : nous trouverons une solution ensemble.",
    reason: `Vous recevez cet e-mail en tant que contact de l'espace ${p.orgName} sur trame.`,
  });
  return { subject: `Votre espace ${p.orgName} est suspendu`, tag: "suspension-impaye", ...r };
}

/** Rappel avant la fin de l'essai. */
export function trialEndingEmail(p: { orgName: string; subject: string; detail: string; url: string }): EmailTemplate {
  const r = renderEmail({
    title: "Votre essai se termine bientôt",
    illustration: "echeance",
    eyebrow: p.subject,
    preheader: `L'essai de l'espace ${p.orgName} se termine ${p.detail.toLowerCase()}. Choisissez votre offre pour continuer sans interruption.`,
    intro: `Bonjour,<br><br>L'essai de l'espace <b>${esc(p.orgName)}</b> se termine ${esc(p.detail.toLowerCase())}. Pour continuer sans interruption, choisissez l'offre qui vous convient : vos données et vos réglages sont conservés.`,
    cta: { label: "Choisir une offre", url: p.url },
    linkFallback: false,
    outro: "Besoin d'un conseil pour choisir ? Répondez à cet e-mail, nous vous aidons volontiers.",
    reason: `Vous recevez cet e-mail en tant que contact de l'espace ${p.orgName} sur trame.`,
  });
  return { subject: `${p.subject} : choisissez votre offre`, tag: "rappel-fin-essai", ...r };
}

/** Fin de l'essai : l'espace passe en lecture seule. */
export function trialEndedEmail(p: { orgName: string; url: string }): EmailTemplate {
  const r = renderEmail({
    title: "Votre essai de trame est terminé",
    illustration: "echeance",
    eyebrow: "Lecture seule",
    preheader: `L'espace ${p.orgName} passe en lecture seule. Vos données sont conservées.`,
    intro: `Bonjour,<br><br>L'essai de l'espace <b>${esc(p.orgName)}</b> est arrivé à son terme : l'espace passe en lecture seule. Choisissez une offre pour continuer à travailler normalement.`,
    notice: { tone: "success", title: "Rien n'est perdu", html: "Vos formations, apprenants et documents sont conservés et restent consultables." },
    cta: { label: "Choisir une offre", url: p.url },
    linkFallback: false,
    reason: `Vous recevez cet e-mail en tant que contact de l'espace ${p.orgName} sur trame.`,
  });
  return { subject: "Votre essai de trame est terminé", tag: "fin-essai", ...r };
}

/** Réponse de l'équipe support à une demande. */
export function supportReplyEmail(p: { name: string; ticket: string; body: string; agentName: string; url: string }): EmailTemplate {
  const r = renderEmail({
    title: "Nous avons répondu à votre demande",
    illustration: "support",
    eyebrow: `Demande ${p.ticket}`,
    preheader: p.body.replace(/\s+/g, " ").slice(0, 120),
    intro: hello(p.name),
    blocks: [{ type: "quote", text: p.body, author: `${p.agentName} · Équipe support trame` }],
    cta: { label: "Ouvrir mon espace", url: p.url },
    linkFallback: false,
    outro: "Pour compléter votre demande, répondez depuis votre espace trame.",
    reason: "Vous recevez cet e-mail car vous avez ouvert une demande auprès du support trame.",
  });
  return { subject: `Réponse à votre demande ${p.ticket}`, tag: "support", ...r };
}
