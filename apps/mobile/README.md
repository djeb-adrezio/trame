# trame — application mobile

Application Expo (SDK 58, expo-router) des apprenants, formateurs, tuteurs et de la direction.

## Démarrer en développement

```bash
pnpm dev:mobile            # puis scanner le QR code avec Expo Go
```

Le téléphone doit être sur le même réseau que l'ordinateur. L'adresse de l'API se règle avec
`EXPO_PUBLIC_API_URL` (voir `lib/config.ts`).

## Mises à jour automatiques (« over the air »)

L'application installée récupère et installe seule les nouvelles versions du JavaScript et des
assets (images, polices). Personne n'a besoin de retélécharger l'application à chaque changement.

### Fonctionnement

1. **Publication.** À chaque push sur `main` qui touche `apps/mobile/**` (hors `*.md`),
   `apps/web/lib/api/types.ts`, `packages/core/**` ou `pnpm-lock.yaml`, le workflow
   `.github/workflows/mobile-maj.yml` :
   - lance `npx expo export --platform ios --platform android` ;
   - prépare les fichiers avec `scripts/preparer-maj.mjs` ;
   - crée la GitHub Release `mobile-<version d'exécution>-<numéro d'exécution>`, par exemple
     `mobile-0.1.0-42`.

   Le workflow se lance aussi à la main : onglet « Actions » › « Mises à jour mobiles » › « Run workflow ».
2. **Contenu de la release.**
   - `metadata.json` : produit par `expo export`.
   - `maj.json` : index avec l'identifiant, la date, la version d'exécution et, pour chaque plateforme,
     le bundle et les assets, avec leur hachage SHA-256 en base64url et leur clé.
   - Les fichiers eux-mêmes, nommés `<md5>.<extension>`.

   Ces releases ne sont jamais marquées « dernière release » du dépôt (`--latest=false`).
3. **Serveur de mises à jour.** `expo-updates` interroge `https://trame-web.vercel.app/api/mobile/maj/manifeste`
   (`updates.url` dans `app.json`). La route (`apps/web/app/api/mobile/maj/manifeste/route.ts`) :
   - implémente le protocole Expo Updates v1 ;
   - cherche la release la plus récente pour la plateforme et la version d'exécution du téléphone ;
   - sert le manifeste. Les URL des fichiers sont les téléchargements publics de la release.

   S'il n'y a rien de plus récent, elle répond 204. Les appels à l'API GitHub sont mis en cache
   (5 minutes pour la liste des étiquettes, 1 heure par release) pour rester sous la limite de
   60 requêtes par heure sans jeton.
