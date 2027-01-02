# Allumer le face caméra

Pour la session qui allume. La règle et la liste sont dans `src/domaine/facecam-allumage.ts` ; un essai garde l'accord entre
cette page et la liste. L'écran et le chat écrivent par `ecrireReglageFacecam`, qui refuse d'allumer une clé réservée. **Le reste de la règle
(marches d'avant, preuves, capacités) n'est jugé par aucun code : la consulter à la main avant chaque allumage.**

## Règle commune

- Un seul réglage à la fois. Chaque allumage demande l'accord du propriétaire.
- Le premier est `facecam.coutNonBloquant` : tant qu'il est éteint, rien d'autre ne s'allume.
- Vérifier sur 3 prises de référence, puis 5 vraies vidéos ; comparer au palier précédent. Le réglage suivant attend la fin.
- On éteint si une vidéo échoue, si un mot est coupé, si le décalage entre son et image dépasse 40 ms, ou si le calcul
  s'allonge de plus de 50 %. Le coût n'éteint rien : il alerte.
- Éteindre n'est jamais refusé.
- Palier 1, essais : rien n'est publié.
- « Réservé » : jamais changé par l'écran ni par le chat.

## Palier 1, essais (rien n'est publié)

| Rang | Réglage | Quoi | Avant | Vérifier | Revenir |
|---|---|---|---|---|---|
| 1 | `facecam.coutNonBloquant` | Ne jamais bloquer une vidéo pour son coût. **Réservé.** | — | une vidéo au coût élevé est livrée avec une alerte, sans refus | éteindre le réglage |
| 2 | `facecam.executionSeparee` | Exécuter la fabrication à part. **Réservé.** | variable `STUDIO_ALIGNEUR_EXECUTION_SEPAREE` | le réglage seul n'a aucun effet, aucun code ne le lit : vérifier la variable STUDIO_ALIGNEUR_EXECUTION_SEPAREE = 1 et qu'une fabrication s'exécute à part | éteindre le réglage et retirer la variable du conteneur |
| 3 | `rendu.jetonCommun` | Partager un jeton de rendu commun. **Réservé.** | `facecam.executionSeparee` | deux rendus demandés ensemble passent l'un après l'autre | éteindre le réglage |
| 4 | `facecam.controlePlace` | Contrôler la place disponible. | `facecam.executionSeparee` ; variable `STUDIO_ALIGNEUR_COEFFICIENT_PLACE` ; preuve : coefficient de place mesuré | sans la variable STUDIO_ALIGNEUR_COEFFICIENT_PLACE, mesurée, le réglage ne fait rien ; une prise trop grosse est signalée avant le calcul | éteindre le réglage |
| 5 | `facecam.controleCommun` | Passer par le contrôle commun. | capacité `composition.son-livre` (rendu) | la vidéo finie porte son bilan de contrôle et son niveau sonore | éteindre le réglage ; une vidéo déjà contrôlée garde son bilan |
| 6 | `facecam.ecranUnique` | Réunir le face caméra sur un seul écran. | `facecam.controleCommun` ; preuve : parcours d'écran refait | le face caméra se fait d'un bout à l'autre sur un seul écran | éteindre le réglage |
| 7 | `facecam.arretClair` | Dire clairement pourquoi une fabrication s'arrête. | `facecam.ecranUnique` ; preuve : les trois boutons d'arrêt sont à l'écran | une fabrication arrêtée dit pourquoi et propose la suite | éteindre le réglage |
| 8 | `facecam.styleVerrouille` | Style verrouillé ; vide : style neutre. **Réservé.** | `facecam.controleCommun` | deux vidéos de suite gardent le style enregistré | vider le réglage : style neutre |
| 9 | `facecam.sousTitresMaison` | Utiliser les sous-titres maison. | `facecam.styleVerrouille` ; preuve : accord du propriétaire sur un extrait de 10 secondes | sous-titres lisibles et calés sur la parole | éteindre le réglage |
| 10 | `facecam.gardesVisage` | Protéger le visage à l'image. | `rendu.jetonCommun` ; capacité `image.gardes-visage` (aligneur) ; preuve : temps de calcul mesurés | le visage n'est jamais abîmé ; le temps de calcul reste dans la limite | éteindre le réglage |
| 11 | `facecam.avisLog` | Donner un avis sur une prise filmée en profil plat. | `facecam.ecranUnique` ; preuve : essai de 5 secondes filmé pour de vrai | une prise en profil plat est signalée sans bloquer ; une prise normale ne l'est pas | éteindre le réglage |
| 12 | `facecam.imagesClaude` | Images jointes aux demandes à Claude : « aucune » ou « masquees » (aussi X-01b). **Réservé.** | `facecam.controleCommun` ; preuve : masquage des visages essayé en vrai | seules des images au visage masqué partent ; aucune si le masquage échoue | remettre « aucune » |
| 13 | `facecam.recalculCoupes` | Recalculer les coupes. | `facecam.styleVerrouille` | un passage rétabli survit à un changement de rythme ; aucune ancienne vidéo refaite | éteindre le réglage |
| 15 | `facecam.relevesExploitation` | Tenir les relevés d'exploitation. | `rendu.jetonCommun` ; preuve : relevés d'exploitation livrés | les relevés se remplissent, sans texte dit ni adresse signée | éteindre le réglage |

## Palier 1, publiable

| Rang | Réglage | Quoi | Avant | Vérifier | Revenir |
|---|---|---|---|---|---|
| 1 | `facecam.zoneSureUnique` | Utiliser une seule zone sûre. | `facecam.sousTitresMaison` ; preuve : zone sûre des sous-titres en ligne | aucun texte sous les boutons des réseaux, dans les quatre formats | éteindre le réglage |
| 2 | `facecam.relanceAuto` | Relancer seul une fabrication. | — | une fabrication interrompue repart seule, une fois, sans doublon | éteindre le réglage |
| 3 | `facecam.avisPrise` | Donner un avis sur la prise. | — | une mauvaise prise reçoit un avis, sans blocage | éteindre le réglage |
| 4 | `facecam.hauteurUtile` | Tenir compte de la hauteur utile de l'image. | — | le cadrage tient compte de la hauteur utile de la prise | éteindre le réglage |
| 5 | `facecam.casLimites` | Traiter les cas limites. | — | les prises hors normes passent ou sont refusées avec une phrase claire | éteindre le réglage |
| 6 | `facecam.mouvementUni` | Unifier les mouvements. | — | les mouvements se ressemblent d'un plan à l'autre | éteindre le réglage |
| 7 | `facecam.monMateriel` | Matériel de tournage déclaré. | — | les conseils suivent le matériel déclaré | vider la liste |

## Palier 2

| Rang | Réglage | Quoi | Avant | Vérifier | Revenir |
|---|---|---|---|---|---|
| 1 | `facecam.renduSurPiste` | Faire le rendu à partir de la piste de montage. | — | une version animée sort identique à l'œil, faite depuis la piste (ne sert qu'aux animations) | éteindre le réglage |
| 2 | `facecam.animation.etape` | Faire des animations une étape à part. | — | les animations se refont sans refaire le montage | éteindre le réglage |
| 3 | `facecam.bruitages` | Poser des bruitages. | — | des bruitages discrets, jamais sur la parole | éteindre le réglage |
| 4 | `facecam.bruitagesVolume` | Volume des bruitages, en décibels, de -6 à +6. | — | le volume choisi s'entend, la voix reste devant | remettre 0 |
| 5 | `facecam.captures` | Utiliser des captures d'écran. | — | les captures montrées sont les bonnes, sans donnée à cacher | éteindre le réglage |
| 6 | `facecam.animation.incrustation` | Incruster les animations dans l'image. | — | l'animation ne cache ni le visage ni les sous-titres | éteindre le réglage |
| 7 | `facecam.chat.ordresHabillage` | Changer l'habillage depuis le chat. **Réservé.** | — | l'habillage demandé au chat est appliqué, le reste ne bouge pas | éteindre le réglage |
| 8 | `formats.masques` | Formats masqués. **Réservé.** | `facecam-animee` : seulement après `facecam.unifie` | les formats masqués ne sont plus proposés | vider la liste |
| 9 | `logosOutils.actif` | Montrer les logos des outils cités. | — | seuls les logos acceptés apparaissent, au bon moment | éteindre le réglage |
| 10 | `logosOutils.decisions` | Accord ou refus donné pour chaque logo d'outil, daté. | — | chaque accord ou refus est daté et respecté | vider la liste |
| 11 | `facecam.animation.exemples` | Proposer des exemples d'animation. | — | les exemples proposés correspondent à ce qui est dit | éteindre le réglage |
| 12 | `facecam.relectureDeuxPasses` | Relire le montage en deux passes. | — | la seconde passe corrige sans abîmer la première | éteindre le réglage |
| 13 | `facecam.compteRendu` | Montrer le compte rendu d'une vidéo. | — | le compte rendu dit ce qui a été fait et ce qui manque | éteindre le réglage |
| 14 | `facecam.apercuRapide` | Proposer un aperçu rapide. | — | l'aperçu ressemble à la vidéo finale | éteindre le réglage |
| 15 | `facecam.bilanImage` | Rendre un bilan de l'image. | — | le bilan de l'image correspond à ce qu'on voit | éteindre le réglage |
| 16 | `facecam.chat.ordresMontage` | Changer le montage depuis le chat. **Réservé.** | — | le montage demandé au chat est appliqué, le reste ne bouge pas | éteindre le réglage |
| 17 | `habillage.finDeMarque` | Terminer par la fin de marque. | — | la fin de marque est là, sans couper la dernière phrase | éteindre le réglage |
| 18 | `facecam.listeVersions` | Montrer la liste des versions. | — | chaque version listée s'ouvre et se rejoue | éteindre le réglage |
| 19 | `facecam.expliquer.ecranEnGrand` | Expliquer en montrant l'écran en grand. | — | l'écran montré en grand reste lisible | éteindre le réglage |
| 20 | `facecam.expliquer.captureTelephone` | Expliquer avec une capture de téléphone. | — | la capture de téléphone est lisible et bien placée | éteindre le réglage |
| 21 | `facecam.expliquer.jaugeChiffre` | Expliquer un chiffre avec une jauge. | — | la jauge montre le chiffre dit, pas un autre | éteindre le réglage |
| 22 | `facecam.rythmeControle` | Contrôler le rythme du montage. | — | un passage trop lent ou trop haché est signalé | éteindre le réglage |
| 23 | `facecam.cartesIvoire` | Mettre les cartes au-dessus de la personne en ivoire. | — | les cartes sont ivoire et lisibles ; à n'allumer qu'une fois tous les modèles couverts | éteindre le réglage |

