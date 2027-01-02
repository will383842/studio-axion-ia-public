# Banc d'étude du détourage (C5-5.20)

**But : étude, hors production, gratuite.** Mesurer sur une vraie prise (sur le poste, jamais dans le dépôt) ce que donne un détourage de personne, pour la décision de Williams (C5-5.21). Le banc n'est importé par aucun module du service, n'ajoute aucune route, ne lance rien à l'import, ne dessine rien sur le visage et ne publie aucune image.

> Le texte derrière la tête est PLUS TARD et PAYANT (2e rendu HeyGen) ; ce banc ne l'allume pas.

## Commande

```
cd studio-aligneur
python etudes/banc_segmentation.py PRISE.mp4 --modele /chemin/selfie_segmenter.tflite --sortie /tmp/banc
python etudes/banc_segmentation.py PRISE.mp4 --methode fond-uni --sortie /tmp/banc   # référence sans modèle (fond uni)
python etudes/banc_segmentation.py --aide
```

`--sortie` doit être hors du dépôt : elle reçoit `banc_segmentation.json` et au plus 5 masques de contrôle. `--max-images N` limite la mesure.

## Mesuré (par image, puis moyenne / min / max)

- temps par image (CPU, ms, plus p95) ;
- stabilité : IoU entre images voisines (seuil 0,5), dans [0, 1] ;
- part de bord incertain : pixels entre 0,3 et 0,7 ;
- cheveux et mains : incertitude dans l'anneau de bord (tiers haut = cheveux, tiers bas = mains) ;
- fuites autour de la tête : masque allumé hors de la plus grande composante, moitié haute.

## Seuils proposés pour la décision (C5-5.21)

À confirmer sur la vraie prise : IoU moyen ≥ 0,95 et min ≥ 0,85 ; bord incertain ≤ 2 % de l'image ; fuites ≤ 1 % du masque ; temps ≤ 100 ms par image sur CPU.

## Licences (règle 8)

- MediaPipe (segmentation de personne, `mediapipe==1.1.0` déjà au `requirements.txt`) : Apache 2.0, relevée le 15/11/2026. Le modèle `selfie_segmenter.tflite` (Google, Apache 2.0, même date) est à poser par la personne qui lance le banc ; rien n'est téléchargé ni ajouté au dépôt.
- `fond-uni` : calcul maison (numpy / OpenCV, Apache 2.0), aucune licence payante.

# Mesure de la cadence (C-15a)

Depuis la racine : `python studio-aligneur/etudes/mesure_cadence.py --prise PRISE.mp4 --duree 20 --dossier /tmp/cadence --json /tmp/cadence/mesure.json` (`--dossier` hors du dépôt).
Rend 20 s de la prise à 25 puis à 30 et compare images sautées ou doublées, temps de calcul (valable pour la seule machine qui mesure) et poids ; rien n'est changé dans le service.
Le temps mesuré exclut la retouche d'image : ce n'est donc pas le coût complet d'une sortie.
Les deux rendus (`rendu-25.mp4`, `rendu-30.mp4`) sont en H.264 10 bits, comme l'intermédiaire du service : à repasser en 8 bits pour les lire sur un téléphone.

# Banc de mise en texte (B-03b)

Depuis `studio-aligneur/` : `python etudes/banc_texte.py --sortie /tmp/banc` (`--sortie` hors du dépôt ; `--aide` ne télécharge rien).
Compare quatre outils de transcription au témoin Whisper `small`. Commande complète, prises privées et lecture : `docs/facecam/BANC-TEXTE-CALAGE.md`, « Mise en texte (B-03b) ».

# Banc d'écoute des nettoyeurs de voix (B-15)

Depuis `studio-aligneur/` : `python etudes/banc_nettoyage.py --sortie /tmp/banc` (`--sortie` hors du dépôt ; second outil à installer à part).
Compare DeepFilterNet (en service) et DPDFNet à l'aveugle, puis l'ordre des filtres. Commandes, écoute et règle : `docs/facecam/BANC-NETTOYAGE.md`.
