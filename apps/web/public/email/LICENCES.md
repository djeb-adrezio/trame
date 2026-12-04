# Images des e-mails : licences

Les illustrations de ce dossier (`*.png`, sauf `trame-mark.png`) sont générées par
`apps/web/scripts/email-images.ts` (`pnpm --filter web email:images`). Chaque image
compose des icônes **Lucide** dans une scène aux couleurs de trame (halo, cercles,
pastille dégradée, cartes satellites). Rien n'est téléchargé : les tracés sont lus
dans `node_modules/lucide-react`.

## Lucide

- Projet : https://lucide.dev (dépôt https://github.com/lucide-icons/lucide)
- Version utilisée : lucide-react 1.87.0
- Licence : ISC

```
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

Parmi les icônes utilisées, `at-sign`, `clock`, `download`, `headphones`, `life-buoy` et
`smartphone` sont dérivées du projet Feather et relèvent aussi de la licence MIT :

```
The MIT License (MIT)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Icônes par image

| Image | Icône principale | Cartes satellites |
| --- | --- | --- |
| connexion.png | lock-keyhole | key-round, smartphone |
| securite.png | shield-check | key-round, lock-keyhole |
| verification.png | mail-check | shield-check, at-sign |
| invitation.png | user-plus | users, mail |
| bienvenue.png | rocket | sparkles, layout-dashboard |
| bureau.png | monitor-check | hard-drive-download, key-round |
| inscription.png | graduation-cap | file-text, sparkles |
| dossier.png | folder-open | file-up, paperclip |
| planning.png | calendar-check | clock, map-pin |
| facture.png | receipt-euro | credit-card, wallet |
| signature.png | file-pen-line | signature, file-check |
| document.png | file-text | download, file-check |
| message.png | message-square-text | mail, send |
| alerte.png | triangle-alert | bell, clock |
| absence.png | calendar-x | user-x, bell |
| succes.png | badge-check | party-popper, sparkles |
| resultats.png | award | clipboard-check, star |
| echeance.png | hourglass | calendar-clock, bell |
| support.png | life-buoy | message-circle, headphones |

## trame-mark.png

Marque trame (`LogoMark` de `packages/ui`), propriété du projet trame : rastérisée par
le même script pour l'en-tête des e-mails.