## Palier 3

| Rang | Réglage | Quoi | Avant | Vérifier | Revenir |
|---|---|---|---|---|---|
| 1 | `facecam.passeParMorceaux` | Traiter l'image par morceaux. | — | aucune coupure ni saut aux jointures des morceaux | éteindre le réglage |
| 2 | `facecam.texteDerriere` | Permettre le texte derrière la personne filmée. | — | le texte passe derrière la personne filmée sans bord sale | éteindre le réglage |
| 3 | `facecam.vosMots` | Utiliser votre vocabulaire. | — | les mots de votre liste sont bien écrits | éteindre le réglage |
| 4 | `facecam.vosMots.liste` | Votre liste de mots, privée. | — | la liste reste privée | vider la liste |
| 5 | `facecam.animation.temoin` | Montrer une animation témoin. | — | l'animation témoin est conforme avant la fabrication entière | éteindre le réglage |
| 6 | `facecam.chat.confirmation` | Demander une confirmation dans le chat. **Réservé.** | `facecam.ecranUnique`, `facecam.chat.ordresMontage` | le chat demande confirmation avant d'agir | éteindre le réglage |
| 7 | `facecam.ouvertureForte` | Soigner l'ouverture de la vidéo. | — | les premières secondes restent fidèles à ce qui est dit | éteindre le réglage |
| 8 | `facecam.styleApprend` | Laisser le style apprendre des choix faits. | — | le style ne retient que les choix faits par vous | éteindre le réglage |
| 9 | `facecam.unifie` | Utiliser le parcours face caméra unifié. **Réservé.** | `facecam.controleCommun`, `facecam.styleVerrouille`, `facecam.renduSurPiste`, `facecam.animation.etape`, `facecam.chat.confirmation` ; capacité `aligner.modele` (aligneur) | les anciennes et les nouvelles vidéos s'ouvrent dans le parcours unique | éteindre le réglage |

