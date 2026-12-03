# Trame — socle commun des maquettes

> **trame** — *Le fil conducteur de votre centre de formation.*
> Une seule application pour gérer un CFA / OF de La Réunion de A à Z : catalogue public, recrutement, contrats, suivi, évaluation, examens, Qualiopi.

## 1. Marque

- **Nom** : `trame` (écrit en minuscules dans le logotype, « Trame » dans les phrases).
  La trame, c'est le fil qui tient tout le tissu : un seul fil conducteur du prospect jusqu'au diplômé.
- **Logo** : carré noir arrondi ; un « T » tracé d'un seul trait blanc dont la jambe repart vers la droite comme un fil, et se termine par un point mauve (l'apprenant qui arrive au but).

```html
<svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="9" fill="#0A0A0B"/><path d="M9 10.5H23M16 10.5V18.6C16 21.4 17.6 23 20.4 23" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="23.7" cy="23" r="2.1" fill="#8B5CF6"/></svg>
```
  Sur fond noir (console, mobile sombre) : carré blanc `#FFFFFF`, trait `#0A0A0B`, point `#8B5CF6`.
- **Logotype** : `<span class="logo-word">trame</span>` (Space Grotesk 600, approche −0,035em).
- **Signature** : « Le fil conducteur de votre centre de formation ».
- **Nom de l'IA** : **Boost** (icône éclair, toujours en mauve).

## 2. Couleurs (feuille `trame.css`)

| Rôle | Clair | Sombre |
|---|---|---|
| Encre / bouton principal | `#0A0A0B` | `#FAFAFA` |
| Fond | `#FFFFFF` / `#FAFAFA` / `#F4F4F5` | `#0B0B0D` / `#111114` / `#18181C` |
| Mauve — IA Boost, étape en cours, mise en avant | `#6D28D9` (teinte `#F5F0FF`) | `#A78BFA` |
| Bleu roi — information, liens, « en cours » | `#1D4ED8` (teinte `#EFF4FF`) | `#8AA9FF` |
| Rouge — alertes, retards, danger, suppression | `#DC2626` / texte `#B91C1C` | `#F87171` |

Règles : le succès reste **noir** (badge noir + coche), jamais vert. Une seule couleur d'accent par composant. Pas de dégradés.

## 3. Typo

Inter (texte, 14 px de base) + Space Grotesk (titres, chiffres clés) + JetBrains Mono (clés de licence, identifiants).
`<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@400;500&display=swap" rel="stylesheet">`

## 4. Composant signature : « Le Fil »

Le parcours unique, affiché partout (fiche apprenant, espace candidat, app mobile, tableau de bord) :

