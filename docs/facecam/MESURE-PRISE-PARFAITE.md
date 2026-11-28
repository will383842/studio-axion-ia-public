# Mesure « prise parfaite » — avant / après la retouche

Ce document explique comment mesurer une prise face caméra **avant** et **après** la retouche existante du
conteneur `studio-aligneur` (routes `/image` et `/son`), puis comment lire le rapport.

L'outil est `outils/mesures-facecam/avant-apres.mjs`. Il ne modifie **aucun** code de production : c'est un outil
de mesure, lancé à la main. Il écrit ses résultats uniquement dans le dossier demandé.

## Ce que le rapport contient

Pour chaque prise, un fichier JSON donne :

- le **ΔE00 moyen de la peau** avant / après (0 = même couleur, plus le chiffre monte, plus la différence se voit) ;
- le **bruit du visage** avant / après (écart médian absolu, sur 255) ;
- la **sonie intégrée** (LUFS) et la **crête vraie** (dBTP) avant / après ;
- la **durée** et le **nombre d'images** avant / après. La durée « après » vient de la route `/son` (audio) ; les
  images « après » sont recalculées avec la cadence réelle de la prise lue localement (30, 29,97… jamais 25 fps
  supposés), ou restent « non mesurées » si la cadence est inconnue ;
- la liste des **6 instants (images)** à comparer, avec l'image avant (repère local `fichier#t=…`) et l'image après
  rendue par le studio-aligneur ;
- une `comparaison` (écarts et verdicts) et des `alertes` en français.

Le script écrit aussi `rapport.json` (toutes les prises) et `rapport.txt` (le même contenu, en texte lisible).

## Lancer en simulation (par défaut, sans réseau)

Le mode simulation ne contacte aucun serveur. Il utilise le client simulé du dépôt
(`src/fournisseurs/facecam/simulation.ts`) et produit un rapport **factice mais complet** : pratique pour vérifier
le format, préparer une séance de mesure ou faire tourner l'outil hors du réseau.

```bash
pnpm exec tsx outils/mesures-facecam/avant-apres.mjs \
  ~/Videos/prise-01.mp4 ~/Videos/prise-02.mov \
  --sortie /tmp/mesure-facecam
```

Les fichiers vidéo n'ont pas besoin d'être lisibles par le studio-aligneur en simulation. Les valeurs sont
déterministes : relancer la mesure sur le même fichier redonne le même rapport.

## Lancer en réel

Le mode réel appelle le vrai conteneur `studio-aligneur`. Il faut :

- `STUDIO_ALIGNEUR_URL` : adresse http(s) du conteneur (réseau interne), par exemple `http://studio-aligneur:4200` ;
- `STUDIO_RENDU_CLE` : la clé partagée `x-studio-rendu-cle` ;
- un manifeste `--adresses` : les routes n'acceptent que des **adresses signées http(s)**, pas des chemins locaux.

Exemple de manifeste `adresses.json` (une entrée par prise) :

```json
{
  "prise-01.mp4": {
    "source": "https://r2.exemple/lire/prise-01.mov?signature=...",
    "depotImage": "https://r2.exemple/deposer/image-10bits.mp4?signature=...",
    "depotSon": "https://r2.exemple/deposer/son.flac?signature=..."
  }
}
```

Puis :

```bash
STUDIO_ALIGNEUR_URL=http://studio-aligneur:4200 \
STUDIO_RENDU_CLE=... \
pnpm exec tsx outils/mesures-facecam/avant-apres.mjs \
  prise-01.mp4 --sortie /tmp/mesure-facecam --reel --adresses adresses.json
```

Le minimum ci-dessus suffit pour la durée, les images, le son (LUFS/dBTP) et les images de contrôle. Pour obtenir
aussi le **bruit du visage** et la **peau après** mesurés par `/image`, ajoutez au manifeste les adresses des points
du visage et de la piste, déjà déposées par `/visages` :

```json
{
  "prise-01.mp4": {
    "source": "https://r2.exemple/lire/prise-01.mov?signature=...",
    "depotImage": "https://r2.exemple/deposer/image-10bits.mp4?signature=...",
    "depotSon": "https://r2.exemple/deposer/son.flac?signature=...",
    "points": "https://r2.exemple/lire/points.json.gz?signature=...",
    "piste": "https://r2.exemple/lire/piste.json.gz?signature=...",
    "depotsImages": {
      "instant-1": "https://r2.exemple/deposer/instant-1.jpg?signature=...",
      "instant-2": "https://r2.exemple/deposer/instant-2.jpg?signature=...",
      "instant-3": "https://r2.exemple/deposer/instant-3.jpg?signature=...",
      "instant-4": "https://r2.exemple/deposer/instant-4.jpg?signature=...",
      "instant-5": "https://r2.exemple/deposer/instant-5.jpg?signature=...",
      "instant-6": "https://r2.exemple/deposer/instant-6.jpg?signature=..."
    }
  }
}
```