## Le dernier palier, pas à pas

Pour aller vers un seul générateur « Face caméra ». Une marche à la fois, avec les prises et les vidéos de la règle commune.
Quand éteindre : les cas de la règle commune. Pour revenir : éteindre le réglage, sans remise en ligne. Un réglage déjà
allumé n'est pas rallumé. **Une vidéo ancienne garde son réglage d'origine.**

La cadence est un champ du style (`sortie.cadence`, voir la dernière partie) : elle se règle après le style et se vérifie à la main.

Avant chaque marche, demander au propriétaire la phrase écrite ici, après lui avoir montré une vraie vidéo.

1. **Contrôle commun** : allumer `facecam.controleCommun`. Regarder le bilan de contrôle et le niveau sonore. Revenir : éteindre.
   « Puis-je allumer le contrôle commun ? »
2. **Style** : allumer `facecam.styleVerrouille`. Regarder que deux vidéos de suite gardent le même style. Revenir : vider le réglage.
   « Puis-je verrouiller ce style ? »
3. **Rendu sur piste** : allumer `facecam.renduSurPiste`. Regarder qu'une version animée sort identique à l'œil. Revenir : éteindre.
   « Puis-je allumer le rendu sur la piste ? »
4. **Animations à part** : allumer `facecam.animation.etape`. Regarder qu'une animation se refait sans refaire le montage. Revenir : éteindre.
   « Puis-je faire des animations une étape à part ? »
