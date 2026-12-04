# Architecture de trame

## Vue d'ensemble

```
                    ┌──────────────── Neon Postgres (une base mutualisée, bases dédiées possibles) ──┐
                    │                                                                                │
 Navigateur ──► apps/web (Next.js 16) ──► @trame/db (Drizzle, pg) ◄── apps/admin (Next.js 16) ◄── Équipe trame
   │  public /c/[slug], /connexion             ▲     ▲                    console Super Admin
   │  back-office /app, portails /portail      │     │
   │  API /api/auth, /api/v1, /api/desktop ◄───┘     └── @trame/auth (Better Auth) ── Resend (e-mails)
   │                                                     @trame/ai (Boost) ─────────── Groq
 Mobile (Expo) ──► /api/auth + /api/v1                    Stripe (abonnements, mode test)
 Bureau (Tauri) ─► back-office web dans une fenêtre native + /api/desktop (licences, hors-ligne)
```

## Multi-espace (multi-tenant)

- Un **espace** = une `organization` Better Auth + une ligne `tenant` (paramètres, plan, statut, quotas, modules).
- Chaque table métier porte `organization_id`. Les écrans obtiennent l'espace courant avec
  `getOrgContext()` / `requireOrg()` (`apps/web/lib/session.ts`) et **filtrent systématiquement** par
  `ctx.org.id`. Les écritures vérifient l'appartenance de la ligne visée à l'espace.
- Les adhésions (`member`) portent le rôle dans l'espace ; un utilisateur peut appartenir à plusieurs
  espaces (écran `/espaces`).
- Les gros clients peuvent obtenir une **base dédiée** : la console crée un projet Neon via l'API
  (`tenant.hosting = "dedie"`, `tenant.neonProjectId`).
- Défense en profondeur prévue : politiques RLS Postgres par `organization_id`.

## Authentification

Better Auth, géré par l'application (pas de service tiers) :
- e-mail + mot de passe, **code à usage unique par e-mail (OTP)**, lien magique, Google, Microsoft
  (boutons affichés seulement si les clés sont configurées) ;
- plugin `organization` (espaces, invitations, rôles personnalisés), `admin` (rôles plateforme,
  usurpation d'identité pour le support), `twoFactor` (TOTP pour la console), `expo` (mobile) ;
- deux instances : web (cookies `trame`, sessions 30 jours) et console (cookies `trame-console`,
  sessions 8 h, accès réservé aux rôles `superadmin`/`support` et aux adresses `SUPERADMIN_EMAILS`).

## Le Fil

Toute personne suivie (prospect, candidat, apprenant, diplômé) est **une seule ligne `learner`**
qui avance sur 9 étapes. Chaque passage crée un `fil_event` (date, auteur), réutilisé comme preuve
Qualiopi et comme historique de la fiche.

## Données

Schéma : `packages/db/src/schema/` (`auth.ts` pour Better Auth, `domain.ts` pour le métier).
Migrations : `pnpm db:generate` puis `pnpm db:migrate` (dossier `packages/db/migrations`).
Jeu de démonstration : `pnpm db:seed` (`--force` pour le recréer, `--extras` pour les comptes de cas particuliers).

## IA (Boost)

`packages/ai` appelle Groq (`openai/gpt-oss-120b`, `openai/gpt-oss-20b` pour les tâches courtes).
Chaque appel est journalisé dans `ai_usage` (quota par espace, suivi dans la console).
Sans clé Groq, chaque fonction renvoie une réponse de repli : l'interface reste utilisable.

## E-mails

`packages/auth/src/email.ts` : Resend en production ; en développement chaque e-mail est aussi copié
dans `.data/mails.jsonl` (page `/dev/mails`). Les adresses fictives du jeu de démo ne sont jamais
envoyées à Resend.

## Paiement

Stripe Checkout (abonnements). Sans webhook (développement local), l'espace est créé au retour du
paiement après vérification de la session Stripe côté serveur ; en production, le webhook
`/api/stripe/webhook` prend le relais dès que `STRIPE_WEBHOOK_SECRET` est défini.
