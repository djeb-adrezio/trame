# trame

**Le fil conducteur de votre centre de formation.**
Logiciel de gestion pour les CFA et organismes de formation de La Réunion :
catalogue public et pré-inscription, recrutement, contrats et OPCO, planning,
émargement, évaluations, examens et PV de session, Qualiopi, facturation,
tableau de bord personnalisable et assistant IA **Boost**.

| App | Dossier | Techno | Port local |
|---|---|---|---|
| Application web (public, portails, back-office) | `apps/web` | Next.js 16 | 3000 |
| Console Super Admin | `apps/admin` | Next.js 16 | 3001 |
| Application mobile | `apps/mobile` | Expo 58 (iOS, Android) | Expo Go |
| Application de bureau | `apps/desktop` | Tauri 2 (Windows, macOS ; installateurs compilés par GitHub Actions) | — |

Paquets partagés : `packages/env` (variables), `core` (métier : Le Fil, rôles, Qualiopi,
référentiels réunionnais, formats), `db` (Drizzle + Neon), `auth` (Better Auth + e-mails Resend),
`ui` (thème et composants), `ai` (Boost, Groq).

## Démarrer

Prérequis : Node 22+, pnpm 10, un fichier `.env.local` à la racine (déjà présent ; voir ses commentaires).

```bash
pnpm install
pnpm db:migrate     # crée les tables sur la base Neon de .env.local
pnpm db:seed        # données de démonstration (6 centres fictifs)
pnpm dev            # web sur http://localhost:3000 + console sur http://localhost:3001
```

- Mobile : `pnpm dev:mobile` puis scanner le QR code avec Expo Go (voir `apps/mobile/README.md`).
- Bureau : `pnpm dev:desktop` (voir `apps/desktop/README.md`).
- Sans `DATABASE_URL`, l'app utilise une base Postgres embarquée : `pnpm db:local` dans un terminal à part.

## Comptes de démonstration

Mot de passe commun : la valeur de `DEMO_PASSWORD` dans `.env.local` (absente du dépôt ; « trame-demo » si elle est vide). Liste complète et scénarios de test : `docs/CONVENTIONS.md` §6.
Les codes de connexion (OTP) des comptes fictifs ne partent pas par e-mail : ils s'affichent sur
http://localhost:3000/dev/mails.

> Avant toute mise en production : supprimez ou changez le mot de passe des comptes de démo
> (`pnpm db:reset -- --force` repart d'une base vide).

## Déploiement (Vercel)

Deux projets Vercel, déployés depuis la racine du dépôt :
- `trame-web` : Root Directory `apps/web` (application web) ;
- `trame-admin` : Root Directory `apps/admin` (console Super Admin).

Variables : celles de `.env.local`, plus `TRAME_APP` (`web` ou `admin`). `NEXT_PUBLIC_WEB_URL` et
`NEXT_PUBLIC_ADMIN_URL` désignent les domaines de production ; sans elles, chaque app utilise
son domaine Vercel. Ajoutez les URL de rappel OAuth de production (Google, Microsoft).
`.vercelignore` empêche l'envoi des secrets et des données locales.

> Le site web de démonstration (`trame-web.vercel.app`) est public ; ses préversions et la console
> restent derrière la protection Vercel. Ne remettez jamais dans le dépôt le mot de passe des comptes
> de démo. Pour le changer : nouvelle valeur de `DEMO_PASSWORD` dans `.env.local`, puis
> `pnpm --filter @trame/db exec tsx scripts/demo-password.ts --ancien <ancienne valeur>`.

## Documentation

- `docs/ARCHITECTURE.md` : architecture, multi-espace, sécurité, données.
- `docs/CONVENTIONS.md` : règles de code, design, comptes de démo.
- `maquettes/` : maquettes de référence de chaque écran.