5. **Confirmation dans le chat** : `facecam.ecranUnique` et `facecam.chat.ordresMontage` d'abord, puis `facecam.chat.confirmation`.
   Regarder que le chat demande avant d'agir. Revenir : éteindre. « Puis-je allumer la confirmation dans le chat ? »
6. **Générateur unique** : allumer `facecam.unifie`. Regarder le calage des sous-titres (il change avec ce réglage) et l'ouverture
   d'une vidéo ancienne puis d'une neuve. Revenir : éteindre. « Puis-je faire de Face caméra le seul générateur ? »
7. **Ancien format masqué** : ajouter `facecam-animee` à `formats.masques`. Regarder qu'il n'est plus proposé et que les anciennes
   vidéos s'ouvrent. Revenir : le retirer de la liste. « Puis-je retirer l'ancien format animé du menu ? »

Retour complet, dans l'ordre inverse : retirer `facecam-animee` de la liste, éteindre `facecam.unifie`, puis le reste si besoin.

## Palier 4

| Rang | Réglage | Quoi | Avant | Vérifier | Revenir |
|---|---|---|---|---|---|
| 1 | `facecam.imagesInternet` | Permettre des images prises sur internet. | — | chaque image a une source et un droit d'usage connus | éteindre le réglage |
| 2 | `facecam.retours` | Recueillir les retours sur une vidéo. | — | les retours s'enregistrent sur la bonne vidéo | éteindre le réglage |
| 3 | `facecam.remarques.*` | Remarques gardées. | — | les remarques sont gardées et relisibles | vider le réglage |
| 4 | `facecam.extraitsCourts` | Proposer des extraits courts. | — | les extraits proposés se comprennent seuls | éteindre le réglage |