1. **Découverte** (catalogue public, prospect)
2. **Pré-inscription**
3. **Candidature** (dossier, test de positionnement, entretien)
4. **Admission**
5. **Entreprise** (recherche d'employeur, placement)
6. **Contrat** (CERFA FA13 / convention, dépôt OPCO, prise en charge)
7. **Formation** (planning, émargement, notes, suivi en entreprise)
8. **Examen** (épreuves, jury, PV de session)
9. **Certification** (relevé de notes, diplôme, attestation, enquête à froid, insertion)

Classes : `.fil > .fil-step.done|.now|.alert|.todo > .fil-node + .fil-label + .fil-sub`.

## 5. Icônes (Lucide, tracés simplifiés pour SVG inline 24×24, classe `.i`)

```
grid       M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z
chart      M3 3v18h18M7 15l4-4 3 3 6-6
building   M4 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16M16 9h2a2 2 0 0 1 2 2v10M3 21h18M8 7h4M8 11h4M8 15h4
key        M10.6 13.4a4.5 4.5 0 1 1-6.4 6.4 4.5 4.5 0 0 1 6.4-6.4zM10.6 13.4 21 3M17 7l3 3M15 9l2 2
zap        M13 2 4 14h7l-1 8 9-12h-7z
activity   M22 12h-4l-3 9L9 3l-3 9H2
cpu        M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3M6 5h12v14H6zM10 9h4v6h-4z
server     M3 4h18v6H3zM3 14h18v6H3zM7 7h.01M7 17h.01
message    M21 12a8.5 8.5 0 0 1-12.6 7.4L3 21l1.6-5.4A8.5 8.5 0 1 1 21 12z
shield     M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z
megaphone  M3 11v2a1 1 0 0 0 1 1h3l6 4V6L7 10H4a1 1 0 0 0-1 1zM17 8a5 5 0 0 1 0 8
sliders    M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6
users      M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8
user       M20 21a8 8 0 0 0-16 0M12 13a5 5 0 1 0 0-10 5 5 0 0 0 0 10z
search     M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3
bell       M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0
plus       M12 5v14M5 12h14
chev-r     M9 18l6-6-6-6
chev-d     M6 9l6 6 6-6
chev-l     M15 18l-6-6 6-6
check      M20 6 9 17l-5-5
x          M18 6 6 18M6 6l12 12
alert      M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01
info       M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-4M12 8h.01
mail       M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM22 6l-10 7L2 6
calendar   M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM16 2v4M8 2v4M3 10h18
file       M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M16 13H8M16 17H8M10 9H8
cap        M22 10 12 5 2 10l10 5 10-5zM6 12v5c3 3 9 3 12 0v-5
book       M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2zM22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z
euro       M4 10h12M4 14h9M19 6a7.7 8 0 0 0-5.2-2A7.9 7.9 0 0 0 6 12c0 4.4 3.5 8 7.8 8 2 0 3.8-.8 5.2-2
login      M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3
eye        M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z
download   M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3
upload     M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12
filter     M22 3H2l8 9.5V19l4 2v-8.5z
more       M12 12h.01M19 12h.01M5 12h.01   (stroke-width 3)
globe      M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20
monitor    M2 4h20v13H2zM8 21h8M12 17v4
phone      M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM12 18h.01
database   M12 8c4.4 0 8-1.3 8-3s-3.6-3-8-3-8 1.3-8 3 3.6 3 8 3zM4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3
lock       M5 11h14v11H5zM8 11V7a4 4 0 0 1 8 0v4
copy       M9 9h11v11H9zM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1
refresh    M21 12a9 9 0 0 1-15.5 6.2L3 16M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M3 21v-5h5
pin        M12 22s7-6.4 7-12a7 7 0 0 0-14 0c0 5.6 7 12 7 12zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z
cyclone    M6 16.3A5 5 0 0 1 7 6.5a6.5 6.5 0 0 1 12.4 2.3A4 4 0 0 1 19 16.5M13 11l-3 5h4l-3 5
qr         M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3
pen        M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z
clipboard  M9 2h6v4H9zM16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2M9 14l2 2 4-4
award      M12 15a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM8.2 13.9 7 23l5-3 5 3-1.2-9.1
briefcase  M3 7h18v13H3zM16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M3 13h18
layers     M12 2 2 7l10 5 10-5zM2 17l10 5 10-5M2 12l10 5 10-5
up-right   M7 17 17 7M7 7h10v10
down-right M7 7l10 10M17 7v10H7
grip       M9 5h.01M9 12h.01M9 19h.01M15 5h.01M15 12h.01M15 19h.01   (stroke-width 3)
send       M22 2 11 13M22 2l-7 20-4-9-9-4z
camera     M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z
clock      M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2
logout     M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9
home       M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z
kanban     M3 3h18v18H3zM9 3v18M15 3v18
star       M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z
trash      M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6
link       M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7
```

## 6. Modèle métier (rappel)

- **Rôles** : Direction · Responsable pédagogique · Chargé(e) relations entreprises · Assistant(e) administratif(ve) / scolarité · Formateur · Référent handicap · Référent qualité · Apprenant / stagiaire · Maître d'apprentissage / tuteur · Candidat / prospect · Financeur (lecture).
- **Financements** : OPCO (NPEC, contrat d'apprentissage via CERFA FA13 et dépôt DECA), CPF (EDOF / Mon Compte Formation), France Travail (AIF), Région Réunion, Agefiph, entreprise, autofinancement.
- **Qualiopi** : 7 critères, 32 indicateurs, preuves collectées automatiquement à chaque étape du Fil ; audits initial, de surveillance et de renouvellement.
- **Spécificités Réunion** : fuseau UTC+4, multi-sites (Nord / Sud / Ouest / Est), alerte cyclonique (bascule distanciel ou report automatique + notifications), réseau mobile irrégulier (émargement hors ligne), mobilité (LADOM, Erasmus+).
- **Multi-entreprise** : chaque centre = un *espace* isolé. Hébergement **mutualisé** (base partagée, isolation par `tenant_id` + Row Level Security Postgres) ou **dédié** (projet Neon séparé). Licences = droits d'usage (sièges, modules, activation desktop).
