# trame — application de bureau (Windows et macOS)

Application de bureau de trame construite avec **Tauri 2** : le back-office complet (`/app`) dans
une fenêtre native, avec activation de licence par poste, émargement hors ligne (saison cyclonique),
menu de la zone de notification, notifications natives et raccourcis clavier.

## Architecture

```
apps/desktop
├── index.html, vite.config.ts, tsconfig.json   coquille locale (Vite + React 19 + Tailwind v4 + @trame/ui)
├── src/                                         barre de titre, activation, hors ligne, paramètres, blocage
├── scripts/                                     outils (icône, clés de licence de démo)
└── src-tauri/                                   processus natif (Rust)
    ├── tauri.conf.json                          fenêtre, CSP, empaquetage MSI / NSIS (Windows)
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
`parametres`, `blocage`, `web`).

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
- `nsis/trame_0.1.0_x64-setup.exe` (installation par utilisateur ou pour tous, en français).

Construction de contrôle, sans installateur : `npx tauri build --debug --no-bundle`
(exécutable : `src-tauri/target/debug/trame-desktop.exe`).

## Construire l'installateur macOS

Un `.dmg` ne se fabrique que sur un Mac. Deux possibilités :

- **Compilation automatique GitHub** (`.github/workflows/bureau.yml`) : à chaque envoi sur `main` qui
  touche l'app de bureau, ou à la demande (onglet « Actions » › « Application de bureau » › « Run
  workflow »). Elle produit un `.dmg` universel (Apple Silicon et Intel) et les installateurs Windows,
  à télécharger dans la rubrique « Artifacts » de l'exécution (conservés 30 jours).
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

Avant une version : augmenter `version` dans `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`
et `package.json`. L'adresse proposée par défaut en production est `https://app.trame.re`
(`src-tauri/src/state.rs`, `default_server_url`) ; une version de test peut en imposer une autre à la
compilation avec la variable `TRAME_DEFAULT_SERVER_URL` (la compilation GitHub utilise
`http://localhost:3000`).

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
- À prévoir : chiffrer `trame.json` (jeton de poste, pack) avec le Gestionnaire d'identification
  Windows et le trousseau macOS ; mise à jour automatique (`tauri-plugin-updater`, signature des mises à jour).
