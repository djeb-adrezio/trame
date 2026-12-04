# trame — application de bureau (Windows et macOS)

Application de bureau de trame construite avec **Tauri 2** : le back-office complet (`/app`) dans
une fenêtre native, avec activation de licence par poste, émargement hors ligne (saison cyclonique),
menu de la zone de notification, notifications natives, raccourcis clavier et **mises à jour
automatiques signées** (plus rien à télécharger ni à réinstaller à la main).

## Architecture

```
apps/desktop
├── index.html, vite.config.ts, tsconfig.json   coquille locale (Vite + React 19 + Tailwind v4 + @trame/ui)
├── src/                                         barre de titre, activation, hors ligne, paramètres, blocage
├── scripts/                                     outils (icône, clés de licence de démo, latest.json des releases)
└── src-tauri/                                   processus natif (Rust)
    ├── tauri.conf.json                          fenêtre, CSP, mises à jour, empaquetage MSI / NSIS (Windows)
    ├── tauri.macos.conf.json                    fenêtre et empaquetage .app / .dmg (macOS)
    ├── capabilities/shell.json                  droits IPC (coquille uniquement)
    └── src/
        ├── lib.rs        démarrage, plugins, événements de fenêtre
        ├── shell.rs      fenêtre à deux webviews, navigation, raccourcis du back-office
        ├── state.rs      état et persistance (plugin store → trame.json)
        ├── api.rs        appels HTTP au serveur (reqwest)
        ├── tasks.rs      connectivité, licence, pack hors ligne, synchronisation, notifications
        ├── tray.rs       zone de notification
        ├── device.rs     identifiant d'appareil, nom du poste, système
        ├── updates.rs    mises à jour (recherche, téléchargement, signature, installation)
        └── commands.rs   commandes appelées par la coquille
```

### Une fenêtre, deux webviews (choix retenu)

La fenêtre `main` est **sans décorations natives** et contient deux webviews (API multi-webview
de Tauri 2, fonctionnalité `unstable` de la crate `tauri`) :

| Webview | Contenu | Accès IPC |
|---|---|---|
| `shell` | coquille locale (`index.html`) | uniquement les commandes listées dans `capabilities/shell.json` |
| `web` | back-office distant (`https://app.trame.re/app`) | **aucun** |

- **Mode « barre »** : la coquille fait 44 px de haut (barre de titre de la maquette
  `maquettes/desktop/project/TitleBar.dc.html`) et le back-office occupe le reste.
- **Mode « plein cadre »** : la coquille occupe toute la fenêtre (premier lancement, émargement
  hors ligne, paramètres du poste, écran bloquant) ; le back-office reste chargé, masqué.

Pourquoi pas une webview unique qui navigue vers le serveur avec une barre de titre injectée ?
- il faudrait ouvrir l'IPC Tauri au contenu distant (`remote.urls`) : une faille XSS du site
  donnerait alors accès aux commandes natives ;
- la barre injectée dépendrait du CSS du back-office (`100vh`, en-têtes collants…) écrit par d'autres
  équipes et casserait à chaque évolution ;
- la page hors ligne doit fonctionner sans réseau : elle doit être locale de toute façon.

Pourquoi pas une `<iframe>` dans la coquille ? Les cookies de session seraient tiers
(`tauri.localhost` ≠ serveur) et la connexion ne fonctionnerait pas.

