# Scénarios de test — trame

Mot de passe de tous les comptes de démo : la valeur de `DEMO_PASSWORD` dans `.env.local` (absente du dépôt ; « trame-demo » si elle est vide).
> Sur la base Neon partagée, les comptes ci-dessous ont été renommés vers les adresses du
> propriétaire du projet (correspondance dans `CONSIGNES.local.md`, hors du dépôt) ; les adresses
> fictives restent celles d'une base fraîchement chargée (`pnpm db:seed`).

Site de démonstration en ligne : https://trame-web.vercel.app (public). La console
https://trame-admin.vercel.app reste réservée à votre compte Vercel.
Démarrage : `pnpm dev` (web sur http://localhost:3000, console sur http://localhost:3001).
Les codes reçus par e-mail par les comptes fictifs s'affichent sur http://localhost:3000/dev/mails.

> Astuce : utilisez une fenêtre de navigation privée par compte pour tester plusieurs rôles en même temps.

## 1. Comptes et ce que chacun doit voir

| Compte | Arrive sur | À vérifier |
|---|---|---|
| `direction@lekol.re` | `/app` | Tableau de bord, toutes les rubriques du menu, paramètres et abonnement |
| `pedagogie@lekol.re` | `/app` | Planning, émargement, évaluations, examens et PV |
| `entreprises@lekol.re` | `/app` | Entreprises, offres, contrats et OPCO |
| `scolarite@lekol.re` | `/app` | Recrutement, dossiers, pièces, Le Fil |
| `qualite@lekol.re` | `/app` | Qualiopi (32 indicateurs, preuves, suggestions Boost) |
| `handicap@lekol.re` | `/app` | Fiches apprenants, aménagements |
| `formateur@lekol.re` | `/portail/formateur` | Cours du jour, appel, QR tournant, saisie des notes |
| `apprenant@lekol.re` | `/portail/apprenant` | Planning, assiduité, notes, documents, livret, Boost |
| `tuteur@lekol.re` | `/portail/entreprise` | Apprenti, absences, livret, évaluations, contrats |
| `candidat@lekol.re` | `/portail/candidat` | Dossier, pièces à fournir, offres, messages |
| `direction@kour.re` | `/app` | Organisme de formation continue (autre espace, aucune donnée de Lékol) |
| `formateur2@kour.re` | `/portail/formateur` | Formateur d'un OF |
| `direction@oisante.re` | `/app` | Espace « Réseau » à base dédiée |
| `multi@demo.trame.re` | `/espaces` | Choix entre Lékol Pro (qualité) et Kour Formation (direction) |
| `equipe@batisud.re`, `direction@batisud.re` | `/app` | Bandeau rouge « impayé » et bouton « Régulariser » |
| `equipe@tipas.re`, `direction@tipas.re` | `/app` | Bandeau « Période d'essai : il vous reste 5 jours » |
| `equipe@fanal.re`, `direction@fanal.re` | `/espace-suspendu` | Accès bloqué, message clair |
| `sans-espace@demo.trame.re` | `/espaces` | État vide « aucun espace » |
| `admin@trame.re` | console `/` | Super Admin : tout est modifiable |
| `support@trame.re` | console `/` | Lecture seule, sauf tickets et usurpation |

Console : le double facteur est obligatoire. À la première connexion, scannez le QR code avec une
application d'authentification (ou cliquez sur « Plus tard », disponible seulement en développement).

## 2. Parcours de bout en bout conseillés

1. **Du catalogue au diplôme**
   1. Sans être connecté : ouvrez http://localhost:3000/c/lekol-pro, choisissez une formation, puis pré-inscrivez-vous avec une adresse `…@demo.trame.re`.
   2. Lisez le code sur `/dev/mails`, puis connectez-vous : vous arrivez sur le portail candidat.
   3. En `scolarite@lekol.re` : la candidature apparaît dans Recrutement. Faites-la avancer sur Le Fil jusqu'à l'admission, puis rattachez une entreprise et créez le contrat.
2. **Une journée de cours**
   1. En `formateur@lekol.re` : faites l'appel du cours du jour, puis affichez le QR tournant.
   2. En `apprenant@lekol.re` : l'assiduité est mise à jour.
   3. En `tuteur@lekol.re` : les absences sont à confirmer.
3. **Examen** : en `pedagogie@lekol.re`, ouvrez une session d'examen, saisissez les résultats, signez le PV, puis publiez. L'apprenant reçoit une notification et télécharge son relevé officiel depuis « Notes ».
4. **Qualiopi** : en `qualite@lekol.re`, ouvrez un indicateur, ajoutez une preuve et demandez des suggestions à Boost.
5. **Essai et abonnement**
   1. Sur `/essai`, créez un centre : vous arrivez dans `/app` avec 14 jours d'essai.
   2. Dans `/abonnement`, le paiement Stripe est en mode test : utilisez la carte `4242 4242 4242 4242`, une date future et n'importe quel cryptogramme.
6. **Console**
   1. Créez un espace dans `/espaces/nouveau`, suspendez-le, puis réactivez-le.
   2. Usurpez un utilisateur pour ouvrir l'app web à sa place.
   3. Générez des licences.
7. **Isolation** : connecté en `direction@kour.re`, recopiez l'adresse d'une fiche apprenant de Lékol Pro (`/app/apprenants/<id>`). La page doit répondre « introuvable ».
8. **Connexion**
   1. Testez le code par e-mail, le lien magique, puis « mot de passe oublié ».
   2. Testez Google avec votre compte Gmail, ajouté comme utilisateur test (voir `CONSIGNES.local.md`).

## 3. Applications mobile et bureau

- **Mobile** : `pnpm dev:mobile`, puis scannez le QR avec Expo Go. Le téléphone doit être sur le même réseau que le PC. Les comptes sont les mêmes que sur le web.
- **Mises à jour mobiles automatiques** (détails dans `apps/mobile/README.md`) :
  - **Dans Expo Go** : Profil › Préférences › « Mises à jour » affiche « Mises à jour gérées par
    Expo Go », sans bouton. Aucun bandeau n'apparaît. C'est normal : Expo Go recharge le code lui-même.
  - **Prérequis pour le reste** : une installation d'un build autonome.
    - Android : APK produit par `npx expo run:android --variant release`, avec
      `EXPO_PUBLIC_API_URL=https://trame-web.vercel.app`.
    - iOS : demande un compte Apple Developer.
  - **Publication** : modifiez un texte visible de l'app sur `main`, ou lancez à la main « Mises à jour
    mobiles » dans l'onglet « Actions ». Une release `mobile-0.1.0-<n>` doit apparaître dans
    « Releases », avec `maj.json`, `metadata.json`, un `.bundle` par plateforme et les assets.
  - **Réception** :
    - Rouvrez l'app, ou ramenez-la au premier plan. Après le téléchargement, le bandeau en verre
      « Mise à jour prête » apparaît avec un retour haptique.
    - « Redémarrer » : l'app redémarre et le nouveau texte est visible.
    - « Plus tard » : le bandeau disparaît. Le nouveau texte apparaît au prochain lancement à froid
      (fermez l'app depuis le sélecteur d'apps, puis rouvrez-la).
  - **Profil › Mises à jour** :
    - la ligne affiche « Version 0.1.0 · mise à jour du <date> · <8 caractères> » ;
    - « Rechercher » sans nouveauté : toast « trame est à jour » ;
    - « Rechercher » hors ligne : toast « Recherche impossible ».
  - **Réduire les animations** (réglage d'accessibilité du téléphone) : le bandeau apparaît en simple
    fondu, sans glissement.
  - **Garde-fou** :
    - Dans Vercel, réglez `MOBILE_VERSION_MINIMALE=9.0.0`, puis rouvrez l'app. L'écran « Une nouvelle
      version de l'application est nécessaire » bloque l'app, et « Télécharger la nouvelle version »
      ouvre la page de téléchargement.
    - Remettez ensuite `0.0.0`, puis touchez « Réessayer » : l'app se débloque.
    - En mode avion, l'app ne doit jamais être bloquée.
  - **Serveur seul** : `curl -i -H "expo-protocol-version: 1" -H "expo-platform: android" -H "expo-runtime-version: 0.1.0" https://trame-web.vercel.app/api/mobile/maj/manifeste`
    - Avec une release publiée : 200 `multipart/mixed`.
    - Sans release : 204.
- **Bureau** : `pnpm dev:desktop`. Le back-office web s'ouvre dans une fenêtre native.
- **Installateurs de bureau (Mac et Windows)** : page « Releases » du dépôt GitHub
  (`https://github.com/djeb-adrezio/trame/releases/latest`), téléchargement **sans compte GitHub**.
  Ils restent aussi dans l'onglet « Actions » › « Application de bureau » › dernière exécution réussie
  › rubrique « Artifacts » (`trame-bureau-macos`, `trame-bureau-windows`).
  - Sur Windows : `trame_<version>_x64-setup.exe` (installation pour l'utilisateur, sans droits
    administrateur). Le `.msi` sert aux déploiements par un administrateur.
  - Sur Mac : ouvrez le `.dmg`, glissez trame dans Applications, puis clic droit › Ouvrir (version non
    signée par Apple). Sur macOS 15 : Réglages Système › Confidentialité et sécurité › « Ouvrir quand même ».
  - Premier lancement : l'adresse du serveur est déjà remplie (`https://trame-web.vercel.app`) et le
    nom du poste est celui de l'ordinateur. Connectez-vous avec un compte d'équipe : la licence de
    l'espace est prise automatiquement et le back-office s'ouvre déjà connecté.
    - Compte à deux espaces : l'écran demande lequel choisir.
    - Compte apprenant, tuteur ou candidat : refusé (pas d'accès au bureau).
    - Espace sans licence de bureau : l'écran propose de saisir une clé.
  - Clés de licence de démo (lien « J'ai une clé de licence ») : `npx tsx scripts/demo-licences.ts`
    dans `apps/desktop` (une clé `active` rattache le poste à Lékol Pro).
  - Bouton globe de la barre de titre : ouvre le catalogue public du centre.
- **Mises à jour du bureau** (une release est publiée à chaque compilation réussie sur `main` ; les
  secrets `TAURI_SIGNING_PRIVATE_KEY` et `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` doivent être configurés) :
  1. Installez une version, puis poussez une modification de l'app de bureau sur `main` et attendez la
     fin du workflow (nouvelle release « Latest », par exemple `bureau-v0.1.43`).
  2. Relancez trame : au bout d'environ 8 secondes, le bandeau « La version 0.1.43 est disponible »
     apparaît sous la barre de titre, avec une notification native. « Notes de version » déplie la
     liste des changements.
  3. « Plus tard » : le bandeau disparaît. Menu de l'icône › « Rechercher des mises à jour… » : il
     revient.
  4. Saisissez un émargement hors ligne sans le synchroniser, puis « Installer et redémarrer » :
     l'installation est suspendue et le bandeau propose « Synchroniser puis installer ».
  5. Synchronisez, puis « Installer et redémarrer » : barre de progression, installation (Windows : petite
     fenêtre de progression, sans demande de droits administrateur avec le `setup.exe`), puis trame
     redémarre. Paramètres › « Mises à jour » affiche la nouvelle version.
  6. Paramètres › cochez « Installer automatiquement les mises à jour », publiez une nouvelle version,
     attendez la notification « trame … est prête », puis Quitter (menu de l'icône) : la mise à jour
     s'installe à la fermeture ; au lancement suivant, la nouvelle version est là.
  7. Coupez le Wi-Fi, puis « Rechercher des mises à jour » : message « Impossible de joindre le serveur
     des mises à jour… », sans plantage.
  - Aperçu sans Tauri : `pnpm --filter desktop vite`, puis `http://localhost:1420/?ecran=web&maj=1`
    (aussi `maj=auto`, `maj=hors-ligne`, `maj=aucune`, `maj=signature`, et `ecran=parametres`).

## 4. Vérifié automatiquement avant livraison

- Types : `tsc --noEmit` sans erreur pour le web, la console, le mobile et le bureau ; `next build` réussi pour le web et la console.
- Chaque page du back-office (y compris les fiches détaillées) répond correctement pour les 6 rôles d'équipe de Lékol Pro et pour `direction@kour.re`.
- Chaque page des 4 portails répond correctement pour son rôle.
- Redirections vérifiées pour chaque rôle : un apprenant qui ouvre `/app` est renvoyé vers son portail, un espace suspendu vers `/espace-suspendu`, un compte sans espace vers `/espaces`.

## 5. Limites connues

- Microsoft : la connexion n'est pas configurée, car elle demande un annuaire Azure ou Microsoft 365 développeur.
- Paiement Stripe : la création ou la mise à niveau de l'espace après un paiement réel en mode test n'a pas été exécutée pendant la nuit.
- Mobile :
  - les notifications push demandent un projet EAS ;
  - le Face ID et la connexion Google ou Microsoft ne sont pas branchés ;
  - les justificatifs se prennent en photo uniquement ;
  - les mises à jour automatiques n'ont pas encore été essayées sur un téléphone avec un build
    autonome (aucun build n'existe encore). Le serveur de mises à jour a été vérifié avec une
    release simulée.
- Les automatisations et les campagnes planifiées de la console n'ont pas encore de tâche planifiée (cron) qui les exécute.
- Row Level Security : l'isolation entre espaces est faite dans le code (chaque requête filtre par espace), pas encore par des politiques Postgres.