4. **Dans l'application** (`lib/updates.tsx`, `components/Updates.tsx`) :
   - Au lancement à froid, `expo-updates` vérifie et télécharge en arrière-plan
     (`checkAutomatically: ON_LOAD`, `fallbackToCacheTimeout: 0`) : l'app démarre sans attendre.
   - Au retour au premier plan, l'app vérifie à nouveau, au plus toutes les 15 minutes.
   - Une fois la mise à jour téléchargée, le bandeau en verre « Mise à jour prête » propose
     « Redémarrer » ou « Plus tard ». Avec « Plus tard », la mise à jour s'applique seule au
     prochain lancement à froid.
   - Profil › Préférences › « Mises à jour » affiche :
     - la version de l'application ;
     - la mise à jour en cours (date et début de l'identifiant), ou « code intégré à l'application » ;
     - un bouton « Rechercher » (ou « Redémarrer » si une mise à jour attend).
   - Retours haptiques à l'apparition du bandeau et sur les boutons. Avec « Réduire les animations »,
     les animations sont remplacées par de simples fondus.

### Expo Go et build autonome

| | Expo Go / `expo start` | Build autonome (APK, IPA) |
| --- | --- | --- |
| Rechargement du code | Par Metro, à chaque sauvegarde | — |
| Mises à jour OTA | Non (`Updates.isEnabled` est faux) | Oui |
| Ligne « Mises à jour » du profil | « Mises à jour gérées par Expo Go » (ou « Désactivées en développement »), sans bouton | Version, mise à jour en cours, « Rechercher » |
| Bandeau « Mise à jour prête » | Jamais affiché | Affiché après téléchargement |
| Garde-fou de version | Inactif | Actif |

**Il faut donc d'abord UNE installation d'un build autonome.** Ensuite, tout passe par les releases.

### Produire le build autonome (première installation)

Le build doit viser le même serveur que les mises à jour. Définissez donc `EXPO_PUBLIC_API_URL` au
moment de la compilation, comme le fait le workflow.

**Android : APK, sans compte.** Il faut Android Studio (SDK Android) et un JDK 17.

```bash
cd apps/mobile
EXPO_PUBLIC_API_URL=https://trame-web.vercel.app npx expo run:android --variant release
# APK : android/app/build/outputs/apk/release/app-release.apk
```

- `expo run:android` génère le dossier `android/` (ignoré par Git), compile, puis installe l'APK sur
  le téléphone ou l'émulateur branché.
- L'APK peut ensuite être envoyé aux testeurs. Sur le téléphone, il faut autoriser l'installation
  d'applications de sources inconnues.
- Le modèle Expo signe la variante `release` avec la clé de débogage. C'est acceptable pour des tests.
  Pour une diffusion durable, créez une vraie clé de signature et gardez-la : un APK signé avec une
  autre clé ne s'installe pas par-dessus l'ancien (il faut désinstaller).
- Plus tard, avec un compte Expo : `eas build -p android --profile preview` produit le même APK
  dans le cloud. Gardez `updates.url` tel quel : EAS Update n'est pas nécessaire.

**iOS : il faut un compte Apple Developer** (99 $ par an). Sans compte, l'application ne
s'installe que dans le simulateur, ou sur un téléphone branché à un Mac pour 7 jours, ce qui ne
convient pas à une diffusion. Avec un compte :

- `npx expo run:ios --configuration Release` sur un Mac ;
- ou `eas build -p ios`, puis TestFlight.

### Publier une mise à jour

1. Fusionnez le changement sur `main`, ou lancez le workflow « Mises à jour mobiles » à la main.
2. Vérifiez la release `mobile-<version>-<n>` dans l'onglet « Releases » du dépôt.
3. Sur un téléphone équipé du build autonome :
   - ouvrez l'application, ou ramenez-la au premier plan ;
   - le bandeau « Mise à jour prête » apparaît après le téléchargement ;
   - sinon, utilisez Profil › Mises à jour › « Rechercher ».

Le serveur garde la liste des releases en cache jusqu'à 5 minutes.

Pour retirer une mise à jour défectueuse, supprimez sa release et son étiquette. Le serveur revient
à la précédente (au plus 5 minutes plus tard). Les téléphones qui l'ont déjà téléchargée la gardent
jusqu'à la suivante : publiez donc plutôt une correction.

### Garde-fou : changement de code natif

Une mise à jour OTA ne livre que le JavaScript et les assets. Elle ne peut pas apporter :

- un nouveau module natif (par exemple `npx expo install expo-xxx`) ;
- une permission ;
- un changement de la partie native d'`app.json` (icône, splash, plugins) ;
- une nouvelle version d'Expo ou de React Native.

Dans ces cas :

1. **Augmentez `version` dans `app.json`** (par exemple `0.1.0` → `0.2.0`).
   - La version d'exécution suit la version de l'application (`runtimeVersion.policy: appVersion`).
   - Les anciens binaires ne recevront donc pas un bundle qu'ils ne savent pas exécuter : ils gardent
     la dernière mise à jour de leur version.
2. Produisez et distribuez le nouveau build autonome.
3. Dans Vercel, réglez `MOBILE_VERSION_MINIMALE=0.2.0`.
   - `GET /api/mobile/version` renvoie cette valeur et la page de téléchargement.
   - Les téléphones dont le binaire est plus ancien affichent un écran bloquant « Une nouvelle version
     de l'application est nécessaire », avec un bouton vers la page de téléchargement.
   - Sans réseau, l'app ne bloque jamais.

Si l'on oublie l'étape 1, un bundle qui appelle un module natif absent peut planter au démarrage.
`expo-updates` revient alors en général à la mise à jour précédente, mais il ne faut pas compter dessus.

### Variables d'environnement (projet Vercel du web)

| Variable | Rôle | Par défaut |
| --- | --- | --- |
| `GITHUB_TOKEN` | Facultatif. Jeton GitHub en lecture seule (aucune permission n'est nécessaire pour un dépôt public) : la limite de l'API passe de 60 à 5 000 requêtes par heure | aucun |
| `MOBILE_VERSION_MINIMALE` | Version minimale du binaire installé | `0.0.0` (pas de blocage) |
| `MOBILE_PAGE_TELECHARGEMENT` | Lien du bouton « Télécharger la nouvelle version » | page des releases du dépôt |
| `MOBILE_MAJ_DEPOT` | Dépôt qui porte les releases | `djeb-adrezio/trame` |
| `MOBILE_MAJ_CLE_PRIVEE` | Clé privée PEM de signature des manifestes (voir ci-dessous) | aucune |
| `MOBILE_MAJ_GITHUB_API` | Adresse de l'API GitHub, à changer uniquement pour tester avec un faux serveur | `https://api.github.com` |

Le workflow n'a besoin d'aucun secret : il utilise le jeton fourni par GitHub Actions
(`contents: write` sur ce seul job).

### Signature de code (facultative, non activée)

La route sait signer les manifestes (RSA SHA-256, `keyid="main"`) quand le téléphone le demande.
Pour l'activer, **avant** de produire le build autonome :

```bash
cd apps/mobile
npx expo-updates codesigning:generate --key-output-directory ../../.cles-maj --certificate-output-directory certs --certificate-validity-duration-years 10 --certificate-common-name "trame"
npx expo-updates codesigning:configure --certificate-input-directory certs --key-input-directory ../../.cles-maj
```

- `codesigning:configure` ajoute `updates.codeSigningCertificate` et `codeSigningMetadata` à `app.json`.
- Seul le certificat public (`certs/certificate.pem`) entre dans le dépôt.
- Copiez le contenu de `.cles-maj/private-key.pem` dans la variable Vercel `MOBILE_MAJ_CLE_PRIVEE`
  (les retours à la ligne peuvent être écrits `\n`), puis gardez la clé hors du dépôt.
- Une fois activée, tout manifeste non signé est refusé par le téléphone.