Les raccourcis tapés dans le back-office remontent sans pont JavaScript : un script injecté
(limité à l'origine du serveur) appelle `window.open("https://trame.action/<action>")`, que
`on_new_window` intercepte et refuse. La page reçoit aussi l'attribut
`<html data-trame-desktop="1">` (utilisable par le web pour adapter son en-tête).

Le pack hors ligne et la session (nom, notifications) sont lus côté Rust avec les **cookies de
la webview du back-office** (`cookies_for_url`) : pas de second identifiant à saisir.

### Licence

1. Au premier lancement, l'adresse du serveur est déjà remplie : `http://localhost:3000` en
   développement, `https://trame-web.vercel.app` en production, ou `TRAME_DEFAULT_SERVER_URL` à la
   compilation. Elle reste modifiable (« Modifier »). Le nom du poste est celui du système.
2. **Connexion par compte (cas normal)** : e-mail + mot de passe du back-office →
   `POST /api/desktop/login`. Le serveur vérifie le compte, propose de choisir l'espace s'il y en a
   plusieurs (les comptes apprenant, tuteur et candidat n'ont pas accès au bureau), puis **prend la
   licence rattachée à l'espace** (poste déjà activé, sinon licence avec des postes libres) et
   active le poste. Il renvoie un lien de passage à usage unique (120 s,
   `/api/desktop/session?code=…`) qui ouvre la session dans le back-office : pas de seconde connexion.
   Sans licence pour l'espace, ou avec le double facteur, l'écran passe à la saisie d'une clé.
3. **Avec une clé** (« J'ai une clé de licence ») : `POST /api/desktop/activate` avec la clé
   `TRM-XXXX-XXXX-XXXX` (identifiant d'appareil stable = SHA-256 du MachineGuid Windows ou de
   l'IOPlatformUUID du Mac, nom du poste, système, version). Si la clé ouvre un nouvel espace
   (`autoCreateTenant`), l'écran demande le nom du centre et le responsable ; l'espace est créé avec
   les quotas et modules du plan.
4. Le serveur renvoie un **jeton de poste** signé (HMAC-SHA256). Il reste dans le processus Rust
   (jamais transmis à la coquille).
5. `POST /api/desktop/heartbeat` toutes les 30 minutes et au retour du réseau. Poste révoqué,
   licence suspendue ou expirée → écran bloquant (nouvelle clé possible). Sans vérification
   réussie pendant 30 jours → blocage jusqu'à reconnexion.

### Émargement hors ligne

- Quand un membre de l'équipe ou un formateur est connecté au back-office, l'application prépare
  le **pack hors ligne** (`GET /api/desktop/offline-pack?jours=3` : cours du jour et des deux jours
  suivants, listes d'apprenants, émargements déjà faits ; un formateur ne reçoit que ses cours).
- Sans réseau, l'écran **Émargement hors ligne** (Ctrl+Maj+E, menu de la zone de notification, ou
  automatiquement au démarrage) permet de faire l'appel. Chaque saisie est enregistrée sur le poste
  (`trame.json`) avec un identifiant unique.
- Au retour du réseau, `POST /api/desktop/sync` envoie le lot (rejouable sans doublon ;
  `attendance.syncedFromOffline = true` ; une signature faite par l'apprenant n'est jamais écrasée).
  Une notification native annonce le résultat.

### Raccourcis

| Windows | macOS | Action |
|---|---|---|
| Ctrl K | ⌘ K | Rechercher dans le back-office |
| Ctrl Maj E | ⌘ ⇧ E | Émargement hors ligne |
| Ctrl Maj S | ⌘ ⇧ S | Synchroniser maintenant |
| Ctrl Maj D | ⌘ ⇧ D | Tableau de bord |
| Ctrl , | ⌘ , | Paramètres du poste |
| F5 / Ctrl R | ⌘ R | Recharger la page |
| Alt ← / Alt → | ⌘ [ / ⌘ ] | Page précédente / suivante |
| Ctrl + / Ctrl − / Ctrl 0 | ⌘ + / ⌘ − / ⌘ 0 | Zoom du back-office |
| F11 | ⌃ ⌘ F | Plein écran |

Le **catalogue public** du centre (`/c/<espace>`) s'ouvre dans la même fenêtre depuis le bouton globe
de la barre de titre ou l'entrée « Catalogue public » du menu de l'icône.

Fermer la fenêtre la **réduit dans la zone de notification** (Windows) ou **la barre des menus**
(macOS) : la synchronisation continue. « Quitter trame » se trouve dans le menu de l'icône
(et ⌘ Q sur Mac). Sur Mac, un clic sur l'icône du Dock rouvre la fenêtre.

### Différences macOS

- Barre native transparente (`titleBarStyle: Overlay`) : les trois boutons ronds du système restent
  en haut à gauche et la barre trame leur laisse la place ; les boutons de fenêtre dessinés pour
  Windows sont masqués.
- WKWebView n'a pas les raccourcis de navigateur de WebView2 : ⌘ R, ⌘ [ et ⌘ ] sont gérés par le
  script injecté dans le back-office.
- Le menu de l'application (Édition : copier, coller…) est le menu par défaut de Tauri.

### Mises à jour automatiques

Plugin officiel `tauri-plugin-updater` (v2), piloté côté Rust (`src-tauri/src/updates.rs`) ; la
coquille affiche l'état et relaie les choix (`src/lib/useUpdater.ts`, `src/components/UpdateBanner.tsx`).
`tauri-plugin-process` est enregistré pour la relance ; la relance après installation passe par
`AppHandle::restart` côté Rust.

**Où l'application cherche** : `https://github.com/djeb-adrezio/trame/releases/latest/download/latest.json`
(`plugins.updater.endpoints` de `tauri.conf.json`). Le dépôt est public : aucun jeton, aucun compte.

**Quand** :
- 8 secondes après le démarrage, puis toutes les 6 heures (contrôle toutes les 10 minutes, donc dès le
  réveil après une mise en veille) ;
- au retour du réseau, si la dernière recherche a échoué ou date de plus d'une heure ;
- à la demande : Paramètres › « Mises à jour » › « Rechercher des mises à jour », ou menu de l'icône
  › « Rechercher des mises à jour… » (résultat en notification si la fenêtre est masquée).

**Ce que voit l'utilisateur** :
- un bandeau en verre « La version X est disponible » avec « Installer et redémarrer », « Plus tard »
  et les notes de version. Back-office affiché : le bandeau s'insère sous la barre de titre (la
  coquille s'agrandit, le back-office descend : commande `set_banner`). Écrans plein cadre : carte
  flottante en haut de l'écran ;
- une notification native, une fois par version ;
- « Installer et redémarrer » : téléchargement avec barre de progression, vérification de la
  signature, installation puis relance (Windows : l'installateur s'affiche en mode passif, une simple
  barre de progression, puis relance trame ; macOS : le paquet `.app` est remplacé, puis trame redémarre) ;
- **émargements hors ligne non synchronisés** : l'installation est suspendue et le bandeau propose
  « Synchroniser puis installer » (ou « Installer quand même » : les saisies restent enregistrées dans
  `trame.json` et partiront après le redémarrage) ;
- « Plus tard » masque le bandeau jusqu'au prochain démarrage ou à la prochaine recherche manuelle.

**Installation automatique** (Paramètres › « Installer automatiquement les mises à jour », désactivée
par défaut, enregistrée dans `trame.json`) : la mise à jour est téléchargée en arrière-plan, puis
installée **à la fermeture de trame** (« Quitter », ⌘ Q), sans relance. Si l'ordinateur s'éteint avant,
l'archive vérifiée est gardée dans le cache de l'application (`mises-a-jour/`) et installée **au
prochain démarrage**, avant l'ouverture de la fenêtre (deux essais au plus). Jamais d'installation
automatique tant que des émargements attendent d'être synchronisés.

**Erreurs** (message clair, jamais de plantage) : hors ligne, aucune release publiée, pas
d'installateur pour ce système, signature invalide (l'archive est refusée, rien n'est installé),
téléchargement interrompu, manifeste illisible. La dernière erreur s'affiche dans les paramètres.

**Signature** : chaque archive est signée avec une clé minisign. La clé publique est dans
`plugins.updater.pubkey` ; `requireSignedVersion: true` exige en plus que la signature porte la
version annoncée (empêche de faire réinstaller une ancienne version authentique).
- Clé privée : `C:\Users\djeba\.tauri\trame-updater.key` (hors du dépôt, protégée par mot de passe).
  `.env.local` (racine du monorepo) contient `TAURI_SIGNING_PRIVATE_KEY_PATH` et
  `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. **Perdre cette clé empêche de publier des mises à jour pour
  les postes installés** : la sauvegarder (gestionnaire de mots de passe) avec son mot de passe.
- Secrets GitHub (Settings › Secrets and variables › Actions) : `TAURI_SIGNING_PRIVATE_KEY` (contenu
  complet du fichier `trame-updater.key`) et `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`. Sans eux, la CI
  compile toujours les installateurs mais ne publie pas de release (avertissement dans l'exécution).
- Changer de clé : `pnpm tauri signer generate -w <fichier>`, remplacer `pubkey` et les secrets. Les
  postes déjà installés n'acceptent que l'ancienne clé : publier d'abord une version signée avec
  l'ancienne clé qui embarque la nouvelle clé publique.

**Windows** : `plugins.updater.windows.installMode = "passive"`. L'installateur `setup.exe` installe
trame **pour l'utilisateur** (`nsis.installMode = "currentUser"`) : ni l'installation ni les mises à
jour ne demandent de droits administrateur. Le `.msi` (déploiement par un administrateur, pour tous
les utilisateurs) se met à jour avec le `.msi` : la fenêtre d'élévation de Windows s'affiche alors.

**Développement** : `pnpm --filter desktop dev` cherche les mises à jour (pour tester le bandeau) mais
n'installe rien (l'exécutable de développement n'est pas installé) ; `TRAME_UPDATER_DEV=1` lève ce
verrou. Aperçu navigateur : `?maj=1` (version disponible), `?maj=auto` (installation automatique,
prête), `?maj=hors-ligne`, `?maj=aucune`, `?maj=signature`, à combiner avec `ecran=` (ex.
`http://localhost:1420/?ecran=web&maj=1`).

## Prérequis (Windows 10/11)

- Node 22+ et pnpm 10 (installation du monorepo : `pnpm install` à la racine).
- Rust stable (`rustup`, cible `x86_64-pc-windows-msvc`).
- **Microsoft C++ Build Tools** (charge de travail « Développement Desktop en C++ » : MSVC + SDK Windows).
- **WebView2** : déjà présent sur Windows 11 ; l'installateur l'installe si besoin.
- Pour le MSI : WiX Toolset v3 est téléchargé automatiquement par la CLI Tauri au premier build.

## Lancer en développement

```bash
# 1. le serveur web (port 3000) doit tourner
pnpm --filter web dev

# 2. l'application de bureau (Vite sur le port 1420 + fenêtre Tauri)
pnpm --filter desktop dev
```

Aperçu de la coquille dans un navigateur, sans Tauri (processus Rust simulé, développement uniquement) :
`pnpm --filter desktop vite` puis `http://localhost:1420/?ecran=hors-ligne` (ou `activation`,
`parametres`, `blocage`, `web`). Ajouter `&maj=1` pour simuler une mise à jour disponible.

Clés de licence de démo (base locale ou Neon du monorepo) :

```bash
cd apps/desktop
npx tsx scripts/demo-licences.ts           # tableau lisible
npx tsx scripts/demo-licences.ts --json    # pour les scripts
```

Les clés `non_activee` créent un espace à l'activation ; les clés `active` rattachent le poste à un
espace existant (ex. Lékol Pro) ; une clé `revoquee` doit être refusée. Ensuite, connectez-vous au
back-office avec un compte de démo (`formateur@lekol.re` a des cours aujourd'hui ; mot de passe : `DEMO_PASSWORD` de `.env.local`).

Données locales du poste : `%APPDATA%\re.trame.desktop\trame.json` (supprimer ce fichier remet
l'application à zéro ; la session du back-office est dans `%LOCALAPPDATA%\re.trame.desktop\EBWebView`).

Vérifications :

```bash
cd apps/desktop
npx tsc --noEmit
npx vite build
cd src-tauri && cargo check
```

## Construire l'installateur Windows

```bash
cd apps/desktop
pnpm build                     # = tauri build : coquille + binaire release + MSI et NSIS
# ou une seule cible :
npx tauri build --bundles nsis
npx tauri build --bundles msi
```

Résultat dans `src-tauri/target/release/bundle/` :
- `msi/trame_0.1.0_x64_fr-FR.msi` (déploiement par GPO / Intune) ;
- `nsis/trame_0.1.0_x64-setup.exe` (installation par utilisateur, sans droits administrateur, en français) ;
- les `.sig` de ces deux fichiers (signatures de mise à jour). La clé privée est obligatoire : sans
  elle, ajouter `--config '{"bundle":{"createUpdaterArtifacts":false}}'`.

Compilation signée locale (PowerShell, depuis `apps/desktop`) :

```powershell
$env:TAURI_SIGNING_PRIVATE_KEY = Get-Content -Raw "$HOME\.tauri\trame-updater.key"
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = "<mot de passe de .env.local>"
pnpm tauri build
```

Construction de contrôle, sans installateur : `npx tauri build --debug --no-bundle`
(exécutable : `src-tauri/target/debug/trame-desktop.exe`).

## Construire l'installateur macOS

Un `.dmg` ne se fabrique que sur un Mac. Deux possibilités :

- **Compilation automatique GitHub** (`.github/workflows/bureau.yml`) : à chaque envoi sur `main` qui
  touche l'app de bureau, ou à la demande (onglet « Actions » › « Application de bureau » › « Run
  workflow »). Elle produit un `.dmg` universel (Apple Silicon et Intel) et les installateurs Windows,
  publiés dans une **release GitHub** (page « Releases » du dépôt, téléchargement sans compte GitHub)
  et aussi dans la rubrique « Artifacts » de l'exécution (conservés 30 jours). Voir « Publier une version ».
- **Sur un Mac** (Xcode Command Line Tools + Rust + Node 22 + pnpm) :
  ```bash
  rustup target add aarch64-apple-darwin x86_64-apple-darwin
  cd apps/desktop
  pnpm tauri build --target universal-apple-darwin
  ```
  Résultat : `src-tauri/target/universal-apple-darwin/release/bundle/dmg/trame_0.1.0_universal.dmg`.

La version de test n'est **pas signée par Apple** (signature « ad hoc » seulement). Au premier
lancement, macOS refuse de l'ouvrir : clic droit sur trame dans Applications › **Ouvrir**, puis
confirmer (sur macOS 15 : Réglages Système › Confidentialité et sécurité › **Ouvrir quand même**).
Pour une diffusion sans avertissement : compte Apple Developer (99 $/an), certificat « Developer ID
Application » et notarisation (`APPLE_CERTIFICATE`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`
en secrets de la CI).

L'adresse proposée par défaut en production est `https://app.trame.re`
(`src-tauri/src/state.rs`, `default_server_url`) ; une version de test peut en imposer une autre à la
compilation avec la variable `TRAME_DEFAULT_SERVER_URL` (la compilation GitHub utilise
`http://localhost:3000`).

## Publier une version

Rien à faire à la main : chaque envoi sur `main` qui touche l'app de bureau (ou « Run workflow »
lancé sur `main`) publie une release.

1. Job « Numéro de version » : `<majeur>.<mineur>` de `src-tauri/tauri.conf.json` suivi du numéro
   d'exécution du workflow (ex. `0.1.42`), injecté au build par `tauri build --config
   src-tauri/tauri.ci.conf.json` (fichier généré, ignoré par git). La version enregistrée dans le
   dépôt ne change pas ; pour passer en `0.2.x`, modifier `version` dans `tauri.conf.json`
   (et, par cohérence, dans `Cargo.toml` et `package.json`). L'application affiche la version de
   `tauri.conf.json`, pas celle de `Cargo.toml`.
2. Jobs macOS et Windows : installateurs, archives de mise à jour et `.sig` (secrets ci-dessus).
3. Job « Publication de la release » (seul job avec `contents: write`), une fois les deux
   plateformes réussies : notes de version (sujets des commits depuis la release précédente),
   `latest.json` (`scripts/release-latest-json.mjs`, qui vérifie aussi que chaque signature porte
   la bonne version), puis release `bureau-v<version>` créée **en brouillon** avec tous ses fichiers
   et rendue publique (« Latest ») d'un seul coup. Une exécution annulée par un envoi plus récent ne
   laisse qu'un brouillon invisible, supprimé à la publication suivante.

Contenu d'une release : `trame_<v>_x64-setup.exe`, `trame_<v>_x64_fr-FR.msi`, `trame_<v>_universal.dmg`,
`trame_<v>_universal.app.tar.gz` (archive de mise à jour macOS), les `.sig` et `latest.json`
(entrées `darwin-aarch64`, `darwin-x86_64`, `windows-x86_64`, plus `-app`, `-nsis` et `-msi`).

Attention : l'application lit la release marquée « Latest » du dépôt. Toute autre release publiée sur
ce dépôt (application mobile, par exemple) doit l'être avec `--latest=false` (ou en préversion), sinon
les postes ne trouveraient plus `latest.json`.

## Signer le code

Sans signature, Windows SmartScreen affiche « Éditeur inconnu ». Deux possibilités :

**Certificat Authenticode (OV/EV) installé sur la machine de build** — dans `tauri.conf.json` :

```json
"bundle": {
  "windows": {
    "certificateThumbprint": "EMPREINTE_DU_CERTIFICAT",
    "digestAlgorithm": "sha256",
    "timestampUrl": "http://timestamp.digicert.com"
  }
}
```

**Azure Trusted Signing (ou tout outil en ligne de commande)** — commande appelée pour chaque binaire :

```json
"bundle": {
  "windows": {
    "signCommand": "trusted-signing-cli -e https://weu.codesigning.azure.net -a trame -c trame-desktop -d trame %1"
  }
}
```

Les secrets (mot de passe du certificat, identifiants Azure) se passent par variables
d'environnement de la CI, jamais dans le dépôt. Vérification : `signtool verify /pa /v trame_0.1.0_x64-setup.exe`.

## Sécurité

- CSP stricte sur la coquille (`default-src 'self'`, aucune ressource externe ; polices embarquées).
- Commandes de l'application refusées par défaut (`build.rs` → `AppManifest`) et accordées une à
  une à la seule webview `shell`. Le back-office distant n'a aucun accès natif.
- Navigation du back-office limitée au serveur (+ Google / Microsoft / Stripe pour la connexion et le
  paiement) ; les autres liens s'ouvrent dans le navigateur par défaut.
- HTTPS obligatoire pour le serveur (sauf `localhost`).
- Mises à jour signées (minisign, version liée à la signature) : une archive modifiée, ou une ancienne
  version annoncée comme nouvelle, est refusée. Manifeste et archives servis en HTTPS par GitHub.
- À prévoir : chiffrer `trame.json` (jeton de poste, pack) avec le Gestionnaire d'identification
  Windows et le trousseau macOS.
