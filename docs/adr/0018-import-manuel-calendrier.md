# ADR-0018 · Import manuel dans le calendrier : un contenu déjà fait, programmé en un geste

- Statut : acceptée (le fondateur a dit de décider selon les recommandations du rapport d'audit)
- Date : 2026-12-04
- Chantier : calendrier, import manuel, fiche CAL-IMPORT-LOT-0 (décisions écrites, aucun code)
- Liens : ADR-0001, ADR-0003, ADR-0004 (D10), ADR-0010, ADR-0015

> Note de numérotation : 0018 était libre sur `master` et dans les PR ouvertes à la rédaction (0017 est pris par la PR « replanifier »).

## Contexte

Le propriétaire veut déposer dans le calendrier un contenu **déjà fait** (image, infographie fixe ou animée, carrousel en images ou en PDF, vidéo, Reel, Short, story), choisir le réseau (LinkedIn, Instagram, Facebook, TikTok, Pinterest, YouTube), la date et l'heure, écrire le texte (ou le faire proposer) et le premier commentaire quand le réseau le permet. La publication doit ensuite être **programmée toute seule** chez Zernio, au bon format.

Le fournisseur Zernio sait déjà presque tout produire (`src/fournisseurs/publication/zernio-corps.ts:131-137,169-201,207-215,250-336`). Le manque est entre le formulaire d'ajout et le chemin d'envoi : **rien de ce qu'on importe aujourd'hui ne part**. Cette ADR fixe les onze décisions qui permettent de combler ce manque sans second chemin d'envoi. Elle ne contient que du texte : aucun interrupteur n'est allumé, aucun appel réel n'est fait.

Preuves des manques (rapport d'audit, section 3) :

- **B1, bloquant.** Le fichier déposé devient `visuelId` ou `videoId`, mais c'est l'identifiant d'un fichier, pas d'un visuel ni d'une vidéo : à l'envoi, « fichier absent » ou « visuel non validé ». `src/components/calendrier/DepotMedia.tsx:43-44` ; `src/services/envoi-visuel-creneau.ts:57,69-70` ; `src/services/publications.ts:1366`.
- **B2, bloquant.** Toute vidéo d'un créneau est écartée du tour d'envoi ; TikTok et YouTube ne sont pas des réseaux d'envoi de visuel. `src/services/branchement-envoi-calendrier.ts:245-250` ; `src/domaine/reseaux-visuel-envoi.ts:12`.
- **B3, bloquant.** Après l'ajout, le créneau est « propose » : un second geste (valider) est nécessaire. `src/app/(studio)/calendrier/actions/ajouter.ts:5,118-126`.
- **B4, bloquant.** Un seul fichier par dépôt : pas de carrousel en images. `DepotMedia.tsx:67`.
- **B5.** Premier commentaire écrit sans texte : perdu ; écrit pour YouTube, Pinterest ou une story : bloque l'envoi plus tard. `ajouter.ts:125` ; `src/components/calendrier/AjouterEntree.tsx:90` ; `ProposerTexte.tsx:93` ; `publications.ts:1362`.
- **B6.** Pas de texte alternatif demandé, alors qu'Instagram et Facebook refusent des images sans lui. `envoi-visuel-creneau.ts:74-78` ; `zernio-corps.ts:196-198`.
- **B7.** Durée, ratio et dimensions jamais mesurés : l'écart n'apparaît qu'à l'envoi, des jours plus tard. `DepotMedia.tsx:40,59` ; `src/domaine/calendrier/formats-media.ts:70`.
- **B8.** Format vérifié pour le premier réseau coché seulement ; fichier envoyé au stockage une fois par réseau. `AjouterEntree.tsx:151,87`.
- **B9.** Pas de choix Reel, Short ou Story ; le type « image » est passé comme « vidéo ». `AjouterEntree.tsx:140-152`.
- **B10.** LinkedIn reçoit toujours un PDF. `publications.ts:1401`.
- **B11.** Accord TikTok, confidentialité et réglages YouTube Shorts jamais demandés. `zernio-corps.ts:281-287,321-336`.
- **B12.** Pinterest absent du formulaire ; titre, lien du site, tableau jamais demandés. `AjouterEntree.tsx:119` ; `zernio-corps.ts:304-320`.
- **B13.** Instagram refuse le PNG sans proposer de conversion ; Pinterest refuse la vidéo alors que l'épingle vidéo existe. `formats-media.ts:27,33`.
- **B14.** Ni la fenêtre de 6 jours ni la marge de 30 min ne sont dites. `src/domaine/fenetre-creation-envoi.ts:2` ; `src/services/valider-entree.ts:19`.
- **B15.** Le chemin vidéo ne transmet ni « story » ni format et durée pour Instagram. `publications.ts:1073`.

## Décision

Toutes les décisions ci-dessous sont **acceptées**.

**D1 · « Programmer » vaut validation du fondateur.** Le bouton principal « Programmer » fait l'ajout et la validation en un seul geste (session connectée) ; le bouton secondaire « Garder en proposé » ne valide pas. C'est le geste daté du fondateur, sur un contenu qu'il a fait lui-même. Les interrupteurs d'envoi ne changent pas : fermés, rien ne part et l'écran le dit. (Corrige B3.)

**D2 · Les fichiers déposés deviennent un vrai contenu du Studio.** Un `Visuel` marqué `importe` (rendu = les images ou le PDF déposés, statut « valide »), ou une `Video` importée par le service existant (`src/services/import-video-externe.ts:39`). Jamais un second chemin d'envoi : le chemin existant garde ses protections (anti-doublon, brouillon puis promotion, retrait). (Corrige B1, B4.)

**D3 · Les vidéos importées par ce formulaire sortent de l'exclusion du tour d'envoi, elles seules.** Condition cumulée : créneau `manuel-…`, vidéo `origineVideo: "importee"`, validée par une session, jamais par l'usine. Toute autre vidéo reste écartée avec la même phrase. Le lot qui le code porte `sensible-a-fusionner`. (Corrige B2, B15.)

**D4 · PDF sur Instagram ou Facebook : non en V1.** Message à l'écran : « Instagram veut des images : déposez les pages en JPG. »

**D5 · YouTube vidéo longue et carrousel photo TikTok : hors V1.** Pastille grisée « pas encore possible ». Un lot facultatif plus tard, dans `src/fournisseurs/**` (relecture Opus obligatoire), après la fusion de la PR « replanifier » du client Zernio.

**D6 · PNG pour Instagram : conversion JPEG dans le navigateur** (canvas, qualité 0,92), sans nouvelle dépendance. Le PNG n'est plus « refusé » mais « à convertir ». (Corrige B13.)

**D7 · Texte alternatif des images : proposé automatiquement** (titre ou description), modifiable dans un volet replié « Texte pour malvoyants ». Obligatoire avant « Programmer » sur Instagram, Facebook et Pinterest. (Corrige B6.)

**D8 · Texte vide au clic sur « Programmer » : proposer le texte du réseau à la place** et demander de le relire ; le bouton devient « Programmer avec ce texte ». Jamais d'envoi d'un texte non vu. (Corrige B5 pour le texte vide.)

**D9 · Accord TikTok : case cochée à l'import, pour cette publication seulement**, gardée sur le créneau (le champ `consentementTiktok` existe déjà : `src/services/envoi-depuis-creneau.ts:50`). Niveau de confidentialité choisi à l'import, jamais déduit. (Corrige B11.)

**D10 · Story : case « Story » visible seulement pour Instagram et Facebook**, et elle suit l'interrupteur des stories (`storiesActives`). Une story n'a pas de premier commentaire. (Corrige B9.)

**D11 · Un fichier, plusieurs réseaux : le fichier est envoyé une seule fois au stockage**, puis rattaché à chaque créneau. (Corrige B8.)

**Règles communes aux lots qui en découlent.** Le contrôle de format est refait côté serveur (ne jamais croire un identifiant venu du navigateur sans le relire par `fichiersEnvoyes`). Les mesures manquantes (durée, ratio, nombre d'images, B7) sont lues dans le navigateur puis contrôlées avant « Programmer ». Le premier commentaire n'est proposé que là où Zernio le transmet : LinkedIn, Instagram, Facebook (`zernio-corps.ts:141-143`) ; pas sur TikTok, YouTube, Pinterest ni en story. La date de départ chez le diffuseur (brouillon 6 jours avant, promotion au moins 30 min avant) est dite à l'écran (B14).

## Liens avec les autres ADR

- **ADR-0001 (source d'une publication : vidéo ou visuel).** Inchangée : un contenu importé est une vraie `Video` ou un vrai `Visuel`, donc une source existante. D2 évite l'entité « publication importée » que l'ADR-0001 avait écartée.
- **ADR-0003 (PUT de promotion).** Inchangée : le contenu importé suit le même chemin, brouillon au plus tôt 6 jours avant (`fenetre-creation-envoi.ts:2`), puis promotion. Aucune autre modification chez Zernio.
- **ADR-0004, D10 (médias et formats).** Les formats de Zernio sont respectés tels quels (PDF LinkedIn 100 Mo et titre exigé, texte alternatif 125 signes, Reel Facebook 9:16 de 3 à 60 s). Écart à lever par le lot 1 : D10 écrit « 10 images au plus sur Instagram et Facebook » ; le code porte 20 pour Instagram (`zernio-corps.ts:27,193-201`). Le lot 1 reprendra la valeur du code (`IMAGES_MAX`) comme source unique et signalera l'écart, sans modifier l'ADR-0004 ici.
- **ADR-0010 (calendrier propre au Studio).** « Rien ne part sans validation » reste vrai : D1 fait de « Programmer » la validation datée du fondateur, et D3 interdit qu'une vidéo de l'usine soit libérée par ce biais. À noter : l'ADR-0010 est encore au statut « brouillon ».
- **ADR-0015 (Pinterest).** L'épingle importée réutilise la création d'épingle du lot d'épingles (`src/services/epingles/import-lot.ts:283`) et ses règles (titre, lien du site, tableau explicite, image ou vidéo 9:16). Aucun amendement de l'ADR-0015.

## Conséquences

- Positives
  - Un contenu fait ailleurs se programme en un geste, au bon format, avec ses contrôles dits avant l'envoi et non des jours plus tard.
  - Un seul chemin d'envoi : anti-doublon, promotion et retrait gardent leurs protections.
  - Aucun lot de la V1 ne touche `src/fournisseurs/**` : le fournisseur sait déjà produire tous les corps nécessaires.
  - Aucun interrupteur n'est ouvert par cette ADR ni par ses lots : fermés, rien ne part.
- Négatives
  - Deux lots touchent l'envoi (visuel importé, vidéo importée) : `sensible-a-fusionner`.
  - Le modèle `Visuel` gagne un champ optionnel `importe` (copié dans l'image de rendu, sans effet sur le rendu).
  - Hors V1 : YouTube vidéo longue, carrousel photo TikTok, PDF sur Instagram ou Facebook (dits à l'écran).
  - Valider d'un clic est plus rapide, donc moins protecteur : le garde-fou est le geste volontaire du fondateur et les interrupteurs fermés par défaut.

## Alternatives écartées

- **Un second chemin d'envoi pour les imports** : double l'anti-doublon et la synchro, risque de divergence ; écartée (D2).
- **Garder deux gestes (ajouter, puis valider ailleurs)** : contraire à « programmé automatiquement » ; écartée (D1). Le choix « Garder en proposé » reste offert.
- **Libérer toutes les vidéos du tour d'envoi** : une vidéo de l'usine partirait sans validation ; écartée (D3).
- **PDF accepté sur Instagram et Facebook** : non supporté par le fournisseur ; écartée (D4).
- **Envoyer un texte vide ou non relu** : écartée (D8).
- **Accord TikTok mémorisé une fois pour toutes** : l'accord se donne par publication ; écartée (D9).
- **Bibliothèque externe de conversion d'image** : une dépendance de plus sans besoin ; écartée (D6).

## Tests qui la prouvent

Dans les lots suivants (aucun test dans cette PR) : une règle pure par case de la matrice type × réseau (lot 1) ; mesures et conversion PNG → JPEG avec doublures (lot 2) ; création du contenu importé, rejeu sans doublon, fichier d'une autre entité refusé (lot 3) ; corps envoyé par réseau avec client Zernio doublé, porte fermée = zéro appel (lots 4 et 5) ; vidéo importée → brouillon puis promotion, vidéo de l'usine toujours écartée, TikTok sans accord refusé avant le réseau (lot 5) ; dépôt multi-fichiers sans double envoi (lot 6) ; premier commentaire absent là où il n'existe pas (lot 7) ; « Garder en proposé », date trop proche, interrupteurs fermés (lot 8) ; scénarios d'écran sur téléphone et bureau, Studio en simulation (lots 9 et 10).

## Points laissés ouverts

- Essai réel (geste du fondateur, hors routine) : un contenu par réseau, date à J+5 à 23:00, vérification chez Zernio du ratio, du nombre d'images, de la story, du Reel et du premier commentaire, puis retrait et vérification de la disparition. À faire une fois les lots 0 à 9 fusionnés et les interrupteurs ouverts par le fondateur.
- Les lots 8 et 9 attendent la fusion de la PR du formulaire d'ajout (#2104).
- Le lot facultatif de D5 attend la PR « replanifier » du client Zernio.
