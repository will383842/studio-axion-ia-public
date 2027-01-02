# LOT-AN3 · animations, le choix (D-06, D-08, D-23b)

Branche partie de `usine/LOT-AN1`. Rien n'est branché : aucun fichier de la chaîne ni des services n'est modifié.

## Essais
`tests/facecam`, `facecam-animee`, `segments-rendu`, `charte`, `capacites-conteneurs`, `facecam-monteur-honnete` :
les échecs restants sont ceux de `usine/LOT-AN1` (relevés sur la base, mêmes noms). `tsc` : aucune erreur dans les fichiers
du lot ; 84 erreurs ailleurs (modules de `studio-rendu` et types générés par Next absents ici).

## Fichiers hors des listes `pilotage/autorises`
`monteur/ordres-animation.ts` et son essai (D-23b, aucune liste `D-23b.json` sur la base). Hors journaux, les fichiers de
D-06 et de D-08 sont dans leur liste.
