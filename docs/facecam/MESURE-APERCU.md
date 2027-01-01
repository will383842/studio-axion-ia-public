# Un aperçu léger ferait-il gagner du temps ? (X-22a)

**État : mesure non faite.** Aucun temps n'est écrit ici tant que la mesure n'a pas tourné sur la machine du serveur.
Jamais d'estimation à la place.

## La question
Avant de construire l'aperçu rapide (X-22c, X-22e, X-22d) : prend-il moins de la moitié du temps de la vidéo finale ?
L'aperçu n'existe jamais pour une première vidéo, seulement pour une retouche. Ce sont donc les retouches B et C qui
décident.

| Scénario | Étapes refaites | Décide |
|---|---|---|
| A. première vidéo | texte, visage, son, passe image, cadrage, calage des mots, cartes, composition, contrôle | non |
| B. une coupe changée | son, cadrage, calage des mots, cartes, composition, contrôle | oui |
| C. une carte ou un sous-titre changé | cartes, composition, contrôle | oui |
| D. le visage ou le teint changé | passe image, cadrage, composition, contrôle | non |

B, C et D sont lus dans `partiesARefaire` et `etatPourRetouche` (`src/moteurs/montage-facecam/retouche.ts`). En C, les
cartes inchangées sont en réalité reprises : refaire les trois surestime l'étape, aux deux tailles.

## Décision
Pour les prises de 60 s et de 180 s, part = total de l'aperçu / total de la finale, sur la médiane de trois essais.
- **continuer** : toutes les parts de B et C à 0,5 au plus (cible : 0,35), sans pic de mémoire plus haut que la finale ;
- **arrêter** : une part de B ou C au-dessus de 0,5, ou un pic de mémoire plus haut ;
- **non concluant** : une étape, un essai ou une prise manque, ou deux essais d'une étape s'écartent de plus de 25 %
  (et d'au moins une seconde). On remesure, on ne choisit pas.

## Méthode
- Prises fabriquées : visage dessiné (`studio-aligneur/tests/visage_essai.py`) en 2160 × 3840 et son du banc d'essai.
  Aucune vraie prise. Si le visage n'est pas trouvé sur 90 % des instants, le script s'arrête.
- Aperçu : prise réduite de moitié pour la passe image (le temps de la réduction compte), cadrage en 540 × 960, cartes
  et texte rendus à l'échelle 0,5, export en 540 × 960 avec `crf` 28, contrôle limité à « lisible, durée juste, son
  présent ».
- Texte, visage, son et calage sont les mêmes aux deux tailles : mesurés une fois, comptés des deux côtés.
- Un processus neuf par étape. Fichiers lus par leur chemin : le transport ne compte dans aucune taille.

## Commandes (hors production, une mesure lourde à la fois, jamais sur les conteneurs en service)
Depuis la racine du dépôt. `<image-aligneur>` et `<image-rendu>` : les images déjà construites.

```sh
mkdir -p /tmp/mesure-apercu && chmod 777 /tmp/mesure-apercu
node outils/mesure-apercu/composer.mts sons --dossier /tmp/mesure-apercu

docker run --rm --network none --cpus 2 --memory 6000m \
  -v "$PWD/outils:/app/outils:ro" -v "$PWD/studio-aligneur/tests:/app/tests:ro" -v /tmp/mesure-apercu:/travail \
  <image-aligneur> python /app/outils/mesure-apercu/mesurer.py --dossier /travail --prise 60s --son /travail/son-60s.mp4 --essais 1

# Les deux conteneurs n'ont pas le même utilisateur.
sudo chmod -R a+rwX /tmp/mesure-apercu

docker run --rm --network none --cpus 6 --memory 3g --shm-size 1g \
  -v "$PWD/outils:/app/outils:ro" -v /tmp/mesure-apercu:/travail \
  <image-rendu> node_modules/.bin/tsx /app/outils/mesure-apercu/composer.mts rendre --dossier /travail --prise 60s --essais 1

node outils/mesure-apercu/decider.mjs /tmp/mesure-apercu/mesures.jsonl
```

La durée de la mesure n'est pas connue : commencer par la prise de 60 s avec un seul essai, puis décider au vu du temps.
Pour la mesure complète : effacer `mesures.jsonl`, puis relancer les deux conteneurs avec `--essais 3`, pour `60s` et
pour `180s` (`--son /travail/son-180s.mp4`).

## Limites, à lire avant de conclure
- Le son fabriqué n'est pas de la parole : les temps de mise en texte et de calage ne valent pas ceux d'une vraie voix.
  Ces deux étapes pèsent sur A, et le calage sur B.
- Une prise fabriquée ne dit rien de la beauté de l'aperçu : on ne mesure que le temps.
- Aperçu PUIS finale prend plus de temps que la finale seule. Le gain n'existe que si l'aperçu évite une finale à refaire.

## Résultat
Machine et date : non renseignées.

| Scénario | Décide | Résultat |
|---|---|---|
| A : première vidéo | non | mesure non faite |
| B : une coupe changée | oui | mesure non faite |
| C : une carte ou un sous-titre changé | oui | mesure non faite |
| D : le visage ou le teint changé | non | mesure non faite |

Verdict : mesure non faite.

## Après le verdict
- **continuer** : X-22c peut partir, avec les temps par étape comme repère.
- **arrêter** : X-22c et X-22e ne partent pas ; X-22d ne livre que la barre « Lancer ». Le propriétaire est prévenu.
- **non concluant** : on remesure.
