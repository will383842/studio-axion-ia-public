# CODE-173 · Fin de marque en largeur et mention des marques

Base : `usine/X-17` (seule branche qui porte la fin de marque du face caméra), `master` réuni. Aucun réglage allumé.

## Fait
- 16:9 avec slogan : phrase à 76 px (44 avant), calée sous la partie dessinée du logo (le fichier a du vide
  transparent en dessous), ensemble centré, dans la zone sûre. Logo de taille presque égale.
- 9:16, 4:5, 1:1 : plan inchangé (essai aux valeurs d'avant ; images fixes identiques à l'octet).
- Mention des marques : « Axion-IA.com », pris à la constante `MARQUE`.

## Reste
- Accord sur la nouvelle image 16:9.
- Comme pour X-17 : image du rendu à reconstruire avant le site ; en 16:9 la carte est toujours rendue à 56 % puis
  agrandie.
- Essais `facecam*`, `charte`, `segments-rendu`, `polices`, logos, capacités : 5 échecs dans deux fichiers
  (`garde-charte`, `plan-sous-texte-branche`), les mêmes sans cette fiche. `tsc` : 84 erreurs avec et sans.
