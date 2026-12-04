# Conventions de développement — trame

Ce document s'applique à tout le code du monorepo (humains et agents).

## 1. Le produit

trame est un logiciel SaaS pour les **CFA** (centres de formation d'apprentis) et les **OF**
(organismes de formation) de **La Réunion**, comparable à Digiforma, Dendreo ou Queoval.
Il couvre tout le parcours d'une personne, de la découverte du catalogue jusqu'au diplôme,
sur **un seul fil conducteur** : **Le Fil** (9 étapes, voir `packages/core/src/fil.ts`) :
découverte → pré-inscription → candidature → admission → entreprise → contrat → formation → examen → certification.
Une seule fiche `learner` avance sur ces étapes. Chaque changement d'étape crée un `fil_event`
(preuve Qualiopi).

Qualiopi (7 critères, 32 indicateurs, `packages/core/src/qualiopi.ts`) est transversal :
chaque écran qui produit une preuve (catalogue, émargement, enquêtes, PV…) l'alimente.

**Boost** est l'assistant IA (Groq), toujours en **mauve**, avec l'icône éclair (`Zap`).

## 2. Langue

**Tout le texte visible est en français** (libellés, messages d'erreur, e-mails, toasts,
titres de page, `metadata`). Vouvoiement. Dates et heures au fuseau `Indian/Reunion`
(utiliser les fonctions de `@trame/core` : `dateCourte`, `dateLongue`, `heure`, `dateHeure`,
`euros`, `nombre`, `pourcent`, `depuis`, `fullName`, `initiales`).

## 3. Design

- Maquettes de référence (à ouvrir et reproduire fidèlement) :
  - `maquettes/web/project/*.dc.html` (app web : public, connexion, portails, back-office)
  - `maquettes/desktop/project/*.dc.html` (back-office complet, vue bureau)
  - `maquettes/mobile/project/*.dc.html` + `maquettes/mobile/trame-mobile.css`
  - `maquettes/superadmin/bodies/*.html` et `maquettes/superadmin/project/*.dc.html` (console)
  - `maquettes/_shared/DESIGN.md` (marque, palette, logo, Le Fil)
- Les classes CSS des maquettes (`.btn`, `.card`, `.badge-*`, `.fil`, `.boost`, `.table`,
  `.side`, `.nav-item`, `.kpi`, …) existent telles quelles dans `@trame/ui/styles.css`
  (fichier `packages/ui/src/trame.css`). On peut les combiner avec Tailwind v4
  (jetons : `bg-bg-2`, `text-text-3`, `border-line`, `text-mauve`, `bg-emeraude-tint`…).
- Composants React prêts dans `@trame/ui` : `Logo`, `LogoMark`, `Button`, `buttonClass`, `Badge`,
  `StatusBadge`, `Card`, `CardHeader`, `Kpi`, `Avatar`, `Progress`, `Alert`, `Fil`, `BoostCard`,
  `BoostMark`, `Empty`, `Field`, `Spinner`, `cn`.
- Icônes : `lucide-react` (web, desktop) et `lucide-react-native` (mobile), trait 1,75.
- Style : sobre, noir et blanc. Accents : **mauve** (Boost, étape en cours, mise en avant),
  **bleu roi** (information, liens, « en cours »), **rouge** (alertes, retards, danger),
  **émeraude** (succès : payé, présent, admis, validé — remplace le « succès noir » des maquettes).
  Une seule couleur d'accent par composant, pas de dégradés.
- Qualité « Untitled UI » : quand une maquette ne couvre pas un cas, reproduire fidèlement
  le comportement et la finition d'Untitled UI (tailles 36/30/46 px, rayons 9–14 px,
  focus visible bleu roi, états survol/désactivé/chargement, états vides illustrés,
  squelettes de chargement, toasts, modales, menus déroulants, onglets, pagination,
  recherche, filtres). Accessibilité : labels, `aria-*`, navigation clavier, contraste AA.
- Animations : `motion` (Framer Motion, import `motion/react`) pour les transitions d'interface,
  `gsap` réservé aux animations de la page d'accueil. Toujours respecter `prefers-reduced-motion`.

## 4. Pile technique

- **Next.js 16.5** (App Router, Turbopack). Attention, ce n'est pas le Next.js habituel :
  le middleware s'appelle `proxy.ts` ; `params`, `searchParams`, `cookies()`, `headers()` sont
  **asynchrones** (`await`). En cas de doute, lire `node_modules/next/dist/docs/`.
- **React 19.3** : Server Components par défaut, `"use client"` uniquement si nécessaire,
  Server Actions (`"use server"`) pour les mutations de formulaires, `useActionState`,
  `useOptimistic`.
- **Base** : Neon Postgres via Drizzle (`@trame/db`). Exports : `db` (instance paresseuse),
  toutes les tables (`learner`, `formation`, `course`…), les opérateurs
  (`and, eq, desc, asc, count, sql, inArray, ilike, gte, lte, isNull, …`).
  Les colonnes `numeric` (notes, coefficients) sont des **chaînes** en TypeScript.
  Ne jamais modifier le schéma sans passer par l'équipe socle (pas de migration sauvage).
