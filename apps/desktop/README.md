# trame — application de bureau (Windows)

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
    ├── tauri.conf.json                          fenêtre, CSP, empaquetage MSI / NSIS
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

1. Au premier lancement : adresse du serveur (défaut `http://localhost:3000` en développement,
   `https://app.trame.re` en production), puis clé `TRM-XXXX-XXXX-XXXX` + nom du poste.
2. `POST /api/desktop/activate` (identifiant d'appareil stable = SHA-256 du MachineGuid Windows,
   nom du poste, système, version). Si la clé ouvre un nouvel espace (`autoCreateTenant`), l'écran
   demande le nom du centre et le responsable ; l'espace est créé avec les quotas et modules du plan.
3. Le serveur renvoie un **jeton de poste** signé (HMAC-SHA256). Il reste dans le processus Rust
   (jamais transmis à la coquille).
4. `POST /api/desktop/heartbeat` toutes les 30 minutes et au retour du réseau. Poste révoqué,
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

| Raccourci | Action |
|---|---|
| Ctrl K | Rechercher dans le back-office |
| Ctrl Maj E | Émargement hors ligne |
| Ctrl Maj S | Synchroniser maintenant |
| Ctrl Maj D | Tableau de bord |
| Ctrl , | Paramètres du poste |
| F5 / Ctrl R, Alt ← / Alt → | Recharger, page précédente / suivante |
| Ctrl + / Ctrl − / Ctrl 0 | Zoom du back-office |
| F11 | Plein écran |

Fermer la fenêtre la **réduit dans la zone de notification** (la synchronisation continue) ;
« Quitter trame » se trouve dans le menu de l'icône.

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
back-office avec un compte de démo (`formateur@lekol.re` / `trame-demo` a des cours aujourd'hui).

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

Avant une version : augmenter `version` dans `src-tauri/tauri.conf.json`, `src-tauri/Cargo.toml`
et `package.json`. L'adresse proposée par défaut en production est `https://app.trame.re`
(`src-tauri/src/state.rs`, `default_server_url`).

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
  Windows ; mise à jour automatique (`tauri-plugin-updater`, signature des mises à jour).
