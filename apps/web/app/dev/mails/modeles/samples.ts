/**
 * Données d'exemple de la galerie des modèles d'e-mails (/dev/mails/modeles).
 * Chaque entrée appelle le vrai modèle de packages/auth/src/email-templates.ts.
 */
import { templates, type EmailTemplate, type MailBrand } from "@trame/auth/email";

export type Sample = { key: string; group: string; label: string; build: (brand: MailBrand, base: string) => EmailTemplate };

const CONVOCATION = `Madame, Monsieur,

Vous êtes convoqué(e) à l'épreuve écrite du BTS Management Commercial Opérationnel.

Merci de vous présenter muni(e) de cette convocation et d'une pièce d'identité en cours de validité. Les téléphones portables doivent être éteints pendant toute la durée de l'épreuve.`;

const CONTRAT = `Entre CFA Lékòl Formation et Mme Maëlle Payet, il est convenu ce qui suit.

Article 1 : la présente convention a pour objet la formation « Titre professionnel Négociateur technico-commercial », du 6 janvier au 19 décembre 2027, soit 455 heures en centre.

Article 2 : la formation se déroule au 12 rue de Paris, 97400 Saint-Denis.`;

export const SAMPLES: Sample[] = [
  /* Authentification */
  { key: "otp-connexion", group: "Connexion et sécurité", label: "Code de connexion", build: () => templates.otpEmail({ otp: "482915", type: "sign-in" }) },
  { key: "otp-verification", group: "Connexion et sécurité", label: "Code de vérification", build: () => templates.otpEmail({ otp: "730164", type: "email-verification" }) },
  { key: "otp-mot-de-passe", group: "Connexion et sécurité", label: "Code de réinitialisation", build: () => templates.otpEmail({ otp: "195732", type: "forget-password" }) },
  { key: "lien-magique", group: "Connexion et sécurité", label: "Lien magique", build: (_, b) => templates.magicLinkEmail({ url: `${b}/api/auth/magic-link/verify?token=exemple` }) },
  { key: "verification", group: "Connexion et sécurité", label: "Vérification de l'adresse", build: (_, b) => templates.verifyEmail({ url: `${b}/api/auth/verify-email?token=exemple` }) },
  { key: "mot-de-passe", group: "Connexion et sécurité", label: "Mot de passe oublié", build: (_, b) => templates.resetPasswordEmail({ url: `${b}/reinitialiser?token=exemple` }) },
  { key: "invitation", group: "Connexion et sécurité", label: "Invitation dans un espace", build: (brand, b) => templates.invitationEmail({ orgName: brand.name, inviter: "Nadia Hoarau", url: `${b}/invitation/exemple`, role: "pedagogie", brand }) },

  /* Ouverture d'espace */
  { key: "essai", group: "Ouverture d'espace", label: "Bienvenue (essai gratuit)", build: (_, b) => templates.trialWelcomeEmail({ name: "Jean-Marc Grondin", centre: "Kour Formation", endDate: "18 décembre 2026", url: `${b}/connexion` }) },
  { key: "bureau", group: "Ouverture d'espace", label: "Bienvenue (application de bureau)", build: (_, b) => templates.desktopWelcomeEmail({ name: "Sandrine Rivière", orgName: "Oisante Formation", url: `${b}/connexion` }) },

  /* Candidats et apprenants */
  { key: "preinscription-web", group: "Candidats et apprenants", label: "Pré-inscription reçue (catalogue)", build: (brand, b) => templates.preRegistrationEmail({ brand, firstName: "Maëlle", formation: "BTS Management Commercial Opérationnel", orgName: brand.name, dossier: "CAND-2026-4F8A21", funding: "Contrat d'apprentissage", url: `${b}/connexion?retour=/portail/candidat` }) },
  { key: "preinscription-mobile", group: "Candidats et apprenants", label: "Pré-inscription reçue (application)", build: (brand) => templates.preRegistrationEmail({ brand, firstName: "Kévin", formation: "CAP Cuisine", orgName: brand.name }) },
  { key: "relance-pieces", group: "Candidats et apprenants", label: "Candidature : pièces à fournir", build: (brand, b) => templates.missingDocumentsEmail({ brand, subject: "Votre candidature BTS MCO : pièces à fournir", body: "Bonjour Maëlle,\n\nMerci pour votre candidature. Pour que nous puissions l'étudier, il nous manque encore quelques pièces.\n\nVous pouvez les déposer en quelques minutes depuis votre espace candidat.", url: `${b}/portail/candidat`, orgName: brand.name, senderName: "Nadia Hoarau", missing: ["Pièce d'identité", "Dernier diplôme ou relevé de notes"] }) },
  { key: "message-fil", group: "Candidats et apprenants", label: "Message de l'équipe", build: (brand) => templates.teamMessageEmail({ brand, kind: "fil", subject: "Rendez-vous de suivi en entreprise", body: "Bonjour,\n\nJe vous propose un point de suivi le mardi 15 décembre à 10 h, dans les locaux de l'entreprise.\n\nDites-moi si ce créneau vous convient.", senderName: "Nadia Hoarau", orgName: brand.name }) },
  { key: "message-apprenant", group: "Candidats et apprenants", label: "Message à un apprenant", build: (brand) => templates.teamMessageEmail({ brand, kind: "apprenant", subject: `Message de ${brand.name}`, body: "Votre livret d'apprentissage est à compléter avant vendredi.\n\nPensez à le faire signer par votre tuteur.", recipientName: "Maëlle", senderName: "Nadia Hoarau", orgName: brand.name }) },
  { key: "campagne", group: "Candidats et apprenants", label: "Campagne d'information", build: (brand) => templates.teamMessageEmail({ brand, kind: "campagne", subject: "Portes ouvertes le samedi 23 janvier", body: "Bonjour,\n\nNotre centre ouvre ses portes le samedi 23 janvier, de 9 h à 16 h.\n\nAu programme : visite des ateliers, rencontre avec les formateurs et les entreprises partenaires.", senderName: "Nadia Hoarau", orgName: brand.name }) },
  { key: "document-signer", group: "Candidats et apprenants", label: "Document à signer", build: (brand, b) => templates.documentEmail({ brand, kind: "convention", kindLabel: "Convention de formation", title: "Convention de formation", content: CONTRAT, orgName: brand.name, toSign: true, url: `${b}/portail/apprenant/documents` }) },
  { key: "document", group: "Candidats et apprenants", label: "Document transmis", build: (brand, b) => templates.documentEmail({ brand, kind: "attestation", kindLabel: "Attestation", title: "Attestation d'entrée en formation", content: "Nous attestons que Mme Maëlle Payet suit la formation BTS MCO depuis le 6 septembre 2026.", orgName: brand.name, toSign: false, url: `${b}/portail/apprenant/documents` }) },
  { key: "convocation", group: "Candidats et apprenants", label: "Convocation à l'examen", build: (brand, b) => templates.examConvocationEmail({ brand, examTitle: "Jury de certification : BTS MCO, épreuve E4", date: "jeudi 21 janvier 2027", time: "8 h 30", place: "Salle Bourbon, 12 rue de Paris, Saint-Denis", content: CONVOCATION, orgName: brand.name, url: `${b}/portail/apprenant/documents` }) },
  { key: "resultats-admis", group: "Candidats et apprenants", label: "Résultats : admis", build: (brand, b) => templates.examResultsEmail({ brand, firstName: "Maëlle", formation: "BTS Management Commercial Opérationnel", juryDate: "4 décembre 2026", decision: "Admis", admitted: true, mention: "Bien", orgName: brand.name, url: `${b}/portail/apprenant/notes` }) },
  { key: "resultats", group: "Candidats et apprenants", label: "Résultats : non admis", build: (brand, b) => templates.examResultsEmail({ brand, firstName: "Kévin", formation: "CAP Cuisine", juryDate: "4 décembre 2026", decision: "Ajourné", admitted: false, orgName: brand.name, url: `${b}/portail/apprenant/notes` }) },

  /* Employeurs et payeurs */
  { key: "absence-employeur", group: "Employeurs et payeurs", label: "Absences : information de l'employeur", build: (brand) => templates.employerAbsenceEmail({ brand, subject: "Absences de Kévin Técher en formation", body: "Madame, Monsieur,\n\nNous vous informons que Kévin Técher, apprenti dans votre entreprise, a été absent lors des séances du 2 et du 3 décembre.\n\nMerci de nous transmettre un justificatif ou de nous contacter si besoin.", senderName: "Nadia Hoarau", orgName: brand.name, learnerName: "Kévin Técher", absences: 2 }) },
  { key: "relance-facture", group: "Employeurs et payeurs", label: "Relance d'une facture", build: (brand) => templates.invoiceReminderEmail({ brand, number: "F-2026-0142", amount: "1 250,00 €", label: "Frais de formation, 1er trimestre", who: "Maëlle Payet", dueDate: "30 novembre 2026", overdue: true, senderName: "Nadia Hoarau", orgName: brand.name }) },

  /* Console trame → espaces */
  { key: "facture-trame", group: "Console trame", label: "Facture d'abonnement à régler", build: (_, b) => templates.platformInvoiceEmail({ ownerName: "Jean-Marc Grondin", orgName: "Kour Formation", number: "TR-2026-0087", label: "Abonnement Pro, novembre 2026", amount: "189,00 €", dueDate: "15 novembre 2026", lateDays: 19, url: `${b}/app` }) },
  { key: "impaye-1", group: "Console trame", label: "Impayé : premier rappel", build: (_, b) => templates.unpaidReminderEmail({ second: false, orgName: "Kour Formation", ref: "TR-2026-0087", subject: "Facture TR-2026-0087 · 189 €", detail: "Échéance 15/11/2026 · J+8", url: `${b}/app/parametres` }) },
  { key: "impaye-2", group: "Console trame", label: "Impayé : deuxième relance", build: (_, b) => templates.unpaidReminderEmail({ second: true, orgName: "Kour Formation", ref: "TR-2026-0087", subject: "Facture TR-2026-0087 · 189 €", detail: "Échéance 15/11/2026 · J+21", url: `${b}/app/parametres` }) },
  { key: "suspension", group: "Console trame", label: "Espace suspendu", build: (_, b) => templates.suspensionEmail({ orgName: "Kour Formation", subject: "2 factures en retard · 378 €", url: `${b}/app/parametres` }) },
  { key: "fin-essai-bientot", group: "Console trame", label: "Essai : fin proche", build: (_, b) => templates.trialEndingEmail({ orgName: "Kour Formation", subject: "Fin d'essai dans 3 jours", detail: "Le 18/12/2026", url: `${b}/app/parametres` }) },
  { key: "fin-essai", group: "Console trame", label: "Essai terminé", build: (_, b) => templates.trialEndedEmail({ orgName: "Kour Formation", url: `${b}/app/parametres` }) },
  { key: "support", group: "Console trame", label: "Réponse du support", build: (_, b) => templates.supportReplyEmail({ name: "Jean-Marc Grondin", ticket: "#128 · Import des apprenants", body: "Bonjour Jean-Marc,\n\nL'import est corrigé : les 42 apprenants de votre fichier sont bien dans votre espace.\n\nN'hésitez pas à revenir vers nous si besoin.", agentName: "Laura Fontaine", url: `${b}/app` }) },
];
