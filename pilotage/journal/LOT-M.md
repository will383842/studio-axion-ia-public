# LOT-M : réunion du troisième tour (`usine/LOT-M`, partie de `usine/LOT-L`)

## Réuni
LOT-T6d (contient T6c, T3c, T8b), T1c, T4c, T10b, T12a, T2c, A-10a, A-10b, A-10c, A-11b, D-06.
LOT-T9c : branche absente (attendue plus de 10 minutes) ; à réunir ensuite.

## Conflits, les deux apports gardés
- `montage-facecam/index.ts` : mesure au départ (B-14) puis repli de la réécoute (B-16).
- `parcours/MonStyle.tsx` : un seul écran pour les deux versions (T10-b, T12-a).
- journaux : les deux textes.

## Fichiers touchés en plus des réunions
`face-camera/[videoId]/page.tsx`, `face-camera/actions-chat.ts`, `FilMonteur.tsx`, `CarteProposition.tsx` (commentaire),
`MonStyle.tsx`, `montage-facecam/declinaisons.ts` (type de l'attente, déclaré par T1-c dans `chaine.ts`),
`tests/facecam/fil-proposition.test.tsx`, `tests/facecam/ma-video-lot-m.test.tsx`, journaux.

## Essais
- `vitest run tests/facecam` (4 872 essais) : trois échecs absents sur `usine/LOT-L`, voir ci-dessous. Les autres
  rouges de `tests/facecam-animee` sortent aussi sur `usine/LOT-L` ; deux fichiers entiers sautés.
- Aligneur : 574 réussis, 150 sautés (dépendances lourdes absentes).
- `tsc` : aucune erreur propre aux fichiers touchés ; les autres non comparées à la base (types de Next et de `studio-rendu` absents ici).
- eslint des fichiers touchés, `regles-de-fer` (une règle non vérifiée, faute de sa liste), `zone-interdite` : verts.

## Rouge, à régler avant fusion
1. `facecam-animee/repli-telephone-video.test.ts` : `animation-pure.ts` (A-10a) importe `repli-telephone-video`,
   alors qu'un seul importeur est permis. Décision : déplacer la fonction employée, ou ajouter l'importeur à l'essai.
2. `facecam/sorts-animee.test.ts` : six fichiers d'A-10a, A-10b, A-10c, A-11b et D-06 sans ligne dans `docs/facecam/SORTS-ANIMEE.json`.
3. `facecam/modele-facecam.test.ts` : T2-c passe par `roleDuTour` ; l'essai cherche deux fois le texte
   `roleRegle("monteur", roleMonteurFacecam)`. Le réglage s'applique toujours ; attente à revoir.

Non fait : aucun écran vu dans un navigateur. Les cinq restes de `chaine.ts` sont à un autre lot.

## Fin : LOT-T9c, LOT-T1d et relectures 80 à 83
- Réunis : LOT-T9c (conflits : fiche de la vidéo et deux journaux, les deux apports gardés) et LOT-T1d.
- Corrigés : RELECTURE-83 (1), 82, 81 et 80. Déjà réglés avant cette session : cartes posées (83, 2 et 3), un seul écran « Mon style ».
- Essais face caméra, parcours, ceux qui lisent ou importent un fichier modifié, comparés à `d061ae10a` sur les fichiers
  rouges : un seul échec nouveau (deux actions de LOT-T9c absentes de `face-camera-parcours.test.tsx`), corrigé.
  Les autres rouges sortent aussi sur `d061ae10a`, dont les trois « Rouge, à régler avant fusion » ci-dessus.
- `comparer-echecs` reste rouge ; des fichiers sont entièrement sautés.
- Aligneur : 726 essais, 150 sautés. `tsc` : des erreurs restent, aucune dans un fichier qui diffère de `master`.
- eslint des fichiers corrigés : aucune erreur, deux avertissements. `regles-de-fer` : une règle non vérifiée, faute de sa liste.
- Hors des listes `pilotage/autorises` : `services/mon-style-facecam.ts`, essais `alertes-depart`, `ecrans-lot-t10b`,
  `fil-proposition`.
- Non fait : aucun écran vu dans un navigateur.
