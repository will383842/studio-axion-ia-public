# CODE-168 · journal (branche `usine/LOT-AC`, partie de `usine/LOT-AA`)

## Fichiers propres (à part de ceux de la base)
`effets-chaine.ts`, `chaine.ts` (une ligne), `tests/facecam-effets-chaine.test.ts`, `tests/facecam/ma-video-lot-m.test.tsx`.

## Fait
- D-08b : la carte révélée par la vitre brisée suit `facecam.cartesIvoire`. Éteint : demande identique, sans clé `palette` (essai vu rouge avant le code).
- D-12b : le « oui ou non » par logo était déjà posé dans « Mon style » sur la base ; aucun code ajouté. Essai ajouté, rouge quand on retire la pose. `logosOutils.actif` reste éteint.
- D-10b et X-17 : `master` réuni à chaque branche (voir leurs journaux).

## Vérifié
- Essais des deux fichiers verts ; `tsc` : mêmes erreurs que `master` ; `eslint` sur les fichiers touchés et gardes : voir le dernier message de la session.

## Reste
- L'accord sur les images avant toute fusion ou allumage.
- Image de rendu à reconstruire.
- L'écran des logos n'a été capturé qu'en rendu statique : clavier et clics non essayés, 1 280 px non regardé.
