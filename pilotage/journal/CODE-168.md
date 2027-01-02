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

## CODE-172 · format ajouté après coup
- `declinaisons.ts`, `avancerReexportFacecam` : `cartesIvoire` est transmis à l'habillage du format ajouté (manque relevé en relecture). Éteint : aucune clé de palette.
- Essai neuf `tests/facecam/formats-ivoire.test.ts` : le cas allumé vu rouge avant le correctif, puis vert.
- Essais `facecam` et `segments-rendu` : 7 échecs dans 4 fichiers, mêmes noms avec et sans le correctif. `eslint` sans remarque sur les deux fichiers ; `tsc` sans erreur sur eux.
- Reste : suite complète non lancée.