Sans `points` / `piste`, la passe image tourne quand même, mais ses mesures de peau et de bruit restent vides.
Sans `depotsImages`, les six instants sont listés avec leur temps, mais l'image après n'est pas extraite.

Ce mode n'est **pas** lancé par la CI : il dépend du conteneur et d'adresses signées.

## Trois vraies prises à mesurer

### 1. Une prise HDR iPhone

Une prise iPhone HLG ou Dolby Vision est convertie en SDR BT.709 par la passe image. C'est normal que la couleur
change beaucoup : le ΔE00 avant / après peut être élevé, surtout si vous comparez l'image HDR brute à l'image
retouchée SDR. Regardez :

- `hdr: true` dans le rapport (l'outil le lit dans les métadonnées, et la passe le rend aussi) ;
- le bruit du visage après : la conversion HDR → SDR ne doit pas ajouter de grain ;
- les six instants : vérifiez que le visage n'est ni délavé ni écrasé dans les hautes lumières.

Pour une comparaison de couleur juste, jugez surtout la peau **après** par rapport aux autres prises déjà
retouchées, pas le ΔE00 brut entre HDR et SDR.

### 2. Une prise en contre-jour

Le visage est sombre, le fond très clair. La retouche éclaircit le visage : le bruit peut monter dans les ombres
désormais visibles. Regardez :

- `bruitVisageApres` : s'il dépasse `bruitVisageAvant`, l'alerte « Le visage est plus bruité après la retouche »
  apparaît ;
- le ΔE00 : un visage très sombre avant et plus clair après donne un ΔE00 important, c'est attendu ;
- la durée et le nombre d'images : ils doivent rester identiques.

### 3. Une prise bruitée (basse lumière, forte sensibilité)

C'est le cas le plus utile pour contrôler la retouche : le débruitage doit faire baisser le bruit, jamais le
remonter. Regardez :

- le ratio de bruit (`comparaison.bruit.ratio`) : ≤ 1 = conforme, > 1 = le visage est plus granuleux ;
- la crête après retouche : elle doit rester sous −1 dBTP ;
- la sonie après retouche : elle doit être à −14 LUFS ± 1 (le studio-aligneur normalise).

## Lire les chiffres en pratique

| Mesure | Ce que veut dire le chiffre |
| --- | --- |
| ΔE00 peau | 0–1 : invisible ; 1–3 : léger ; 3–6 : net ; > 10 : très fort. Un écart fort n'est pas forcément un défaut (HDR, contre-jour), mais il doit être expliqué. |
| Bruit visage | Écart médian absolu du détail fin, sur 255. Plus c'est bas, plus la peau est lisse. Le contrôle utile est la comparaison avant / après. |
| LUFS | Sonie intégrée. Cible du studio-aligneur : −14 LUFS, tolérance ± 1. |
| dBTP | Crête vraie. Plafond : −1 dBTP. |
| Durée / images | La retouche ne doit pas changer la durée ni le nombre d'images. Une différence signale un problème. La durée après venant de l'audio (`/son`), un écart infime peut venir de la piste son ; les images après utilisent la cadence réelle de la prise. |

Les verdicts `conforme`, `trop fort`, `trop faible`, `trop haute`, `plus bruité` et les alertes sont calculés par
les fonctions pures du script, testées dans `tests/facecam/mesure-avant-apres.test.ts`.

## Limites honnêtes

- En **simulation**, toutes les valeurs sont factices (mais complètes et stables).
- En **réel**, la peau « avant » est mesurée localement sur la bande 9:16 centrale avec un filtre de tons chair
  simple, sans modèle de visage ; la peau « après » vient des points du visage de `/image`. Les deux méthodes
  diffèrent : quand elles sont toutes deux disponibles, l'alerte « méthodes de mesure différentes, indicatif »
  accompagne toujours le ΔE00. Fournissez `points` / `piste` pour obtenir les mesures de la passe elle-même.
- Une prise HDR (HLG/PQ, lue dans les métadonnées) est tonemappée d'emblée avec FFmpeg (`zscale`) vers SDR BT.709 ;
  un décodage simple ne sert que de repli. Pour une décision de couleur fine, fiez-vous aux mesures rendues par la
  passe image.
- L'outil ne juge pas le cadrage, les coupes ni les sous-titres : il mesure l'image (peau, bruit) et le son.

## Vérifier l'outil

```bash
pnpm exec vitest run tests/facecam/mesure-avant-apres.test.ts
```
