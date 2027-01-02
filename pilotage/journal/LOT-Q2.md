# LOT-Q2 · le chat, corrections et restes

Branche partie de `usine/LOT-O`. Aucun réglage nouveau. Aucun appel réel, aucun écran regardé.

## Fait
- Relecture : relecture payante sans oui ; ouverture seulement proposée rangée comme choisie ; titre non posé perdu ;
  éléments demandés puis retirés dits au compte rendu. La pose de l'image et la lecture des animations retouchées
  étaient déjà réglées par LOT-O.
- Restes : D-24 (étapes 2 et 4), D-24b (9 et 10), D-24c (bouton), D-23b (consigne, bruitages), X-19b (5), X-20 (bilan).
  Le détail est dans le journal de chaque fiche. X-38 (6) était déjà là.

## Pas fait
- D-23b : disponibilité ; bruitages dans une phrase mêlée.
- X-20 : le reste de l'étape 6.
- « Montage éteint identique non essayé » : essayé seulement pour la consigne envoyée à Claude.
- Aucun `next build`, aucune suite complète.

## Fichiers hors des listes des fiches
`FilMonteur.tsx`, `CarteOuverture.tsx`, `proposition-monteur.ts`, `envoi-remarques-facecam.ts`, `fabrication.ts`,
`ouverture-facecam.ts` ; essais : `crochets-factices.ts` (un crochet de plus), `envoi-remarques`, `fil-proposition`,
`joindre-image` (un crochet dans sa doublure), `lot-q2-monteur`, `lot-q2-relecture-ouverture`.
`etapes-chaine.ts` (une ligne, liste X-20) et `fabrication.ts` sont aussi tenus par d'autres lots : à surveiller à la réunion.

## Essais
`tests/facecam*`, `tests/facecam/`, `tests/compte-rendu*` : 19 échecs, dans des fichiers et des essais qui échouent aussi
sur `usine/LOT-O` (rendu et paquet de rendu absent ici, entre autres). `tsc` : aucune erreur dans les fichiers touchés ;
restent celles des types de routes non générés et du paquet de rendu non installé.
