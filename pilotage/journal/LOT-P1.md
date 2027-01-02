# LOT-P1 · secondes parties, chat

Branche partie de `usine/LOT-N`, avec `usine/LOT-AN3` réunie (deux conflits : `FenetreTelephone.tsx`, les deux
comportements gardés ; empreintes des compositions régénérées). Tous les réglages restent éteints.

## Fait
- D-24c, étapes 4 à 6 : « relis la vidéo », logos, seuil, avant / après (`facecam.chat.ordresMontage`).
- X-33b, seconde : le choix refait la vidéo, titre de trois secondes, chaîne et recalcul, réponse du chat.
- X-38, côté chat : la recherche d'extraits par message ; aucune vidéo créée.
- X-25b, côté chat : les phrases cherchent ; `poserImageAcceptee` pose l'image acceptée.
- D-23b, étape 4 : retrait, déplacement, ajout, remise d'une animation par message.
- `appliquer.ts` perdait la phrase passée au début à la première opération du monteur : corrigé.

## À brancher, hors de ce lot
- `actions-images.ts` : après un « oui », appeler `poserImageAcceptee(videoId, imageId, instantSec)`. Sans cet appel,
  aucune image n'entre dans la vidéo. `facecam-branchements.ts` doit aussi ajouter `imagesAcceptees` à la liste des
  captures envoyée au rendu, et le compte rendu sa ligne.
- D-23b : la chaîne ne garde pas encore de bloc d'animations (A-10a) et ne rejoue pas les retouches (A-11b). Tant que
  les deux ne sont pas branchées, ne pas allumer `facecam.animation.etape` avec `facecam.chat.ordresHabillage` :
  le chat annoncerait un retrait sans effet. Recaler `deplacer.mot` avant de rejouer.
- D-24c : la marque de relecture est ôtée par les demandes du monteur ; les autres chemins qui recopient les entrées
  (`lancerRetouche` appelé ailleurs) ne l'ôtent pas : une telle retouche relirait de nouveau.
- `raccords.ts` (`entreesAvecLivraison`) ne recopie pas la phrase passée au début dans les entrées de la VIDÉO ;
  les retouches partent des entrées de la version, qui la gardent.

## Écarts aux feuilles
- X-33b : « pas de titre » est dit dans la réponse, pas dans le compte rendu. Une ouverture déjà choisie puis
  remplacée reprend la porte ordinaire : aucune consigne, donc pas de bouton « Annuler » (« annule » rend la version
  d'avant). Même chose pour les animations.
- D-24c, étape 8 : la ligne « Relue avant vous » existait déjà (D-15) ; le compte rendu n'est pas touché. Les éléments
  demandés puis retirés n'y sont pas dits à part.
- X-25b : « à quel instant » n'est pas connu du chat ; seule la carte de l'image peut le donner.

## Non essayé
Aucun écran regardé ; aucune vraie prise, aucun vrai modèle ; le saut d'image et de son à la fin de la phrase.
