<!-- Généré par scripts/bibliotheque-video/fiche.ts ; ne pas modifier à la main. Relancer : npx tsx scripts/bibliotheque-video/fiche.ts -->

# Bibliothèque vidéo : la fiche

Document généré à partir du code. Il montre ce que la bibliothèque sait faire, ce que chaque format a le droit d'utiliser, les réglages et la profondeur des mémoires.

## 1. Les capacités

Le catalogue compte 126 capacités. L'état dit où elle en est : prod (déjà utilisée), demande (sur demande), eteint, coulisse (préparée, pas visible), absent, prevu.

| Capacité | État | Chantier | Décision | Note |
|---|---|---|---|---|
| `texte.mot-dit-accent` | prod | — |  |  |
| `texte.sous-titres-v4` | prod | — | rendu validé | v4 seule |
| `texte.surlignage-marqueur` | eteint | 2 (U5, U5bis, U6) | S1, Q3 |  |
| `texte.style-varie` | eteint | 2 (U5bis, U12) | S2, Q3 |  |
| `texte.pastille-axion` | coulisse | 2 (U13, U14) | S3, Q2 |  |
| `texte.pave` | eteint | 2 (U7a, U7b) | Q2 |  |
| `texte.nom-outil` | eteint | 2 (U8) | texte seul |  |
| `texte.nom-outil-autonome` | eteint | 2 (U9) | V3, Q1 |  |
| `texte.bandeau-nom` | eteint | 2 (U10, U11) | bandeau autorisé |  |
| `texte.repere-epaule` | eteint | 2 (U18) | V1, Q1, Q2 |  |
| `texte.sortie-animee` | eteint | 2 (U19) | AM-08 |  |
| `texte.escalier` | eteint | 2 (U20a, U20b) | AM-09 | permis: false |
| `ecran.clip-v4` | prod | — |  | v4 seule |
| `ecran.mosaique-extraits` | eteint | 4 (U4.1 à U4.6) | Q4, Q5 |  |
| `ecran.telephone-extrait` | eteint | 4 (U4.7 à U4.9c) | Q1, P-6 |  |
| `calque.texte-derriere-double` | absent | — | V4 plus tard, P7 | PAYANT, 2e rendu HeyGen par vidéo, 5.10 à 5.17 suspendues |
| `calque.texte-derriere-prise` | absent | — | Q6 | étude 5.20, 5.21 |
| `plan-scenes.cas-concret` | prod | — |  |  |
| `plan-scenes.facecam` | eteint | 5 (5.02 à 5.09) | Q11 |  |
| `plan-scenes.tutoriel-outil` | prod | — |  | format masqué (N-02) |
| `plan-scenes.demo-facecam` | prod | — |  | format masqué (G3-11) |
| `plan-scenes.facecam-animee` | eteint | — | P2 plus tard |  |
| `transition.coupe` | prod | — |  |  |
| `transition.cas-concret` | prod | — |  | leur générateur |
| `transition.image-video` | prod | — |  | leur générateur |
| `transition.commune` | prevu | 6 (H1 à H4) | Q7 |  |
| `transition.style-montage` | prevu | 6 (H24a, H24b, H24c) | T1, Q7 |  |
| `fond.vivant` | prevu | 6 (H5, H6) |  |  |
| `fond.lumiere` | prevu | 6 (H5, H6) |  |  |
| `etalonnage.lut-clair-obscur` | prod | — |  |  |
| `etalonnage.lut-naturel-selfie` | prod | — |  |  |
| `etalonnage.lut-doux` | demande | — |  |  |
| `etalonnage.lut-nuit` | demande | — |  |  |
| `etalonnage.lut-nouvelle` | prevu | 6 (H8, H9) | Q12 |  |
| `son.banque-studio` | prod | — | Q8 | porte d'écoute |
| `son.v4` | prod | — | validé 15/10 | hors porte |
| `son.registre-commun` | prevu | 6 (H11, H14) |  |  |
| `son.familles-etendues` | prevu | 6 (H12, H13) | Q8 | bloqué Q8 |
| `son.sur-transition` | prevu | 6 (H15) | Q8 | bloqué Q8 |
| `motion.cartes-communes` | prod | — |  |  |
| `motion.plaquettes-v4` | prod | — |  |  |
| `motion.icones-bibliotheque` | prevu | 6 (H17, H18, H19, H20) |  |  |
| `motion.icones-animees` | prevu | 6 (H17, H18, H19, H20) |  |  |
| `motion.lottie` | prevu | 6 (H17, H18, H19, H20) |  |  |
| `texte.logo-outil` | prevu | 8 | AM-16 |  |
| `cadrage.zoom-classique` | prod | 8 | AM-16 |  |
| `cadrage.zoom-avocat` | prod | 8 | AM-16 |  |
| `cadrage.zoom-demo` | prod | 8 | AM-16 |  |
| `cadrage.camera-cas-concret` | prod | 8 | AM-16 |  |
| `cadrage.zoom-v4` | eteint | 8 | AM-16 | branché, éteint : facecamAnimee.zoomGratuit ; allumage après la planche C8-Z10 |
| `motion.avis-client` | prevu | 8 | AM-16 |  |
| `objet.trait` | prevu | 9 | D3 § C |  |
| `objet.marque` | prevu | 9 | D3 § C |  |
| `objet.etiquette` | prevu | 9 | D3 § C |  |
| `objet.appel` | prevu | 9 | D3 § C |  |
| `objet.chiffre` | prevu | 9 | D3 § C |  |
| `objet.etape` | prevu | 9 | D3 § C |  |
| `objet.cartes` | prevu | 9 | D3 § C |  |
| `objet.schema` | prevu | 9 | D3 § C |  |
| `objet.ecran` | prevu | 9 | D3 § C |  |
| `objet.reseau-schema` | prevu | 9 | D3 § C |  |
| `objet.manuscrit` | prevu | 9 | D3 § C |  |
| `objet.emoji` | prevu | 9 | D3 § C | attend W-K / W-14 |
| `accroche.script` | prevu | 10 |  | branchée éteinte, aucune déclaration de générateur ne la consomme |
| `rythme.mesure` | prevu | 10 |  | mesure allumée (remarque de plan), hors bibliothèque |
| `etalonnage.noir-blanc` | prevu | 10 |  | livrée, non branchée |
| `texte.lueur` | prevu | 10 |  | livrée, non branchée |
| `texte.fond-clair` | prevu | 10 |  | livrée, non branchée |
| `texte.sous-titres` | prevu | E2 (G2-02, G2-03) |  | générique : lit ses alias par format |
| `plan-scenes.generique` | prevu | E2 (G2-02, G2-03) |  | générique : lit ses alias par format |
| `son.pose` | prevu | E2 (G2-02, G2-03) |  | générique : lit ses alias par format |
| `etalonnage.lut` | prevu | E2 (G2-02, G2-03) |  | générique : lit ses alias par format |
| `texte.marques-au-mot` | eteint | 11 |  | branchée, porte éteinte |
| `texte.selectif` | eteint | 11 |  | branchée (porte texte.selectif), éteinte |
| `texte.mode-carte` | prevu | 11 |  | porte éteinte |
| `texte.effets` | prevu | 11 |  | livrée, non branchée |
| `texte.accents-role` | prevu | 11 |  | porte éteinte, rien ne l'importe |
| `cadrage.camera-couverture` | eteint | 11 |  | un seul importeur : le film du tutoriel ; le cran du dosage décide |
| `ecran.carte-video-arrondie` | prevu | 11 |  | inscrite, non branchée |
| `ecran.grilles-archive` | prevu | 11 |  | inscrite, non branchée |
| `ecran.ecrans-composes` | prevu | 11 |  | inscrite, non branchée |
| `motion.titre-etape-montante` | prevu | 11 |  | inscrite au plan de scènes (pièce objet-etape-qui-monte), porte éteinte |
| `rythme.pastille-montante` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.pile-pastilles` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.mot-emphase` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.surlignage-groupe` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.plein-ecran-icone` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.zoom-impact` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.mouvement-continu` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.eventail-cartes` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.telephone-3d` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.cadre-vertical` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.revelation-logo` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.carte-logo-tournante` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.carrousel-logos` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.rangee-logos` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.capture-fond-flou` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.nuage-papiers` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.liste-construite` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.liste-cascade` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.noir-blanc-tampon` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.defile-etiquettes` | prevu | EFFETS-V4 | Allumage Williams |  |
| `rythme.fin-logo-noir` | prevu | EFFETS-V4 | Allumage Williams |  |
| `texte.poids-variable` | eteint | X1 |  |  |
| `texte.minimal-dynamique` | eteint | X1 |  |  |
| `ecran.fenetre-inclinee` | prevu | X1 |  |  |
| `fond.verre-depoli` | eteint | X1 |  |  |
| `transition.zoom-mot` | prevu | X1 |  |  |
| `transition.raccord-forme` | eteint | X1 |  |  |
| `accroche.apercu-fin` | eteint | X1 |  |  |
| `accroche.mot-cle` | eteint | X1 |  |  |
| `mention.ia` | prevu | X1 |  |  |
| `rythme.boucle` | eteint | X1 |  |  |

Résumé : 13 capacités `motion.v4-coulisse.*` en coulisse (préparées pour la v4, rien n'est visible) :

- `motion.v4-coulisse.LogoOutil` (coulisse)
- `motion.v4-coulisse.Equation` (coulisse)
- `motion.v4-coulisse.FriseEtapes` (coulisse)
- `motion.v4-coulisse.FilEtape` (coulisse)
- `motion.v4-coulisse.AvisEtoiles` (coulisse)
- `motion.v4-coulisse.PageWebDefile` (coulisse)
- `motion.v4-coulisse.FenetrePleinCadre` (coulisse)
- `motion.v4-coulisse.BandeVideo` (coulisse)
- `motion.v4-coulisse.CercleEpaule` (coulisse)
- `motion.v4-coulisse.mot-derriere` (coulisse)
- `motion.v4-coulisse.element-barre-pictos` (coulisse)
- `motion.v4-coulisse.appel-final-pile` (coulisse)
- `motion.v4-coulisse.panneau-fin` (coulisse)

## 2. Format × capacité

Chaque format a un profil : ce qu'il a le droit d'utiliser. « Permis » = autorisé, « refusé » = interdit, avec le plafond par vidéo quand il y en a un.

### `avocat`

- Profil : `avocat/1`, version 1.
- Permis : `cadrage.zoom-avocat`, `motion.cartes-communes`, `transition.coupe`.
- Refusé : `etalonnage.lut-nouvelle` (au plus 1 par vidéo), `son.registre-commun` (au plus 1 par vidéo), `texte.bandeau-nom` (au plus 1 par vidéo), `texte.nom-outil` (au plus 1 par vidéo), `texte.nom-outil-autonome` (au plus 3 par vidéo), `texte.pave` (au plus 1 par vidéo), `texte.sortie-animee`, `texte.style-varie` (au plus 1 par vidéo), `texte.surlignage-marqueur` (au plus 1 par vidéo).
- Verrous : `calque.texte-derriere-double`.
- Mémoire : les 10 dernières vidéos, portée « format ».

### `cas-concret`

- Profil : `cas-concret/1`, version 1.
- Permis : `cadrage.camera-cas-concret`, `plan-scenes.cas-concret`, `transition.cas-concret`.
- Refusé : `objet.appel`, `objet.cartes`, `objet.chiffre`, `objet.ecran`, `objet.emoji`, `objet.etape`, `objet.etiquette`, `objet.manuscrit`, `objet.marque`, `objet.reseau-schema`, `objet.schema`, `objet.trait`, `texte.style-varie` (au plus 1 par vidéo), `texte.surlignage-marqueur` (au plus 1 par vidéo), `transition.commune` (au plus 1 par vidéo).
- Verrous : `calque.texte-derriere-double`.
- Mémoire : les 10 dernières vidéos, portée « format ».

### `demo-facecam`

- Profil : `demo-facecam/1`, version 1.
- Permis : `cadrage.zoom-demo`, `plan-scenes.demo-facecam`.
- Refusé : `texte.pave`, `texte.repere-epaule`.
- Verrous : `calque.texte-derriere-double`.
- Mémoire : les 10 dernières vidéos, portée « format ».

### `facecam`

- Profil : `facecam/1`, version 1.
- Permis : `cadrage.zoom-classique`, `transition.coupe`.
- Refusé : `etalonnage.lut-nouvelle` (au plus 1 par vidéo), `fond.lumiere` (au plus 1 par vidéo), `fond.vivant` (au plus 1 par vidéo), `objet.appel`, `objet.cartes`, `objet.chiffre`, `objet.ecran`, `objet.emoji`, `objet.etape`, `objet.etiquette`, `objet.manuscrit`, `objet.marque`, `objet.reseau-schema`, `objet.schema`, `objet.trait`, `plan-scenes.facecam` (au plus 1 par vidéo), `texte.escalier`, `texte.pave` (au plus 6 par vidéo), `texte.repere-epaule` (au plus 1 par vidéo), `texte.style-varie` (au plus 1 par vidéo), `texte.surlignage-marqueur` (au plus 1 par vidéo).
- Verrous : `calque.texte-derriere-double`.
- Mémoire : les 10 dernières vidéos, portée « format ».

### `facecam-animee`

- Profil : `facecam-animee/1`, version 1.
- Permis : `ecran.clip-v4`, `motion.plaquettes-v4`, `son.v4`, `texte.sous-titres-v4`.
- Refusé : `ecran.mosaique-extraits` (au plus 1 par vidéo), `ecran.telephone-extrait` (au plus 1 par vidéo).
- Verrous : `calque.texte-derriere-double`, `etalonnage`.
- Mémoire : les 10 dernières vidéos, portée « format ».

### `image-video`

- Profil : `image-video/1`, version 1.
- Permis : `transition.image-video`.
- Refusé : `texte.style-varie` (au plus 1 par vidéo), `texte.surlignage-marqueur` (au plus 1 par vidéo).
- Verrous : `calque.texte-derriere-double`.
- Mémoire : les 10 dernières vidéos, portée « format ».

### `tableau-anime`

- Profil : `tableau-anime/1`, version 1.
- Permis : `objet.chiffre`, `objet.etape`, `objet.marque`.
- Refusé : `texte.style-varie` (au plus 1 par vidéo), `texte.surlignage-marqueur` (au plus 1 par vidéo).
- Verrous : `calque.texte-derriere-double`.
- Mémoire : les 10 dernières vidéos, portée « format ».

### `tutoriel-outil`

- Profil : `tutoriel-outil/1`, version 1.
- Permis : `plan-scenes.tutoriel-outil`.
- Refusé : aucune.
- Verrous : `calque.texte-derriere-double`.
- Mémoire : les 10 dernières vidéos, portée « format ».

### Formats au profil neutre

Profil neutre : rien de neuf. Le format garde sa vidéo d'aujourd'hui.

- `createur-b` — profil neutre : rien de neuf
- `ecran-partage` — profil neutre : rien de neuf
- `motion` — profil neutre : rien de neuf
- `podcast` — profil neutre : rien de neuf
- `selfie` — profil neutre : rien de neuf
- `tableau-de-bord` — profil neutre : rien de neuf
- `ugc` — profil neutre : rien de neuf
- `video-longue` — profil neutre : rien de neuf

## 3. Les réglages

Tous les réglages sont éteints dans le code : seule la valeur `true` allume. Cette fiche ne lit pas les vraies valeurs en production.

### Réglage de la bibliothèque, un par format

- Absent, `false`, toute autre valeur, ou lecture en échec : éteint, rien n'est ajouté à la commande.
- `true` : bibliothèque active pour ce format, aucune capacité neuve (le profil du code tel quel).
- `{ capacites: ["texte.surlignage-marqueur", …] }` : active, et ces capacités deviennent permises si le profil les connaît, si leur état n'est ni `coulisse` ni `absent`, et si aucun verrou du profil ne s'y oppose.

| Format | Réglage |
|---|---|
| `avocat` | `bibliothequeVideo.avocat` |
| `cas-concret` | `bibliothequeVideo.cas-concret` |
| `createur-b` | `bibliothequeVideo.createur-b` |
| `demo-facecam` | `bibliothequeVideo.demo-facecam` |
| `ecran-partage` | `bibliothequeVideo.ecran-partage` |
| `facecam` | `bibliothequeVideo.facecam` |
| `facecam-animee` | `bibliothequeVideo.facecam-animee` |
| `image-video` | `bibliothequeVideo.image-video` |
| `motion` | `bibliothequeVideo.motion` |
| `podcast` | `bibliothequeVideo.podcast` |
| `selfie` | `bibliothequeVideo.selfie` |
| `tableau-anime` | `bibliothequeVideo.tableau-anime` |
| `tableau-de-bord` | `bibliothequeVideo.tableau-de-bord` |
| `tutoriel-outil` | `bibliothequeVideo.tutoriel-outil` |
| `ugc` | `bibliothequeVideo.ugc` |
| `video-longue` | `bibliothequeVideo.video-longue` |

### Tous les interrupteurs (tous éteints dans le code)

| Réglage ou constante | Chantier | Ce qui allume |
|---|---|---|
| bibliothequeVideo.<format> | 1 | `true` ou `{ capacites: […] }` |
| STYLES_TEXTE_ECRAN_INSTALLES (constante) | 2 | une PR d'une ligne, après planche |
| PASTILLE_EN_MANROPE (constante) | 2 | une PR d'une ligne, après planche |
| ETIQUETTE_OUTIL_AUTONOME (constante) | 2 | une PR d'une ligne, après planche |
| avocat.bandeauNom | 2 | `true` |
| VARIANTE_PAR_VIDEO, VARIANTE_PAR_VERSION (constantes existantes) | — | ne changent pas : le chemin neuf passe par la capacité `texte.style-varie` |
| bibliothequeVideo.archive.inscription | 3 | `true` |
| bibliothequeVideo.archive.sources | 3 | `"publiees"` par défaut |
| facecamAnimee.extraitsMaison | 4 | `true` |
| facecamAnimee.telephoneVideo | 4 | `true` |
| planScenes.facecam | 5 | `true` (défaut du code éteint après 5.02) |
| planScenes.facecamDessin | 5 | `true` |
| habillage.transitionsPlanScenes | 6 | `true` |
| habillage.transitionsStyleMontage | 6 | `true` |
| habillage.lutsSupplementaires | 6 | `true` |
| habillage.sonsEtendus | 6 | `true`, après Q8 |
| habillage.sonsTransitions | 6 | `true`, après Q8 |

## 4. Les mémoires

Chaque mémoire dit combien de vidéos récentes elle regarde pour éviter les répétitions, et où c'est lu dans le code.
Une mémoire « dans le catalogue » alimente la liste des usages récents ; « hors catalogue » est lue à part (C1-U6a, C1-U6b).

| Source | Vidéos regardées | Où c'est lu | Dans le catalogue ? |
|---|---|---|---|
| `avocat-cartes` | 5 | src/services/avocat-branchements.ts:86 (.slice(0, 5)) | oui : motion.cartes-communes |
| `bibliotheque-video` | 0 | fenêtre du profil | oui : choix figés de la bibliothèque (toutes capacités) |
| `cas-concret-tirages` | 42 | src/services/cas-concret-variete.ts:16-20 (réglage casConcret.historiqueTirages, 42 au plus) | hors catalogue |
| `illustrations` | 1 | derniereVideoId par élément (src/domaine/types.ts:449-451), anti-répétition à 10 vidéos | hors catalogue |
| `image-video-variete` | 10 | HISTORIQUE_VARIETE_IV, src/moteurs/montage-image-video/fabrication.ts:605 | hors catalogue |
| `tableau-styles` | 42 | src/services/tableau-variete.ts:10-15 (TAILLE_HISTORIQUE_STYLES, src/moteurs/montage-tableau/tirage-style.ts:15) | hors catalogue |
| `v4-extraits` | 5 | même lecture que les familles v4 (travaux facecam-animee, .slice(0, 5)) | oui : ecran.clip-v4 |
| `v4-familles` | 5 | src/services/facecam-animee.ts:252 (.slice(0, 5)) | oui : motion.plaquettes-v4 |
