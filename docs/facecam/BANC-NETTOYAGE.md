# Comparer deux nettoyeurs de voix, à l'aveugle (B-15)

Outil d'étude : rien ne change dans le service. On ne change d'outil de nettoyage que si l'oreille entend la différence.

- Témoin : DeepFilterNet, tel qu'il est en service.
- Candidat : DPDFNet (`dpdfnet` 0.6.0, modèle `dpdfnet2_48khz_hr`, poids `Ceva-IP/DPDFNet` à la révision `dd6818d0`, Apache 2.0).
- Les deux sont mélangés à la **même dose**, celle que la prise d'origine demande. Dose 0 : la prise est écartée.

## Installer (à part, jamais dans l'image du service)

Depuis `studio-aligneur/`, Python 3.11 ou plus :

```
python -m venv /tmp/env-banc && . /tmp/env-banc/bin/activate
pip install -r requirements.txt
pip install --no-deps -r requirements-sans-dependances.txt
pip install dpdfnet==0.6.0
```

Les poids se téléchargent au premier lancement. Une autre révision que celle ci-dessus : arrêt. La voix ne quitte pas la machine. Il faut aussi `ffmpeg`.

## Lancer

```
python etudes/banc_nettoyage.py --prises-privees /chemin/prises --sortie /tmp/banc
python etudes/banc_nettoyage.py --prises-privees /chemin/prises --sortie /tmp/banc-ordre --sujet ordre
```

`--prises-privees` et `--sortie` sont **hors du dépôt**. Les prises sont des `*.flac` ou `*.wav` ; un `*.verite.json` voisin permet de compter les mots abîmés. Le rapport ne désigne les prises que par leur rang. Sans `--prises-privees`, les sons de synthèse du dépôt servent (pour essayer le banc, pas pour décider).

## Écouter

Au casque, dix minutes, une seule fois. Ouvrir `page.html` ; pour chaque extrait, écouter A puis B et choisir A, B ou Pareil. Ne pas ouvrir `cle.json` avant. Recopier les lettres affichées en bas :

```
python etudes/banc_nettoyage.py --depouiller LETTRES --cle /tmp/banc/cle.json
```

Une seule question à la fois : les nettoyeurs (`--sujet nettoyeurs`), puis, séparément, l'ordre des filtres (`--sujet ordre` : atténuation des « s » avant ou après l'aigu).

## La règle

`remplacer` si le nouveau est préféré au moins **7 fois sur 10** et si le calcul tient en **1 minute au plus par minute de son** (le second point ne vaut que pour les nettoyeurs). « Pareil » compte pour le témoin. Sinon `garder`. Avec moins de dix extraits : `garder`, la raison le dit.

## Mesures (`banc_nettoyage.json`)

| Mesure | DeepFilterNet | DPDFNet |
|---|---|---|
| fond restant (dB, 10 % des pas les plus faibles) | non mesuré | non mesuré |
| voix abîmée (erreurs de mots après moins avant) | non mesuré | non mesuré |
| calcul (secondes par minute de son) | non mesuré | non mesuré |
| mémoire au plus haut (Mo) | non mesuré | non mesuré |
| même longueur, retard de 5 ms au plus | non mesuré | non mesuré |

Préférences à l'oreille : non mesurées. Ordre des filtres : non mesuré.
