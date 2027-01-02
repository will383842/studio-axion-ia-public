# LOT-O · réunion des animations et des secondes parties

Branche partie de `usine/LOT-N`. Tous les réglages restent éteints. Aucun appel réel, aucun rendu réel, aucun écran regardé.

## Réuni, dans l'ordre
`usine/LOT-AN2`, `LOT-AN3`, `LOT-AN4`, `LOT-P1`, `LOT-P2`.

| Réunion | Conflits | Gardé |
|---|---|---|
| AN2 | `garde-prise.ts`, `declinaisons.ts`, `index.ts`, `fabrication.ts`, journal A-12 | les deux côtés |
| AN3 | `FenetreTelephone.tsx`, empreintes | textes variables et mode uni ; empreintes régénérées |
| AN4 | `demande-animation.ts`, `capacites.ts`, `niveau-livre.test.ts` | formats et captures ; `VERSION` reste 7 (aucune image 7 construite depuis ces branches) |
| P1 | aucun | |
| P2 | `CarteImageInternet.tsx`, empreintes | « La mettre à l'instant du lecteur » et « Réessayer » |

Le champ `bruitages` de la demande, perdu à la réunion d'AN4, a été vu par `tsc`, rendu, puis retiré avec D-11 (demande muette).

## RELECTURE-87
`geometrie-formats.ts` au registre (régénéré) ; `viser` rend `null` ; chiffre ajouté au chat adapté à la face caméra (et jauge
sur quatre mots, sinon toujours refusée) ; `disposer` avant le partage ; `remplacerModele` ne croise plus une voisine ;
`raisonRefusAllumage(..., "ecran" | "chat")` appelle `estReservee` ; journaux corrigés (captures d'écran, A-11b).
Limite : aucune porte de l'écran ni du chat n'allume aujourd'hui un réglage `facecam.*` : ce troisième argument n'a pas d'appelant.

## « À brancher » de LOT-P1
- Une seule pose d'image : avec « Lancer », la carte passe par `poserImageAcceptee`.
- D-23b : le bloc était gardé et les retouches rejouées (AN2) ; chaque retouche n'est plus jouée qu'une fois, avant le recalage
  des coupes (`rejouees`), et « remets-la » retrouve les retirées d'une version à l'autre (`retirees`).

## Branché (commande avec la marque d'animation seulement)
- D-06 : `choisirAnimations` remplace le réalisateur ; noms des personnages interdits à l'écran ; en panne, plan des règles
  avec sa réserve.
- D-08 : marque `incrustation` (`facecam.animation.incrustation`).
- D-10 : marque `captures` (`facecam.captures`), capacité de rendu vérifiée, lignes au bilan.
- D-11 : `facecamBruitages` (`facecam.bruitages`), sons au mixage du 9:16 et des formats animés, ligne au bilan.
- D-14 : exemples dans la consigne (`facecam.animation.exemples`).

## Pas fait
- X-37 : rien à brancher ici, `lancerApercu` n'existe pas dans le code ; `plaquetteTemoin`, `plansDuTemoin`, `remplacerModele`
  restent sans appelant. La page ne passe pas de témoin à la barre.
- D-06 : la première réponse de Claude n'est pas rangée avant le second appel (un redémarrage entre les deux repaie) ;
  étapes 8, 9 et 11 et essai réel payant non faits.
- D-08 : étapes 6 à 8 (autres formats en plein écran, planches, mesures).
- D-10 : niveau « Aucune » sans ligne au bilan ; étapes qui se cochent ; fiche non allumée (`actif: false`).
- D-11 : les sons du monteur et des effets ne vont toujours pas aux autres formats (comme avant) ; mélange non mesuré.
- Image `studio-rendu` à reconstruire avant le site.

## Fichiers hors listes (`pilotage/autorises`)
- D-23b (aucune liste) : `monteur/ordres-animation.ts` et son essai.
- X-25b (aucune liste) : `services/pose-image-facecam.ts`, `tests/facecam/image-internet-montage.test.ts`.
- LOT-O : `tests/facecam/lot-o-branchements.test.ts`, `tests/facecam/lot-o-service.test.ts`, ce journal.
- Les journaux D-20c, D-20d, D-25, X-14, X-19a, X-22d, X-36, X-43 : une ligne corrigée chacun.

## Essais et contrôles
- Suite vitest en 12 parties (les parties 8 et 12 relancées avec une limite plus longue). Échecs hors
  `scripts/echecs-connus.json`, rejoués sur `master`, puis sur `LOT-N` et sur chaque branche réunie :
  - déjà rouges sur `master` ou sur `LOT-N` : la plupart (dont le recensement des interrupteurs et la liste des actions) ;
  - déjà rouges sur une branche réunie : `cartes-ivoire-dessin` (29, sur LOT-P2), `stop-s6-garde` (2, sur AN3 et P1) ;
  - venus de la réunion, corrigés ensuite : `garde-composants-clients` (un composant client tirait la chaîne ; la
    constante est dans `arret-clair-brique.ts`) et un mauvais exemple de D-14 qui se chevauchait depuis la règle `C5` ;
  - `registre-v4-repli-lot6` (4) : vert sur une copie propre du même commit, rouge dans le dossier de travail (remotion).
  La suite entière n'a pas été rejouée après ces deux corrections, seulement les essais des fichiers touchés.
- `tsc` final (paquets de `studio-rendu` installés) : des erreurs restent dans le dépôt ; une seule ligne absente du relevé
  de `LOT-N` (fait avant cette installation) : `tests/studio-rendu/scenes-sans-voix.test.tsx` (TS7016, déclaration manquante),
  fichier que mes commits ne touchent pas.
- Hors listes en plus : `arret-clair.ts`, `arret-clair-brique.ts`, `BoutonMontageComplet.tsx`,
  `choix-animations-exemples.ts` (liste D-14 à vérifier).