- **Authentification** : Better Auth (`@trame/auth`). Côté serveur web :
  `apps/web/lib/session.ts` → `getSession()`, `getOrgContext()`, `requireOrg(roles?)`,
  `orgForApi(roles?)`. Côté client : `apps/web/lib/auth-client.ts` (`authClient`, `signIn`,
  `emailOtp`, `organization`, `useSession`…). Console : `apps/admin/lib/session.ts`
  (`requireConsole()`, `consoleForApi()`).
- **Isolation multi-espace (impératif)** : toute requête métier filtre par
  `organizationId = ctx.org.id`. Toute mise à jour/suppression vérifie l'appartenance
  de la ligne à l'espace. Aucune donnée d'un espace ne doit être visible depuis un autre.
- **IA** : `@trame/ai` (`boostText`, `boostJson`, `boostStream`, `summarizeApplication`,
  `dailyBriefing`, `prefillCerfa`, `reportCardComment`, `qualiopiSuggestions`, `draftMessage`).
  Chaque fonction a un repli si Groq est indisponible (`fallback: true`).
- **E-mails** : `sendEmail`, `emails` de `@trame/auth`. En développement chaque e-mail est
  copié dans `.data/mails.jsonl` (lisible sur `/dev/mails`).
- **Validation** : zod 4 (`@trame/core` a déjà `preRegistrationSchema`, `createTenantSchema`,
  `attendanceSubmitSchema`).

## 5. Rôles

Rôles d'espace (`member.role`, voir `packages/core/src/roles.ts`) :
`owner, direction, pedagogie, relations_entreprises, scolarite, qualite, handicap` (équipe →
`/app`), `formateur` (`/portail/formateur`), `apprenant` (`/portail/apprenant`),
`tuteur` (`/portail/entreprise`), `candidat` (`/portail/candidat`).
Rôles plateforme (`user.role`) : `superadmin`, `support` (console), `user`.

## 6. Comptes de démo (mot de passe : `DEMO_PASSWORD` dans `.env.local`)

| Compte | Rôle |
|---|---|
| `admin@trame.re` | Super Admin (console, port 3001) |
| `support@trame.re` | Support (console) |
| `direction@lekol.re` | Propriétaire de l'espace « Lékol Pro » (CFA, Saint-Denis) |
| `pedagogie@lekol.re`, `entreprises@lekol.re`, `scolarite@lekol.re`, `qualite@lekol.re`, `handicap@lekol.re` | Équipe Lékol Pro |
| `formateur@lekol.re` | Formateur (a des cours aujourd'hui) |
| `apprenant@lekol.re` | Apprenant en formation (Kévin Payet) |
| `tuteur@lekol.re` | Maître d'apprentissage (Jean-Luc Boyer) |
| `candidat@lekol.re` | Candidate (Océane Fontaine, entretien à venir) |
| `direction@kour.re`, `direction@batisud.re`, `direction@oisante.re`, `direction@tipas.re`, `direction@fanal.re` | Autres espaces |
| `multi@demo.trame.re` | Membre de deux espaces (qualité chez Lékol Pro, direction chez Kour Formation) → écran de choix d'espace |
| `equipe@batisud.re` | Équipe d'un espace **impayé** (bandeau de relance) |
| `equipe@tipas.re` | Équipe d'un espace **en essai** (fin d'essai dans 5 jours) |
| `equipe@fanal.re` | Équipe d'un espace **suspendu** (accès bloqué) |
| `formateur2@kour.re` | Formateur d'un organisme de formation continue |
| `sans-espace@demo.trame.re` | Compte sans aucun espace |

Espaces : Lékol Pro (CFA, Pro, actif), Kour Formation (OF, Essentiel, actif), Batisud
Apprentissage (CFA, Pro, impayé), Océan Indien Santé Formation (CFA+OF, Réseau, base dédiée),
Ti Pas Conseil (OF, essai), Fanal Digital Académie (OF, suspendu).

Console : le double facteur (TOTP) est obligatoire. À la première connexion de `admin@trame.re`
ou `support@trame.re`, scannez le QR code avec une application d'authentification ; en
développement, le lien « Plus tard » permet de passer cette étape.

Le code OTP par e-mail de ces comptes fictifs n'est pas envoyé : il est lisible dans
`.data/mails.jsonl` et sur `/dev/mails`.

Connexion en ligne de commande (pour tester une page protégée) :

```bash
curl -s -c .data/cj.txt -X POST http://localhost:3000/api/auth/sign-in/email \
  -H "Content-Type: application/json" -H "Origin: http://localhost:3000" \
  -d '{"email":"direction@lekol.re","password":"<DEMO_PASSWORD>"}'
curl -s -b .data/cj.txt http://localhost:3000/app
```

## 7. Commandes

- `pnpm dev` : web (3000) + console (3001). `pnpm db:migrate`, `pnpm db:seed [-- --force]`.
- Vérification des types d'une app : `cd apps/web && npx tsc --noEmit`.
- Ne jamais afficher ni committer le contenu de `.env.local`.
