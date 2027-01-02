# CODE-166 · carte sur mesure en ivoire, et un essai instable

Branche `usine/LOT-AA`, partie de `master`. Aucune demande de fusion.

## Fait
- Vérifié sur `master` avant de coder : la carte sur mesure y restait noire.
- Sous la même marque que les autres cartes (`facecam.cartesIvoire`, éteint) : dessin (variables de couleurs de
  l'iframe, fond de secours, cadre de contrôle), contrôle des couleurs (au montage et au second essai du chat) et
  consigne (bloc `couleurs_cartes` ajouté au message du monteur). Aucun réglage neuf.
- Éteint : document de l'iframe identique à l'octet (empreintes relevées avant), demande de rendu identique, message du
  chat sans un octet de plus.
- Allumé, un code écrit en couleurs du noir (en chiffres) est refusé : la carte de repli prend sa place, en ivoire.
  S'il n'y a pas de repli, la carte ne sort pas (règle existante des cartes refusées). Les codes qui emploient les
  variables `var(--axion-…)` suivent sans changement.
- `test_hdr.py` : remplacement limité au nom du fichier ; cas d'un dossier contenant « t5 », vu rouge avant.

## Fichiers (aucune liste `pilotage/autorises` à ce nom : tous sont hors liste)
- Neufs : `tests/facecam/carte-sur-mesure-ivoire.test.tsx`, ce journal.
- `src/briques/motion/sur-mesure.ts`, `demande.ts`, `demande-etendue.ts`, `palette.ts` (commentaire)
- `studio-rendu/compositions/commune/motion/CarteSurMesure.tsx`
- `src/moteurs/montage-facecam/habillage.ts`, `declinaisons.ts`, `monteur/role.ts`, `monteur/agent.ts`
- `src/services/monteur-facecam.ts`
- `studio-aligneur/tests/test_hdr.py`
- `tests/segments-rendu/version-compositions.json` (régénéré)
- `tests/facecam/cartes-ivoire.test.ts` : un attendu modifié (la carte sur mesure suit désormais la palette).

## Essais
- 9 essais neufs, dont 7 vus rouges avant le code (les 2 autres gardent l'état éteint).
- Essais motion, monteur, formats, chaîne, rendu, charte, polices : les échecs restants sont aussi sur `master`.
- `tsc` : aucune erreur de plus que sur `master` (les mêmes lignes des deux côtés).
- `test_hdr.py` : 11 verts.

## Reste
- Aucune image rendue (`studio-rendu` non installé) : la carte sur mesure en ivoire n'a pas été regardée.
- La consigne n'a pas été essayée avec un vrai appel à Claude.
- Le contrôle porte sur la liste des couleurs, pas sur le contraste entre texte et fond.
- Les cartes des effets spéciaux restent noires. Image de rendu à reconstruire avant d'allumer.