## Hors palier

| Rang | Réglage | Quoi | Avant | Vérifier | Revenir |
|---|---|---|---|---|---|
| 1 | `facecam.suppressionComplete` | Effacer tout ce qui tient à une vidéo supprimée. **Réservé.** | — | production seulement, sur accord à part, jamais sur un poste relié au vrai stockage | éteindre le réglage |
| 2 | `facecam.gardeJours.*` | Nombre de jours de conservation ; vide : rien n'est effacé. | — | durée de conservation choisie par le propriétaire | vider le réglage : rien n'est effacé |
| 3 | `facecam.seuilAlerteCentimes` | Seuil d'alerte sur le coût d'une vidéo, en centimes ; jamais un refus. | — | seuil d'alerte réglé à la main, jamais un refus | remettre la valeur par défaut |
| 4 | `facecam.modele.*` | Modèle choisi pour un rôle. **Réservé.** | — | choix d'un modèle pour un rôle, hors calendrier | vider le réglage |
| 5 | `facecam.effort.*` | Niveau d'effort choisi pour un rôle. **Réservé.** | — | choix d'un niveau d'effort pour un rôle, hors calendrier | vider le réglage |
| 6 | `facecam.animation.sceneOriginale` | Permettre une scène animée originale. | `facecam.animation.etape`, `facecam.renduSurPiste` ; capacité `facecam-animation.scene` (rendu) | oui exprès du propriétaire, planche de la scène vue, hors calendrier | éteindre le réglage |
| 7 | `facecam.aligneur.reel` | Monter réellement la vidéo face caméra. | — | inchangé | remettre la valeur d'avant |
| 8 | `facecamAnimee.calageAuMot` | Caler les animations sur le début du mot dit. | — | inchangé | remettre la valeur d'avant |
| 9 | `facecamAnimee.finDouce` | Terminer le montage en douceur. | — | inchangé | remettre la valeur d'avant |
| 10 | `facecamAnimee.garderMaster` | Garder la vidéo maîtresse. | — | inchangé | remettre la valeur d'avant |
| 11 | `planScenes.facecam` | Suivre un plan de scènes (face caméra). | — | inchangé | remettre la valeur d'avant |
| 12 | `planScenes.facecamAnimee` | Suivre un plan de scènes (face caméra animée). | — | inchangé | remettre la valeur d'avant |
| 13 | `planScenes.facecamDessin` | Adapter le dessin du plan de scènes au face caméra. | — | inchangé | remettre la valeur d'avant |
| 14 | `rythmeVideo.facecam` | Rythme du montage (face caméra). | — | inchangé | remettre la valeur d'avant |
| 15 | `rythmeVideo.facecam-animee` | Rythme du montage (face caméra animée). | — | inchangé | remettre la valeur d'avant |
| 16 | `dosageMotion.actif` | Permettre de doser l'animation. | — | inchangé | remettre la valeur d'avant |
| 17 | `retoucheChat.facecamAnimee` | Retoucher la face caméra animée depuis le chat. | — | inchangé | remettre la valeur d'avant |
| 18 | `retoucheChat.facecamAnimeeLecteur` | Lire les demandes du chat sur la face caméra animée. | — | inchangé | remettre la valeur d'avant |
| 19 | `facecam.multicamera` | Multicaméra du face caméra. | — | inchangé | remettre la valeur d'avant |
| 20 | `facecam.decorIa` | Décor fabriqué par IA. | — | inchangé | remettre la valeur d'avant |
| 21 | `facecam.effetRealiste` | Effets réalistes. | — | inchangé | remettre la valeur d'avant |
| 22 | `facecamAnimee.ameliorerPrise` | Retoucher l'image de la prise. | — | inchangé | remettre la valeur d'avant |
| 23 | `facecamAnimee.accordEssaiReel` | Accord pour un essai réel. | — | inchangé | remettre la valeur d'avant |
| 24 | `facecamAnimee.extraitsMaison` | Utiliser les extraits maison. | — | inchangé | remettre la valeur d'avant |
| 25 | `facecamAnimee.telephoneVideo` | Montrer une vidéo dans un téléphone. | — | inchangé | remettre la valeur d'avant |
| 26 | `facecamAnimee.zoomGratuit` | Zoomer par simple recadrage. | — | inchangé | remettre la valeur d'avant |
| 27 | `facecam.habitudes` | Habitudes retenues par le monteur. | — | inchangé | remettre la valeur d'avant |
| 28 | `facecam.look` | Réglages d'image gardés d'une vidéo à l'autre. | — | inchangé | remettre la valeur d'avant |
| 29 | `facecam.plafondVersionUsd` | Plafond du monteur pour une version. | — | inchangé | remettre la valeur d'avant |
| 30 | `facecamAnimee.plafondVideosUsd` | Plafond du contrôle des vidéos d'illustration. | — | inchangé | remettre la valeur d'avant |
| 31 | `facecamAnimee.plafondClaudeUsd` | Plafond Claude d'une vidéo face caméra animée. | — | inchangé | remettre la valeur d'avant |
| 32 | `dosageMotion.defauts` | Dosage de l'animation proposé par générateur. | — | inchangé | remettre la valeur d'avant |
| 33 | `facecam.fil.*` | Fil des échanges avec le monteur, par vidéo. | — | inchangé | remettre la valeur d'avant |
| 34 | `facecam.effetsRealistes.*` | Effets réalistes déjà fabriqués, par vidéo. | — | inchangé | remettre la valeur d'avant |
| 35 | `facecam.attentesMontage` | Vidéos qui attendent leur montage : raison et prochain essai. | — | mémoire tenue par le studio, jamais réglée à la main | éteindre facecam.relanceAuto : elle n'est plus lue |

