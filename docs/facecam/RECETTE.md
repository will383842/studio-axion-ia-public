# La recette sur trois vraies prises

À chaque palier, trois vraies prises sont montées du début à la fin. On relève les temps, le coût réel et les défauts ;
le propriétaire regarde et dit oui ou non. Les prises et les vidéos restent sur le serveur : jamais dans ce dépôt.

## Les trois prises (les mêmes à chaque palier, 2 à 3 minutes chacune)

| Nom | Comment la filmer |
|---|---|
| `interieur-hdr` | à l'intérieur, horizontale, en HDR |
| `exterieur-4k` | à l'extérieur, verticale, en 4K, avec un passage de nuage si possible |
| `difficile` | lunettes, main devant le visage, contre-jour |

Dans l'une d'elles : un sourire, une phrase recommencée, un « euh ».

## Avant (session de mise en ligne)

- Allumer les réglages du palier un par un (`docs/facecam/allumage.md`), `facecam.coutNonBloquant` d'abord.
- Sauvegarde vérifiée (`deploiement/README.md`, « Exploitation du face caméra »).
- Aucune autre vidéo en cours.
- L'accord du palier est donné : chaque passage monte trois vidéos et appelle vraiment le monteur, donc dépense.

## Le parcours, sur un téléphone de 390 px de large

| Geste | Ce que l'on doit voir |
|---|---|
| envoyer la prise | l'envoi avance et finit ; chronométrer (`envoiSec`) |
| fermer la page | rien ne s'arrête |
| revenir | la même vidéo, à l'étape où elle en est |
| lire l'attente | une phrase claire sur ce qui se passe |
| regarder la vidéo | elle se lit jusqu'au bout, son et sous-titres calés |
| demander UNE correction par le chat | la correction demandée, le reste inchangé |
| revenir à la version d'avant | l'ancienne version se rejoue |
| télécharger | le fichier s'ouvre sur le téléphone |

Noter au fur et à mesure dans `montre.json`, hors du dépôt. Toute aide donnée à la machine compte comme une
intervention. Jamais de phrase libre : seulement les mots prévus.

```json
[{ "nom": "interieur-hdr", "envoiSec": 0, "interventions": 0, "constats": [{ "instantSec": 12, "quoi": "coupe", "grave": true }] }]
```

`quoi` : `coupe`, `son`, `sous-titre`, `visage`, `image`, `animation` ou `ecran`.

## Après

1. Extraire `travaux.json` et `versions.json` dans `~/recette/`, hors du dépôt. Les commandes de « Lire le relevé »
   (`deploiement/README.md`) effacent leurs fichiers : prendre celles-ci, qui les gardent.

```bash
(
umask 077                       # lisible par ce seul compte
mkdir -p ~/recette
for c in travaux versions; do
  docker exec studio-axion-ia-base-1 psql -At -U studio -d studio \
    -c "SELECT coalesce(json_agg(data), '[]') FROM documents WHERE collection = '$c'" > ~/recette/$c.json
done
)
```

2. Écrire `prises.json` dans le même dossier :

```json
[{ "nom": "interieur-hdr", "version": "identifiant-de-la-version", "dureePriseSec": 180 }]
```

   Les trois noms, ni plus ni moins.

3. Sortir le tableau :

```bash
node outils/releve-facecam/recette.mjs --travaux ~/recette/travaux.json --versions ~/recette/versions.json --prises ~/recette/prises.json --montre ~/recette/montre.json
```

4. Sur les mêmes prises, les mesures d'image et de son (adresses et réglages : `docs/facecam/MESURE-PRISE-PARFAITE.md`) :
   `pnpm exec tsx outils/mesures-facecam/avant-apres.mjs interieur.mov exterieur.mp4 difficile.mp4 --sortie ~/recette/mesures --reel --adresses ~/recette/adresses.json`
   Les mesures comparées à un relevé de référence s'ajoutent quand cet outil est en place.
5. Ranger le tableau hors de ce dépôt : il porte des coûts réels. Puis effacer `~/recette/travaux.json` et
   `~/recette/versions.json` : ils contiennent le texte dit.

Le tableau dit « non mesuré » quand une valeur n'est pas enregistrée, jamais 0. Une vidéo montée avant que les temps par
étape soient enregistrés se refait : on n'estime rien. « Prêt » veut dire que le propriétaire peut regarder, jamais que
c'est publiable.

## Palier 3 : comparaison à l'aveugle

La même minute en trois versions (sans retouche, niveau Naturel, niveau Soigné), nommées A, B et C dans un ordre tiré au
sort par la session de mise en ligne.

## Le oui

Une ligne datée, écrite par le propriétaire. Personne d'autre ne la remplit.

| Date | Palier | Oui ou non |
|---|---|---|
| | | |