## Champs du style et variables de conteneur

Ce ne sont pas des réglages du registre : la fonction ne les juge pas, la capacité se vérifie à la main. Même règle, un à la fois.

| Champ | Avant | Capacité | Revenir |
|---|---|---|---|
| `animation.parMinute` | rien | — | remettre la valeur d'avant |
| `coupes.coupeAuCreux` | rien | — | remettre la valeur d'avant |
| `coupes.rythmeCoupes` | coupes.coupeAuCreux | — | remettre la valeur d'avant |
| `coupes.fauxPositifs` | coupes.rythmeCoupes | — | remettre la valeur d'avant |
| `coupes.niveauxDeConfiance` | écoute de trois vraies prises | — | remettre la valeur d'avant |
| `son.profilSon` | écoute des profils par le propriétaire | `son.profil` (aligneur), `son.profils` (aligneur) | remettre la valeur d'avant |
| `plans.agrandissementMaxPct` | accord du propriétaire sur un extrait | — | remettre la valeur d'avant |
| `sortie.cadence` | comparaison de deux extraits sur téléphone | — | remettre la valeur d'avant |
| `visage.retoucheActive` | accord du propriétaire sur un extrait | `image.retouche` (aligneur), `image.peau-cible` (aligneur) | remettre la valeur d'avant |
| `visage.stabiliserLumiere` | temps de calcul mesuré et prise en extérieur | — | remettre la valeur d'avant |
| `coupes.aligneur = sans` | obligatoire avant toute publication | `aligner.modele` (aligneur) | remettre la valeur d'avant |
| `STUDIO_ALIGNEUR_APPLE_LOG` | un vrai fichier en Apple Log | `image.apple-log` (aligneur) | remettre la valeur d'avant |
